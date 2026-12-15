import type { SupabaseClient } from '@supabase/supabase-js';
import { parsePointsValue } from '@/lib/pointsUtils';
import {
  buildPromotionSummaryKm,
  extractBonusPointsFromBadge,
  isPromotionCurrentlyActive,
  parsePromotionTimestampMs,
} from '@/lib/promoUtils';
import type { PromotionRecord, PromotionStatus } from '@/types/club';

type DbRow = Record<string, unknown>;

export const PROMOTIONS_MIGRATION_MISSING_ERROR =
  'តារាង promotions មិនទាន់មានក្នុង Supabase ទេ — សូម Run SQL Migration (20261212_promotions_management.sql) ជាមុនសិន។';

function isMissingRelationError(error: { code?: string; message?: string }): boolean {
  const msg = (error.message ?? '').toLowerCase();
  return (
    error.code === '42P01' ||
    error.code === 'PGRST205' ||
    msg.includes('does not exist') ||
    msg.includes('could not find the table')
  );
}

function strVal(row: DbRow, ...keys: string[]): string {
  for (const key of keys) {
    const val = row[key];
    if (typeof val === 'string' && val.trim().length > 0) {
      return val.trim();
    }
  }
  return '';
}

function strArrayVal(row: DbRow, ...keys: string[]): string[] {
  for (const key of keys) {
    const val = row[key];
    if (Array.isArray(val)) {
      return val
        .map((item) => String(item ?? '').trim())
        .filter(Boolean);
    }
  }
  return [];
}

export function mapPromotionRow(row: DbRow): PromotionRecord {
  const rawStatus = strVal(row, 'status').toLowerCase();
  const isActive =
    typeof row.is_active === 'boolean'
      ? row.is_active
      : typeof row.isActive === 'boolean'
        ? row.isActive
        : undefined;

  const status: PromotionStatus =
    rawStatus === 'scheduled' ||
    rawStatus === 'active' ||
    rawStatus === 'expired' ||
    rawStatus === 'ended'
      ? rawStatus
      : isActive === false
        ? 'ended'
        : 'active';

  const bonusPoints = parsePointsValue(row.bonus_points ?? row.bonusPoints, 0);
  const modelCodes = strArrayVal(row, 'model_codes', 'modelCodes').map((c) =>
    c.toUpperCase()
  );
  const multiplierBadgeKm = strVal(
    row,
    'multiplier_badge_km',
    'multiplierBadgeKm'
  );

  return {
    id: String(row.id ?? ''),
    badgeKm: strVal(row, 'badge_km', 'badgeKm'),
    titleKm: strVal(row, 'title_km', 'titleKm'),
    subtitleKm: strVal(row, 'subtitle_km', 'subtitleKm'),
    multiplierBadgeKm,
    bonusPoints,
    modelCodes,
    modelIds: strArrayVal(row, 'model_ids', 'modelIds'),
    startDate: strVal(row, 'start_date', 'start_at', 'startDate'),
    endDate: strVal(row, 'end_date', 'end_at', 'endDate'),
    timezone: strVal(row, 'timezone') || 'Asia/Phnom_Penh',
    status,
    isActive,
    summaryKm:
      strVal(row, 'summary_km', 'summaryKm') ||
      buildPromotionSummaryKm(modelCodes, bonusPoints, multiplierBadgeKm),
    createdBy: strVal(row, 'created_by', 'createdBy') || undefined,
    endedAt: strVal(row, 'ended_at', 'endedAt') || undefined,
    createdAt: strVal(row, 'created_at', 'createdAt') || new Date().toISOString(),
    updatedAt: strVal(row, 'updated_at', 'updatedAt') || undefined,
  };
}

function isUuidString(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
    value.trim()
  );
}

/**
 * Updates `bonus_points` and `is_double_promo` on `rac_models` for specific model codes.
 */
async function updateRacModelsBonusPoints(
  client: SupabaseClient,
  modelCodes: string[],
  bonusPoints: number
): Promise<{ ok: boolean; error?: string }> {
  const cleanCodes = Array.from(
    new Set(modelCodes.map((c) => c.trim().toUpperCase()).filter(Boolean))
  );
  if (cleanCodes.length === 0) return { ok: true };

  const cleanBonus = parsePointsValue(bonusPoints, 0);

  const { data: modelRows, error: fetchErr } = await client
    .from('rac_models')
    .select('id, code, bonus_points, is_double_promo');

  if (fetchErr) {
    return { ok: false, error: `Supabase rac_models read error: ${fetchErr.message}` };
  }

  const targetIds: string[] = [];
  for (const row of (modelRows ?? []) as DbRow[]) {
    const code = strVal(row, 'code', 'model_code').toUpperCase();
    if (!code || !cleanCodes.includes(code)) continue;

    const currentBonus = parsePointsValue(row.bonus_points, 0);
    const currentDouble = Boolean(row.is_double_promo);
    if (currentBonus !== cleanBonus || currentDouble !== (cleanBonus > 0)) {
      if (row.id) targetIds.push(String(row.id));
    }
  }

  if (targetIds.length === 0) return { ok: true };

  const { data: updatedRows, error: updErr } = await client
    .from('rac_models')
    .update({
      bonus_points: cleanBonus,
      is_double_promo: cleanBonus > 0,
    })
    .in('id', targetIds)
    .select('id, code, bonus_points, is_double_promo');

  if (updErr) {
    return { ok: false, error: `Supabase rac_models bonus update error: ${updErr.message}` };
  }

  if (!updatedRows || updatedRows.length === 0) {
    return {
      ok: false,
      error:
        'Supabase rac_models bonus update error: No model rows were updated (records not found or blocked by Supabase RLS policy).',
    };
  }

  return { ok: true };
}

/**
 * Authoritatively expires overdue promotions, activates scheduled promotions whose start_date
 * has arrived, and keeps `rac_models.bonus_points` synchronized (resetting to 0 on expiration).
 */
export async function syncPromotionsAndBonusPointsOnServer(
  client: SupabaseClient
): Promise<{
  ok: boolean;
  missingTable?: boolean;
  promotions: PromotionRecord[];
  expiredCount: number;
  activatedCount: number;
  error?: string;
}> {
  // Run SECURITY DEFINER DB sync RPC first so expiration/activation/bonus_points reset
  // executes atomically in PostgreSQL even if called from an anon-scoped request.
  try {
    await client.rpc('sync_promotions_and_bonus_points');
  } catch {
    // Non-fatal fallback: JS sync below handles environments without the RPC
  }

  const { data, error } = await client
    .from('promotions')
    .select('*')
    .order('created_at', { ascending: false });

  if (error) {
    if (isMissingRelationError(error)) {
      return {
        ok: true,
        missingTable: true,
        promotions: [],
        expiredCount: 0,
        activatedCount: 0,
      };
    }
    return {
      ok: false,
      promotions: [],
      expiredCount: 0,
      activatedCount: 0,
      error: `Supabase promotions read error: ${error.message}`,
    };
  }

  const nowMs = Date.now();
  const mapped = ((data ?? []) as DbRow[]).map(mapPromotionRow);

  const idsToExpire: string[] = [];
  const idsToActivate: string[] = [];
  const codesNeedingReset = new Set<string>();

  for (const promo of mapped) {
    if (promo.endedAt || promo.isActive === false) {
      if (promo.status !== 'ended' && promo.status !== 'expired') {
        promo.status = 'ended';
      }
      for (const code of promo.modelCodes) {
        codesNeedingReset.add(code.toUpperCase());
      }
      continue;
    }

    const startMs = parsePromotionTimestampMs(promo.startDate, promo.timezone);
    const endMs = parsePromotionTimestampMs(promo.endDate, promo.timezone);

    if (
      (promo.status === 'active' || promo.status === 'scheduled') &&
      Number.isFinite(endMs) &&
      nowMs >= endMs
    ) {
      idsToExpire.push(promo.id);
      promo.status = 'expired';
      for (const code of promo.modelCodes) {
        codesNeedingReset.add(code.toUpperCase());
      }
    } else if (
      promo.status === 'scheduled' &&
      Number.isFinite(startMs) &&
      Number.isFinite(endMs) &&
      nowMs >= startMs &&
      nowMs < endMs
    ) {
      idsToActivate.push(promo.id);
      promo.status = 'active';
    } else if (promo.status === 'expired' || promo.status === 'ended') {
      for (const code of promo.modelCodes) {
        codesNeedingReset.add(code.toUpperCase());
      }
    }
  }

  if (idsToExpire.length > 0) {
    await client
      .from('promotions')
      .update({ status: 'expired' })
      .in('id', idsToExpire)
      .select('id');
  }

  if (idsToActivate.length > 0) {
    await client
      .from('promotions')
      .update({ status: 'active' })
      .in('id', idsToActivate)
      .select('id');
  }

  // Determine currently active bonus per model (latest active promo wins if overlapping)
  const activeBonusByCode = new Map<string, number>();
  // Reverse iterate (oldest -> newest) so newest active promotion overrides if overlap
  for (let i = mapped.length - 1; i >= 0; i -= 1) {
    const promo = mapped[i];
    if (!isPromotionCurrentlyActive(promo, nowMs)) continue;
    for (const code of promo.modelCodes) {
      activeBonusByCode.set(code.trim().toUpperCase(), promo.bonusPoints);
    }
  }

  // Group active codes by bonusPoints so we batch-update rac_models cleanly
  const codesByBonus = new Map<number, string[]>();
  for (const [code, bonus] of activeBonusByCode.entries()) {
    const list = codesByBonus.get(bonus) ?? [];
    list.push(code);
    codesByBonus.set(bonus, list);
  }

  for (const [bonus, codes] of codesByBonus.entries()) {
    const bonusRes = await updateRacModelsBonusPoints(client, codes, bonus);
    if (!bonusRes.ok) {
      return {
        ok: false,
        promotions: mapped,
        expiredCount: idsToExpire.length,
        activatedCount: idsToActivate.length,
        error: bonusRes.error,
      };
    }
  }

  // Reset bonus_points = 0 on any expired/ended promotion models not in an active promo
  const codesToReset = Array.from(codesNeedingReset).filter(
    (code) => !activeBonusByCode.has(code)
  );
  if (codesToReset.length > 0) {
    const resetRes = await updateRacModelsBonusPoints(client, codesToReset, 0);
    if (!resetRes.ok) {
      return {
        ok: false,
        promotions: mapped,
        expiredCount: idsToExpire.length,
        activatedCount: idsToActivate.length,
        error: resetRes.error,
      };
    }
  }

  return {
    ok: true,
    promotions: mapped,
    expiredCount: idsToExpire.length,
    activatedCount: idsToActivate.length,
  };
}

export interface SavePromotionInput {
  id?: string | null;
  isUpdate?: boolean;
  badgeKm: string;
  titleKm: string;
  subtitleKm: string;
  multiplierBadgeKm: string;
  bonusPoints?: number;
  modelCodes: string[];
  startDate: string;
  endDate: string;
  timezone?: string;
  createdBy?: string;
}

export async function savePromotionOnServer(
  client: SupabaseClient,
  input: SavePromotionInput
): Promise<{
  ok: boolean;
  promotion?: PromotionRecord;
  promotions?: PromotionRecord[];
  error?: string;
  status?: number;
}> {
  const isEditing =
    Boolean(input.isUpdate) ||
    (input.id !== undefined && input.id !== null);
  const promotionId =
    typeof input.id === 'string' ? input.id.trim() : '';

  if (isEditing && !promotionId) {
    return {
      ok: false,
      status: 400,
      error:
        'Promotion ID is required before updating (សូមផ្តល់លេខសម្គាល់ប្រូម៉ូសិនឱ្យបានត្រឹមត្រូវ).',
    };
  }

  if (isEditing && !isUuidString(promotionId)) {
    return {
      ok: false,
      status: 400,
      error:
        'Supabase update promotion error: Invalid Promotion ID format — record not found in database.',
    };
  }

  // 1. Validate start/end dates
  const tz = input.timezone?.trim() || 'Asia/Phnom_Penh';
  const startMs = parsePromotionTimestampMs(input.startDate, tz);
  const endMs = parsePromotionTimestampMs(input.endDate, tz);
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs)) {
    return {
      ok: false,
      status: 400,
      error:
        'សូមជ្រើសរើសកាលបរិច្ឆេទចាប់ផ្តើម និង បញ្ចប់ឱ្យបានត្រឹមត្រូវ (Valid start and end date/time required).',
    };
  }
  if (endMs <= startMs) {
    return {
      ok: false,
      status: 400,
      error:
        'កាលបរិច្ឆេទបញ្ចប់ត្រូវតែធំជាងកាលបរិច្ឆេទចាប់ផ្តើម (End date/time must be after start date/time).',
    };
  }

  // 2. Validate model codes against existing rac_models in DB
  const requestedCodes = Array.from(
    new Set(
      (input.modelCodes ?? [])
        .map((c) => String(c ?? '').trim().toUpperCase())
        .filter(Boolean)
    )
  );

  if (requestedCodes.length === 0) {
    return {
      ok: false,
      status: 400,
      error:
        'សូមជ្រើសរើស ឬ បញ្ចូលលេខកូដម៉ូដែលយ៉ាងតិច ១ ម៉ូដែល (Select at least one model code).',
    };
  }

  const { data: modelRows, error: modelsErr } = await client
    .from('rac_models')
    .select('id, code');

  if (modelsErr) {
    return {
      ok: false,
      status: 500,
      error: `Supabase rac_models lookup error: ${modelsErr.message}`,
    };
  }

  const modelIdByCode = new Map<string, string>();
  for (const row of (modelRows ?? []) as DbRow[]) {
    const code = strVal(row, 'code', 'model_code').toUpperCase();
    if (code && row.id) {
      modelIdByCode.set(code, String(row.id));
    }
  }

  const invalidCodes = requestedCodes.filter((c) => !modelIdByCode.has(c));
  if (invalidCodes.length > 0) {
    return {
      ok: false,
      status: 400,
      error: `លេខកូដម៉ូដែលមិនមានក្នុង Database ទេ៖ ${invalidCodes.join(', ')}`,
    };
  }

  const modelIds = requestedCodes.map((c) => modelIdByCode.get(c)!);

  // 3. Extract numeric bonus points from Multiplier Badge field
  const extractedFromBadge = extractBonusPointsFromBadge(input.multiplierBadgeKm);
  const bonusPoints =
    extractedFromBadge > 0
      ? extractedFromBadge
      : parsePointsValue(input.bonusPoints, 0);

  if (bonusPoints <= 0) {
    return {
      ok: false,
      status: 400,
      error:
        'សូមបញ្ចូលតម្លៃពិន្ទុបន្ថែមជាលេខលើសពី 0 ក្នុងប្រអប់ Multiplier Badge (ឧ. 15 ឬ 15ពិន្ទុបន្ថែម)។',
    };
  }

  // 4. Determine initial lifecycle status
  const nowMs = Date.now();
  const initialStatus: PromotionStatus =
    endMs <= nowMs ? 'expired' : startMs > nowMs ? 'scheduled' : 'active';

  const summaryKm = buildPromotionSummaryKm(
    requestedCodes,
    bonusPoints,
    input.multiplierBadgeKm
  );

  const dbPayload: Record<string, unknown> = {
    badge_km: input.badgeKm.trim(),
    title_km: input.titleKm.trim() || summaryKm,
    subtitle_km: input.subtitleKm.trim(),
    multiplier_badge_km: input.multiplierBadgeKm.trim() || `${bonusPoints}ពិន្ទុបន្ថែម`,
    bonus_points: bonusPoints,
    model_codes: requestedCodes,
    model_ids: modelIds,
    start_date: new Date(startMs).toISOString(),
    end_date: new Date(endMs).toISOString(),
    timezone: input.timezone?.trim() || 'Asia/Phnom_Penh',
    status: initialStatus,
    summary_km: summaryKm,
    ended_at: null,
  };

  if (input.createdBy) {
    dbPayload.created_by = input.createdBy;
  }

  let previousModelCodes: string[] = [];
  let savedRow: DbRow | null = null;

  if (isEditing) {
    const { data: existingPromo, error: existingErr } = await client
      .from('promotions')
      .select('id, model_codes')
      .eq('id', promotionId)
      .maybeSingle();

    if (existingErr) {
      if (isMissingRelationError(existingErr)) {
        return { ok: false, status: 400, error: PROMOTIONS_MIGRATION_MISSING_ERROR };
      }
      return {
        ok: false,
        status: 500,
        error: `Supabase update promotion error: ${existingErr.message}`,
      };
    }

    const foundBeforeUpdate = Boolean(existingPromo);
    if (existingPromo) {
      previousModelCodes = strArrayVal(existingPromo as DbRow, 'model_codes').map(
        (c) => c.toUpperCase()
      );
    }

    const { data, error } = await client
      .from('promotions')
      .update(dbPayload)
      .eq('id', promotionId)
      .select('*')
      .maybeSingle();

    if (error) {
      if (isMissingRelationError(error)) {
        return { ok: false, status: 400, error: PROMOTIONS_MIGRATION_MISSING_ERROR };
      }
      return {
        ok: false,
        status: 500,
        error: `Supabase update promotion error: ${error.message}`,
      };
    }

    if (!data) {
      return {
        ok: false,
        status: foundBeforeUpdate ? 403 : 404,
        error: foundBeforeUpdate
          ? 'Supabase update promotion error: Supabase RLS policy blocked updating or returning this promotion.'
          : 'Supabase update promotion error: Promotion record not found or blocked by Supabase RLS policy.',
      };
    }

    savedRow = data as DbRow;
  } else {
    const { data, error } = await client
      .from('promotions')
      .insert(dbPayload)
      .select('*')
      .maybeSingle();

    if (error) {
      if (isMissingRelationError(error)) {
        return { ok: false, status: 400, error: PROMOTIONS_MIGRATION_MISSING_ERROR };
      }
      return {
        ok: false,
        status: 500,
        error: `Supabase insert promotion error: ${error.message}`,
      };
    }

    if (!data) {
      return {
        ok: false,
        status: 403,
        error:
          'Supabase insert promotion error: Supabase RLS policy blocked inserting or returning this promotion.',
      };
    }

    savedRow = data as DbRow;
  }

  // Sync active/expired/scheduled promotions and rac_models.bonus_points
  const synced = await syncPromotionsAndBonusPointsOnServer(client);
  if (!synced.ok) {
    return {
      ok: false,
      status: 500,
      error:
        synced.error ??
        'Promotion saved, but failed to sync rac_models bonus_points.',
    };
  }

  // If models were removed during Edit (or promo was saved as scheduled/expired),
  // ensure any previously-linked model not covered by an active promo resets to 0
  const activeSet = new Set<string>();
  for (const p of synced.promotions) {
    if (isPromotionCurrentlyActive(p)) {
      for (const c of p.modelCodes) activeSet.add(c.toUpperCase());
    }
  }

  const candidateResetCodes = Array.from(
    new Set([
      ...previousModelCodes,
      ...(initialStatus !== 'active' ? requestedCodes : []),
    ])
  ).filter((c) => !activeSet.has(c));

  if (candidateResetCodes.length > 0) {
    const resetRes = await updateRacModelsBonusPoints(client, candidateResetCodes, 0);
    if (!resetRes.ok) {
      return {
        ok: false,
        status: 500,
        error:
          resetRes.error ??
          'Promotion updated, but failed to reset rac_models bonus_points.',
      };
    }
  }

  const mappedPromo = savedRow ? mapPromotionRow(savedRow) : undefined;
  return {
    ok: true,
    promotion: mappedPromo,
    promotions: synced.promotions,
  };
}

export async function endPromotionEarlyOnServer(
  client: SupabaseClient,
  promoId: string
): Promise<{
  ok: boolean;
  promotions?: PromotionRecord[];
  error?: string;
  status?: number;
}> {
  const cleanId = promoId.trim();
  if (!cleanId) {
    return {
      ok: false,
      status: 400,
      error: 'Supabase end promotion error: Promotion ID is required.',
    };
  }
  if (!isUuidString(cleanId)) {
    return {
      ok: false,
      status: 400,
      error: 'Supabase end promotion error: Invalid Promotion ID format.',
    };
  }

  const { data: existing, error: fetchErr } = await client
    .from('promotions')
    .select('*')
    .eq('id', cleanId)
    .maybeSingle();

  if (fetchErr) {
    if (isMissingRelationError(fetchErr)) {
      return { ok: false, status: 400, error: PROMOTIONS_MIGRATION_MISSING_ERROR };
    }
    return {
      ok: false,
      status: 500,
      error: `Supabase end promotion error: ${fetchErr.message}`,
    };
  }

  if (!existing) {
    return {
      ok: false,
      status: 404,
      error:
        'Supabase end promotion error: Promotion record not found or blocked by Supabase RLS policy.',
    };
  }

  const targetCodes = strArrayVal(existing as DbRow, 'model_codes').map((c) =>
    c.toUpperCase()
  );

  const { data: endedRow, error: updErr } = await client
    .from('promotions')
    .update({
      status: 'ended',
      ended_at: new Date().toISOString(),
    })
    .eq('id', cleanId)
    .select('id')
    .maybeSingle();

  if (updErr) {
    return {
      ok: false,
      status: 500,
      error: `Supabase end promotion error: ${updErr.message}`,
    };
  }

  if (!endedRow) {
    return {
      ok: false,
      status: 403,
      error:
        'Supabase end promotion error: Supabase RLS policy blocked ending this promotion.',
    };
  }

  const synced = await syncPromotionsAndBonusPointsOnServer(client);
  if (!synced.ok) {
    return { ok: false, status: 500, error: synced.error };
  }

  // Explicitly ensure models from this ended promo reset to 0 unless in another active promo
  const stillActiveCodes = new Set<string>();
  for (const p of synced.promotions) {
    if (isPromotionCurrentlyActive(p)) {
      for (const c of p.modelCodes) stillActiveCodes.add(c.toUpperCase());
    }
  }
  const toReset = targetCodes.filter((c) => !stillActiveCodes.has(c));
  if (toReset.length > 0) {
    const resetRes = await updateRacModelsBonusPoints(client, toReset, 0);
    if (!resetRes.ok) {
      return { ok: false, status: 500, error: resetRes.error };
    }
  }

  return { ok: true, promotions: synced.promotions };
}

export async function deletePromotionOnServer(
  client: SupabaseClient,
  promoId: string
): Promise<{
  ok: boolean;
  promotions?: PromotionRecord[];
  error?: string;
  status?: number;
}> {
  const cleanId = promoId.trim();
  if (!cleanId) {
    return {
      ok: false,
      status: 400,
      error: 'Supabase delete promotion error: Promotion ID is required.',
    };
  }
  if (!isUuidString(cleanId)) {
    return {
      ok: false,
      status: 400,
      error: 'Supabase delete promotion error: Invalid Promotion ID format.',
    };
  }

  const { data: existing, error: fetchErr } = await client
    .from('promotions')
    .select('id, model_codes')
    .eq('id', cleanId)
    .maybeSingle();

  if (fetchErr) {
    if (isMissingRelationError(fetchErr)) {
      return { ok: false, status: 400, error: PROMOTIONS_MIGRATION_MISSING_ERROR };
    }
    return {
      ok: false,
      status: 500,
      error: `Supabase delete promotion error: ${fetchErr.message}`,
    };
  }

  if (!existing) {
    return {
      ok: false,
      status: 404,
      error:
        'Supabase delete promotion error: Promotion record not found or blocked by Supabase RLS policy.',
    };
  }

  const targetCodes = strArrayVal(existing as DbRow, 'model_codes').map((c) =>
    c.toUpperCase()
  );

  const { data: deletedRows, error: delErr } = await client
    .from('promotions')
    .delete()
    .eq('id', cleanId)
    .select('id');

  if (delErr) {
    return {
      ok: false,
      status: 500,
      error: `Supabase delete promotion error: ${delErr.message}`,
    };
  }

  if (!deletedRows || deletedRows.length === 0) {
    return {
      ok: false,
      status: 403,
      error:
        'Supabase delete promotion error: Supabase RLS policy blocked deleting this promotion.',
    };
  }

  const synced = await syncPromotionsAndBonusPointsOnServer(client);
  if (!synced.ok) {
    return { ok: false, status: 500, error: synced.error };
  }

  const stillActiveCodes = new Set<string>();
  for (const p of synced.promotions) {
    if (isPromotionCurrentlyActive(p)) {
      for (const c of p.modelCodes) stillActiveCodes.add(c.toUpperCase());
    }
  }
  const toReset = targetCodes.filter((c) => !stillActiveCodes.has(c));
  if (toReset.length > 0) {
    const resetRes = await updateRacModelsBonusPoints(client, toReset, 0);
    if (!resetRes.ok) {
      return { ok: false, status: 500, error: resetRes.error };
    }
  }

  return { ok: true, promotions: synced.promotions };
}
