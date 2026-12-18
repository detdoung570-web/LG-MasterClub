import type { SupabaseClient } from '@supabase/supabase-js';
import { parsePointsValue } from '@/lib/pointsUtils';
import type { PointsTableModelRecord } from '@/types/club';

type DbRow = Record<string, unknown>;

const PT_ORDER_PREFIX = 'PT_ORDER:';

function isMissingRelationError(error: { code?: string; message?: string }): boolean {
  const msg = (error.message ?? '').toLowerCase();
  return (
    error.code === '42P01' ||
    error.code === 'PGRST205' ||
    msg.includes('does not exist') ||
    msg.includes('could not find the table')
  );
}

function isMissingColumnError(error: { code?: string; message?: string }): boolean {
  const msg = (error.message ?? '').toLowerCase();
  return (
    error.code === '42703' ||
    error.code === 'PGRST204' ||
    msg.includes('column') ||
    msg.includes('schema cache')
  );
}

function isUuidString(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
    value.trim()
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

function numVal(row: DbRow, fallback: number, ...keys: string[]): number {
  for (const key of keys) {
    const val = row[key];
    if (typeof val === 'number' && Number.isFinite(val)) return val;
    if (typeof val === 'string' && val.trim() !== '') {
      const parsed = Number(val);
      if (Number.isFinite(parsed)) return parsed;
    }
  }
  return fallback;
}

export function inferHpLabelFromRacModel(row: DbRow): string {
  const explicitHp = strVal(row, 'hp_label', 'hpLabel');
  if (explicitHp) return explicitHp;

  const rawCapacity = strVal(row, 'capacity');
  const rawName = strVal(row, 'name', 'model_name');

  const isPlaceholderCapacity =
    !rawCapacity || rawCapacity.replace(/\s+/g, '').toUpperCase() === '1.0HP';

  if (isPlaceholderCapacity && rawName) {
    const hpMatch = rawName.match(/(\d+(?:\.\d+)?)\s*HP/i);
    if (hpMatch) {
      const num = Number(hpMatch[1]);
      if (Number.isFinite(num) && num > 0) {
        return `${Number.isInteger(num) ? String(num) : String(num)}HP`;
      }
    }
  }

  if (rawCapacity) {
    return rawCapacity.replace(/\s+/g, '');
  }

  return '1HP';
}

function parseSortOrderFromRacRow(row: DbRow, fallbackOrder: number): number {
  const explicit = row.sort_order ?? row.sortOrder;
  if (typeof explicit === 'number' && Number.isFinite(explicit) && explicit >= 1) {
    return Math.round(explicit);
  }
  if (typeof explicit === 'string' && explicit.trim() !== '') {
    const n = Number(explicit);
    if (Number.isFinite(n) && n >= 1) return Math.round(n);
  }

  const rawPrefix = strVal(row, 'prefix');
  if (rawPrefix.startsWith(PT_ORDER_PREFIX)) {
    const parsed = Number(rawPrefix.slice(PT_ORDER_PREFIX.length));
    if (Number.isFinite(parsed) && parsed >= 1) {
      return Math.round(parsed);
    }
  }

  return fallbackOrder;
}

function sortPointsTableRecords(rows: PointsTableModelRecord[]): PointsTableModelRecord[] {
  return [...rows].sort((a, b) => {
    if (a.sortOrder !== b.sortOrder) return a.sortOrder - b.sortOrder;
    const ta = a.createdAt ? new Date(a.createdAt).getTime() : 0;
    const tb = b.createdAt ? new Date(b.createdAt).getTime() : 0;
    if (Number.isFinite(ta) && Number.isFinite(tb) && ta !== tb) return ta - tb;
    return a.modelCode.localeCompare(b.modelCode);
  });
}

function mapDedicatedPointsTableRow(
  row: DbRow,
  index: number,
  racByCode: Map<string, { id: string; bonusPoints: number }>
): PointsTableModelRecord {
  const modelCode = strVal(row, 'model_code', 'modelCode', 'code').toUpperCase();
  const matchedRac = racByCode.get(modelCode);
  return {
    id: String(row.id ?? ''),
    sortOrder: Math.max(1, Math.round(numVal(row, index + 1, 'sort_order', 'sortOrder'))),
    modelCode,
    hpLabel: strVal(row, 'hp_label', 'hpLabel', 'capacity') || '1HP',
    points: parsePointsValue(row.points ?? row.base_points, 0),
    bonusPoints: matchedRac?.bonusPoints ?? 0,
    isActive: typeof row.is_active === 'boolean' ? row.is_active : true,
    racModelId: strVal(row, 'rac_model_id', 'racModelId') || matchedRac?.id,
    createdAt: strVal(row, 'created_at', 'createdAt') || undefined,
    updatedAt: strVal(row, 'updated_at', 'updatedAt') || undefined,
  };
}

function mapRacFallbackPointsRow(row: DbRow, index: number): PointsTableModelRecord {
  const modelCode = strVal(row, 'code', 'model_code').toUpperCase();
  return {
    id: String(row.id ?? ''),
    sortOrder: parseSortOrderFromRacRow(row, index + 1),
    modelCode,
    hpLabel: inferHpLabelFromRacModel(row),
    points: parsePointsValue(row.base_points ?? row.basePoints, 0),
    bonusPoints: parsePointsValue(row.bonus_points ?? row.bonusPoints, 0),
    isActive: typeof row.is_active === 'boolean' ? row.is_active : true,
    racModelId: String(row.id ?? '') || undefined,
    createdAt: strVal(row, 'created_at', 'createdAt') || undefined,
    updatedAt: strVal(row, 'updated_at', 'updatedAt') || undefined,
  };
}

export async function listPointsTableModelsOnServer(
  client: SupabaseClient,
  options?: { includeInactive?: boolean }
): Promise<{
  ok: boolean;
  rows: PointsTableModelRecord[];
  source: 'points_table_models' | 'rac_models';
  migrationMissing: boolean;
  error?: string;
}> {
  const includeInactive = options?.includeInactive === true;

  const [ptRes, racRes] = await Promise.all([
    client
      .from('points_table_models')
      .select('*')
      .order('sort_order', { ascending: true })
      .order('created_at', { ascending: true }),
    client.from('rac_models').select('*').order('created_at', { ascending: true }),
  ]);

  const racRows = (racRes.data ?? []) as DbRow[];
  const racByCode = new Map<string, { id: string; bonusPoints: number }>();
  for (const r of racRows) {
    const code = strVal(r, 'code', 'model_code').toUpperCase();
    if (code) {
      racByCode.set(code, {
        id: String(r.id ?? ''),
        bonusPoints: parsePointsValue(r.bonus_points ?? r.bonusPoints, 0),
      });
    }
  }

  if (!ptRes.error) {
    const mapped = ((ptRes.data ?? []) as DbRow[])
      .map((row, idx) => mapDedicatedPointsTableRow(row, idx, racByCode))
      .filter((item) => item.modelCode.length > 0 && (includeInactive || item.isActive));

    return {
      ok: true,
      rows: sortPointsTableRecords(mapped),
      source: 'points_table_models',
      migrationMissing: false,
    };
  }

  if (!isMissingRelationError(ptRes.error)) {
    return {
      ok: false,
      rows: [],
      source: 'points_table_models',
      migrationMissing: false,
      error: `Supabase points_table_models error: ${ptRes.error.message}`,
    };
  }

  if (racRes.error) {
    return {
      ok: false,
      rows: [],
      source: 'rac_models',
      migrationMissing: true,
      error: `Supabase rac_models error: ${racRes.error.message}`,
    };
  }

  const fallbackMapped = racRows
    .map((row, idx) => mapRacFallbackPointsRow(row, idx))
    .filter((item) => item.modelCode.length > 0 && (includeInactive || item.isActive));

  return {
    ok: true,
    rows: sortPointsTableRecords(fallbackMapped),
    source: 'rac_models',
    migrationMissing: true,
  };
}

async function syncMatchingRacModelFromPointsRow(
  client: SupabaseClient,
  params: {
    racModelId?: string | null;
    modelCode: string;
    hpLabel: string;
    points: number;
    isActive: boolean;
    sortOrder?: number;
  }
): Promise<string | undefined> {
  let existingRow: DbRow | null = null;
  if (params.racModelId && isUuidString(params.racModelId)) {
    const byId = await client
      .from('rac_models')
      .select('id, code, capacity, base_points, is_active')
      .eq('id', params.racModelId)
      .maybeSingle();
    if (!byId.error && byId.data) {
      existingRow = byId.data as DbRow;
    }
  }

  if (!existingRow) {
    const byCode = await client
      .from('rac_models')
      .select('id, code, capacity, base_points, is_active')
      .ilike('code', params.modelCode)
      .maybeSingle();
    if (!byCode.error && byCode.data) {
      existingRow = byCode.data as DbRow;
    }
  }

  if (existingRow?.id) {
    const updatePayload: Record<string, unknown> = {
      base_points: params.points,
      capacity: params.hpLabel,
      is_active: params.isActive,
    };
    const upd = await client
      .from('rac_models')
      .update(updatePayload)
      .eq('id', String(existingRow.id))
      .select('id')
      .maybeSingle();
    if (upd.error && isMissingColumnError(upd.error)) {
      await client
        .from('rac_models')
        .update({ base_points: params.points, capacity: params.hpLabel })
        .eq('id', String(existingRow.id))
        .select('id')
        .maybeSingle();
    }
    return String(existingRow.id);
  }

  return undefined;
}

async function updateRacModelOrderFallback(
  client: SupabaseClient,
  id: string,
  sortOrder: number,
  extraFields?: Record<string, unknown>
): Promise<{ ok: boolean; row?: DbRow; error?: string }> {
  const payloadWithSortOrder = {
    ...(extraFields ?? {}),
    sort_order: sortOrder,
  };

  const first = await client
    .from('rac_models')
    .update(payloadWithSortOrder)
    .eq('id', id)
    .select('*')
    .maybeSingle();

  if (!first.error) {
    if (!first.data) {
      return {
        ok: false,
        error: 'រកមិនឃើញម៉ូដែលនេះ ឬត្រូវបានរារាំងដោយ Supabase RLS policy។',
      };
    }
    return { ok: true, row: first.data as DbRow };
  }

  if (isMissingColumnError(first.error)) {
    const payloadWithPrefix = {
      ...(extraFields ?? {}),
      prefix: `${PT_ORDER_PREFIX}${sortOrder}`,
    };
    const second = await client
      .from('rac_models')
      .update(payloadWithPrefix)
      .eq('id', id)
      .select('*')
      .maybeSingle();

    if (!second.error) {
      if (!second.data) {
        return {
          ok: false,
          error: 'រកមិនឃើញម៉ូដែលនេះ ឬត្រូវបានរារាំងដោយ Supabase RLS policy។',
        };
      }
      return { ok: true, row: second.data as DbRow };
    }

    if (isMissingColumnError(second.error) && extraFields && Object.keys(extraFields).length > 0) {
      const third = await client
        .from('rac_models')
        .update(extraFields)
        .eq('id', id)
        .select('*')
        .maybeSingle();
      if (!third.error && third.data) {
        return { ok: true, row: third.data as DbRow };
      }
      return {
        ok: false,
        error: third.error?.message ?? 'Unable to update rac_models row.',
      };
    }

    return { ok: false, error: second.error.message };
  }

  return { ok: false, error: first.error.message };
}

export async function createPointsTableModelOnServer(
  client: SupabaseClient,
  input: {
    sortOrder?: number;
    modelCode: string;
    hpLabel: string;
    points: number;
    isActive?: boolean;
  }
): Promise<{
  ok: boolean;
  status?: number;
  row?: PointsTableModelRecord;
  rows?: PointsTableModelRecord[];
  source?: 'points_table_models' | 'rac_models';
  error?: string;
}> {
  const cleanCode = input.modelCode.trim().toUpperCase();
  const cleanHp = input.hpLabel.trim() || '1HP';
  const cleanPoints = parsePointsValue(input.points, NaN);
  const isActive = input.isActive !== false;

  if (cleanCode.length < 2) {
    return {
      ok: false,
      status: 400,
      error: 'សូមបញ្ចូលលេខកូដម៉ូដែលឱ្យបានត្រឹមត្រូវ (Model code is required).',
    };
  }
  if (!Number.isFinite(cleanPoints) || cleanPoints <= 0) {
    return {
      ok: false,
      status: 400,
      error: 'ពិន្ទុត្រូវតែជាចំនួនវិជ្ជមានធំជាង 0 (Points must be greater than 0).',
    };
  }

  const currentList = await listPointsTableModelsOnServer(client, {
    includeInactive: true,
  });
  if (!currentList.ok) {
    return { ok: false, status: 500, error: currentList.error };
  }

  const nextSortOrder =
    typeof input.sortOrder === 'number' &&
    Number.isFinite(input.sortOrder) &&
    input.sortOrder >= 1
      ? Math.round(input.sortOrder)
      : currentList.rows.length + 1;

  if (currentList.source === 'points_table_models') {
    const existingDup = await client
      .from('points_table_models')
      .select('id, model_code')
      .ilike('model_code', cleanCode)
      .maybeSingle();

    if (existingDup.error && !isMissingRelationError(existingDup.error)) {
      return { ok: false, status: 500, error: existingDup.error.message };
    }
    if (existingDup.data) {
      return {
        ok: false,
        status: 409,
        error: `ម៉ូដែល "${cleanCode}" មានរួចហើយនៅក្នុងតារាងពិន្ទុ។`,
      };
    }

    const linkedRacId = await syncMatchingRacModelFromPointsRow(client, {
      modelCode: cleanCode,
      hpLabel: cleanHp,
      points: cleanPoints,
      isActive,
      sortOrder: nextSortOrder,
    });

    const insertRes = await client
      .from('points_table_models')
      .insert({
        sort_order: nextSortOrder,
        model_code: cleanCode,
        hp_label: cleanHp,
        points: cleanPoints,
        is_active: isActive,
        rac_model_id: linkedRacId ?? null,
      })
      .select('*')
      .maybeSingle();

    if (insertRes.error) {
      return {
        ok: false,
        status: 400,
        error: `មិនអាចបន្ថែមម៉ូដែលបានទេ: ${insertRes.error.message}`,
      };
    }
    if (!insertRes.data) {
      return {
        ok: false,
        status: 403,
        error:
          'មិនអាចបន្ថែមម៉ូដែលបានទេ (Record blocked by Supabase RLS policy).',
      };
    }

    const refreshed = await listPointsTableModelsOnServer(client, {
      includeInactive: true,
    });
    const createdRow = refreshed.rows.find(
      (r) => r.id === String((insertRes.data as DbRow).id ?? '')
    );
    return {
      ok: true,
      row: createdRow,
      rows: refreshed.rows,
      source: refreshed.source,
    };
  }

  // Fallback directly onto `rac_models`
  const existingRac = await client
    .from('rac_models')
    .select('id, code')
    .ilike('code', cleanCode)
    .maybeSingle();

  if (existingRac.error) {
    return { ok: false, status: 500, error: existingRac.error.message };
  }
  if (existingRac.data) {
    return {
      ok: false,
      status: 409,
      error: `ម៉ូដែល "${cleanCode}" មានរួចហើយនៅក្នុងប្រព័ន្ធ (rac_models)។`,
    };
  }

  const baseRacInsert = {
    code: cleanCode,
    name: `${cleanHp} Inverter air conditioner (${cleanCode})`,
    series: 'VM Series',
    capacity: cleanHp,
    base_points: cleanPoints,
    bonus_points: 0,
    serial_prefix: `LG-${cleanCode.slice(0, 6)}`,
    is_double_promo: false,
    is_active: isActive,
  };

  let inserted = await client
    .from('rac_models')
    .insert({ ...baseRacInsert, sort_order: nextSortOrder })
    .select('*')
    .maybeSingle();

  if (inserted.error && isMissingColumnError(inserted.error)) {
    inserted = await client
      .from('rac_models')
      .insert({ ...baseRacInsert, prefix: `${PT_ORDER_PREFIX}${nextSortOrder}` })
      .select('*')
      .maybeSingle();
  }

  if (inserted.error) {
    return {
      ok: false,
      status: 400,
      error: `មិនអាចបន្ថែមម៉ូដែលក្នុង rac_models បានទេ: ${inserted.error.message}`,
    };
  }
  if (!inserted.data) {
    return {
      ok: false,
      status: 403,
      error:
        'មិនអាចបន្ថែមម៉ូដែលបានទេ (Blocked by Supabase RLS policy).',
    };
  }

  const refreshed = await listPointsTableModelsOnServer(client, {
    includeInactive: true,
  });
  const createdRow = refreshed.rows.find(
    (r) => r.id === String((inserted.data as DbRow).id ?? '')
  );
  return {
    ok: true,
    row: createdRow,
    rows: refreshed.rows,
    source: refreshed.source,
  };
}

export async function updatePointsTableModelOnServer(
  client: SupabaseClient,
  input: {
    id: string;
    sortOrder?: number;
    modelCode?: string;
    hpLabel?: string;
    points?: number;
    isActive?: boolean;
  }
): Promise<{
  ok: boolean;
  status?: number;
  row?: PointsTableModelRecord;
  rows?: PointsTableModelRecord[];
  source?: 'points_table_models' | 'rac_models';
  error?: string;
}> {
  const cleanId = input.id.trim();
  if (!cleanId) {
    return { ok: false, status: 400, error: 'Model ID is required.' };
  }

  const currentList = await listPointsTableModelsOnServer(client, {
    includeInactive: true,
  });
  if (!currentList.ok) {
    return { ok: false, status: 500, error: currentList.error };
  }

  const existingItem = currentList.rows.find((r) => r.id === cleanId);
  if (!existingItem) {
    return { ok: false, status: 404, error: 'រកមិនឃើញម៉ូដែលនេះក្នុងប្រព័ន្ធទេ។' };
  }

  const nextCode =
    input.modelCode !== undefined
      ? input.modelCode.trim().toUpperCase()
      : existingItem.modelCode;
  const nextHp =
    input.hpLabel !== undefined
      ? input.hpLabel.trim() || '1HP'
      : existingItem.hpLabel;
  const nextPoints =
    input.points !== undefined
      ? parsePointsValue(input.points, NaN)
      : existingItem.points;
  const nextSortOrder =
    input.sortOrder !== undefined &&
    Number.isFinite(input.sortOrder) &&
    input.sortOrder >= 1
      ? Math.round(input.sortOrder)
      : existingItem.sortOrder;
  const nextActive =
    input.isActive !== undefined ? input.isActive : existingItem.isActive;

  if (nextCode.length < 2) {
    return {
      ok: false,
      status: 400,
      error: 'សូមបញ្ចូលលេខកូដម៉ូដែលឱ្យបានត្រឹមត្រូវ (Model code is required).',
    };
  }
  if (!Number.isFinite(nextPoints) || nextPoints <= 0) {
    return {
      ok: false,
      status: 400,
      error: 'ពិន្ទុត្រូវតែជាចំនួនវិជ្ជមានធំជាង 0 (Points must be greater than 0).',
    };
  }

  const duplicateOther = currentList.rows.find(
    (r) => r.id !== cleanId && r.modelCode.toUpperCase() === nextCode
  );
  if (duplicateOther) {
    return {
      ok: false,
      status: 409,
      error: `ម៉ូដែល "${nextCode}" មានរួចហើយនៅក្នុងតារាងពិន្ទុ។`,
    };
  }

  if (currentList.source === 'points_table_models') {
    const linkedRacId = await syncMatchingRacModelFromPointsRow(client, {
      racModelId: existingItem.racModelId,
      modelCode: nextCode,
      hpLabel: nextHp,
      points: nextPoints,
      isActive: nextActive,
      sortOrder: nextSortOrder,
    });

    const updRes = await client
      .from('points_table_models')
      .update({
        sort_order: nextSortOrder,
        model_code: nextCode,
        hp_label: nextHp,
        points: nextPoints,
        is_active: nextActive,
        rac_model_id: linkedRacId ?? existingItem.racModelId ?? null,
      })
      .eq('id', cleanId)
      .select('*')
      .maybeSingle();

    if (updRes.error) {
      return {
        ok: false,
        status: 400,
        error: `មិនអាចកែប្រែម៉ូដែលបានទេ: ${updRes.error.message}`,
      };
    }
    if (!updRes.data) {
      return {
        ok: false,
        status: 403,
        error: 'រកមិនឃើញម៉ូដែល ឬត្រូវបានរារាំងដោយ Supabase RLS policy។',
      };
    }

    const refreshed = await listPointsTableModelsOnServer(client, {
      includeInactive: true,
    });
    return {
      ok: true,
      row: refreshed.rows.find((r) => r.id === cleanId),
      rows: refreshed.rows,
      source: refreshed.source,
    };
  }

  // Fallback directly onto `rac_models` (do NOT touch bonus_points so promotion sync stays intact!)
  const updFallback = await updateRacModelOrderFallback(
    client,
    cleanId,
    nextSortOrder,
    {
      code: nextCode,
      capacity: nextHp,
      base_points: nextPoints,
      is_active: nextActive,
    }
  );
  if (!updFallback.ok) {
    return { ok: false, status: 400, error: updFallback.error };
  }

  const refreshed = await listPointsTableModelsOnServer(client, {
    includeInactive: true,
  });
  return {
    ok: true,
    row: refreshed.rows.find((r) => r.id === cleanId),
    rows: refreshed.rows,
    source: refreshed.source,
  };
}

export async function reorderPointsTableModelsOnServer(
  client: SupabaseClient,
  orderedIds: string[]
): Promise<{
  ok: boolean;
  status?: number;
  rows?: PointsTableModelRecord[];
  source?: 'points_table_models' | 'rac_models';
  error?: string;
}> {
  const cleanIds = orderedIds.map((id) => id.trim()).filter(Boolean);
  if (cleanIds.length === 0) {
    return { ok: false, status: 400, error: 'orderedIds array is required.' };
  }

  const currentList = await listPointsTableModelsOnServer(client, {
    includeInactive: true,
  });
  if (!currentList.ok) {
    return { ok: false, status: 500, error: currentList.error };
  }

  const remainingIds = currentList.rows
    .map((r) => r.id)
    .filter((id) => !cleanIds.includes(id));
  const finalOrderIds = [...cleanIds, ...remainingIds];

  if (currentList.source === 'points_table_models') {
    for (let i = 0; i < finalOrderIds.length; i += 1) {
      const id = finalOrderIds[i];
      const { error } = await client
        .from('points_table_models')
        .update({ sort_order: i + 1 })
        .eq('id', id)
        .select('id')
        .maybeSingle();
      if (error) {
        return { ok: false, status: 400, error: error.message };
      }
    }
  } else {
    for (let i = 0; i < finalOrderIds.length; i += 1) {
      const id = finalOrderIds[i];
      const res = await updateRacModelOrderFallback(client, id, i + 1);
      if (!res.ok) {
        return { ok: false, status: 400, error: res.error };
      }
    }
  }

  const refreshed = await listPointsTableModelsOnServer(client, {
    includeInactive: true,
  });
  return {
    ok: true,
    rows: refreshed.rows,
    source: refreshed.source,
  };
}

export async function deletePointsTableModelOnServer(
  client: SupabaseClient,
  id: string
): Promise<{
  ok: boolean;
  status?: number;
  rows?: PointsTableModelRecord[];
  source?: 'points_table_models' | 'rac_models';
  error?: string;
}> {
  const cleanId = id.trim();
  if (!cleanId) {
    return { ok: false, status: 400, error: 'Model ID is required.' };
  }

  const currentList = await listPointsTableModelsOnServer(client, {
    includeInactive: true,
  });
  if (!currentList.ok) {
    return { ok: false, status: 500, error: currentList.error };
  }

  const target = currentList.rows.find((r) => r.id === cleanId);
  if (!target) {
    return { ok: false, status: 404, error: 'រកមិនឃើញម៉ូដែលនេះទេ។' };
  }

  if (currentList.source === 'points_table_models') {
    const delRes = await client
      .from('points_table_models')
      .delete()
      .eq('id', cleanId)
      .select('id')
      .maybeSingle();
    if (delRes.error) {
      return {
        ok: false,
        status: 400,
        error: `មិនអាចលុបម៉ូដែលបានទេ: ${delRes.error.message}`,
      };
    }
    if (!delRes.data) {
      return {
        ok: false,
        status: 403,
        error: 'មិនអាចលុបម៉ូដែលបានទេ (Blocked by Supabase RLS policy).',
      };
    }
  } else {
    // Safety check in fallback mode so we never break linked serials or installation history
    const [serialByIdRes, serialByCodeRes, installRef] = await Promise.all([
      client
        .from('product_serials')
        .select('id')
        .eq('model_id', cleanId)
        .limit(1)
        .maybeSingle(),
      client
        .from('product_serials')
        .select('id')
        .ilike('model_code', target.modelCode)
        .limit(1)
        .maybeSingle(),
      client
        .from('installations')
        .select('id')
        .ilike('model_code', target.modelCode)
        .limit(1)
        .maybeSingle(),
    ]);

    if (serialByIdRes.data || serialByCodeRes.data || installRef.data) {
      return {
        ok: false,
        status: 409,
        error:
          'ម៉ូដែលនេះមានប្រវត្តិស្កេន ឬលេខស៊េរីភ្ជាប់រួចហើយ — សូមបិទការបង្ហាញ (Hide/Inactive) ជំនួសឱ្យការលុប ឬ Run SQL Migration 20261217_points_table_models.sql។',
      };
    }

    const delRes = await client
      .from('rac_models')
      .delete()
      .eq('id', cleanId)
      .select('id')
      .maybeSingle();
    if (delRes.error) {
      return {
        ok: false,
        status: 400,
        error: `មិនអាចលុបម៉ូដែលបានទេ: ${delRes.error.message}`,
      };
    }
    if (!delRes.data) {
      return {
        ok: false,
        status: 403,
        error: 'មិនអាចលុបម៉ូដែលបានទេ (Blocked by Supabase RLS policy).',
      };
    }
  }

  const refreshed = await listPointsTableModelsOnServer(client, {
    includeInactive: true,
  });
  return {
    ok: true,
    rows: refreshed.rows,
    source: refreshed.source,
  };
}
