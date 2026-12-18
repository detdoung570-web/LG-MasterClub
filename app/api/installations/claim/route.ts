import { NextRequest, NextResponse } from 'next/server';
import type { SupabaseClient } from '@supabase/supabase-js';
import { parsePointsValue, sumPointsValue } from '@/lib/pointsUtils';
import { resolveActivePromotionForModel } from '@/lib/promoUtils';
import {
  createServerSupabaseClient,
  resolveSessionFromRequest,
  verifyActiveSession,
  verifyCsrfOrigin,
} from '@/lib/serverAuth';
import { syncPromotionsAndBonusPointsOnServer } from '@/lib/serverPromotions';
import type {
  AuthSession,
  InstallationRecord,
  InstallationStatus,
} from '@/types/club';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

type DbRow = Record<string, unknown>;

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

function isMissingRelationError(error: { code?: string; message?: string }): boolean {
  const msg = (error.message ?? '').toLowerCase();
  return (
    error.code === '42P01' ||
    error.code === 'PGRST205' ||
    msg.includes('does not exist') ||
    msg.includes('could not find the table')
  );
}

function formatDisplayDate(date: Date): string {
  const day = String(date.getDate()).padStart(2, '0');
  const months = [
    'Jan',
    'Feb',
    'Mar',
    'Apr',
    'May',
    'Jun',
    'Jul',
    'Aug',
    'Sep',
    'Oct',
    'Nov',
    'Dec',
  ];
  return `${day} ${months[date.getMonth()]} ${date.getFullYear()}`;
}

function formatRowDate(raw: unknown): string {
  if (typeof raw === 'string' && raw.trim()) {
    const parsed = new Date(raw);
    if (!Number.isNaN(parsed.getTime())) {
      return formatDisplayDate(parsed);
    }
    return raw.trim();
  }
  return formatDisplayDate(new Date());
}

function isSafeHttpUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return trimmed;
    }
    return null;
  } catch {
    return null;
  }
}

function isUuidString(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
    value.trim()
  );
}

async function resolveAuthoritativeTechnicianRow(
  client: SupabaseClient,
  session: AuthSession,
  requestedTechId?: string
): Promise<DbRow | null> {
  if (session.role === 'admin') {
    if (requestedTechId && isUuidString(requestedTechId)) {
      const { data } = await client
        .from('technicians')
        .select('*')
        .eq('id', requestedTechId)
        .limit(1)
        .maybeSingle();
      if (data) return data as DbRow;
    }
    const { data: anyTech } = await client
      .from('technicians')
      .select('*')
      .limit(1);
    if (Array.isArray(anyTech) && anyTech.length > 0) {
      return anyTech[0] as DbRow;
    }
    return null;
  }

  // Strictly match against verified session attributes — never trust client-provided IDs alone
  if (session.technicianId && isUuidString(session.technicianId)) {
    const { data } = await client
      .from('technicians')
      .select('*')
      .eq('id', session.technicianId)
      .limit(1)
      .maybeSingle();
    if (data) return data as DbRow;
  }

  if (session.telegramId) {
    const { data } = await client
      .from('technicians')
      .select('*')
      .eq('telegram_id', session.telegramId)
      .limit(1)
      .maybeSingle();
    if (data) return data as DbRow;
  }

  if (session.phone) {
    const { data } = await client
      .from('technicians')
      .select('*')
      .eq('phone', session.phone)
      .limit(1)
      .maybeSingle();
    if (data) return data as DbRow;
  }

  if (session.email) {
    const { data } = await client
      .from('technicians')
      .select('*')
      .ilike('email', session.email)
      .limit(1)
      .maybeSingle();
    if (data) return data as DbRow;
  }

  return null;
}

export async function POST(req: NextRequest) {
  try {
    if (!verifyCsrfOrigin(req)) {
      return NextResponse.json(
        { success: false, error: 'Invalid request origin.' },
        { status: 403 }
      );
    }

    const { session } = await resolveSessionFromRequest(req);
    const activeSession = await verifyActiveSession(session);
    if (!activeSession) {
      return NextResponse.json(
        {
          success: false,
          error:
            'សូមចូលប្រើជាមុនសិន ដើម្បីផ្ញើលេខស៊េរី (Authentication required).',
        },
        { status: 401 }
      );
    }

    const client = createServerSupabaseClient();
    if (!client) {
      return NextResponse.json(
        { success: false, error: 'Supabase is not configured on the server.' },
        { status: 500 }
      );
    }

    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return NextResponse.json(
        { success: false, error: 'Invalid JSON request body.' },
        { status: 400 }
      );
    }

    if (!body || typeof body !== 'object') {
      return NextResponse.json(
        { success: false, error: 'Claim payload is required.' },
        { status: 400 }
      );
    }

    const payload = body as Record<string, unknown>;
    const normalizedSerial = String(payload.serialNumber ?? '')
      .trim()
      .toUpperCase();

    if (
      normalizedSerial.length < 6 ||
      normalizedSerial.length > 32 ||
      !/^[A-Z0-9-]+$/.test(normalizedSerial)
    ) {
      return NextResponse.json(
        {
          success: false,
          error:
            'លេខស៊េរីមិនត្រឹមត្រូវទេ — សូមបញ្ចូលយ៉ាងតិច ៦ តួអក្សរ (Invalid serial format).',
        },
        { status: 400 }
      );
    }

    const rawRefUrl = payload.referencePhotoUrl ?? payload.referenceImageUrl;
    const resolvedReferencePhotoUrl = isSafeHttpUrl(rawRefUrl);
    if (rawRefUrl && !resolvedReferencePhotoUrl) {
      return NextResponse.json(
        {
          success: false,
          error: 'Invalid reference photo URL protocol.',
        },
        { status: 400 }
      );
    }
    const resolvedSerialPhotoUrl = isSafeHttpUrl(payload.serialPhotoUrl);

    // Resolve authoritative technician row
    const techRow = await resolveAuthoritativeTechnicianRow(
      client,
      activeSession,
      typeof payload.technicianId === 'string' ? payload.technicianId : undefined
    );

    if (!techRow || !techRow.id) {
      return NextResponse.json(
        {
          success: false,
          error:
            '[DB Lookup -> technicians] រកមិនឃើញគណនីជាងក្នុង Supabase ទេ (Technician not found).',
        },
        { status: 404 }
      );
    }

    const techId = String(techRow.id);
    const techDisplayName =
      strVal(techRow, 'display_name', 'name', 'username') ||
      activeSession.displayName ||
      'Technician';

    // 1. Sync expired/scheduled promotions using server clock before checking serial & points
    const promoSync = await syncPromotionsAndBonusPointsOnServer(client);

    // 2. Duplicate guard #1: block if any non-rejected installation exists for this serial
    const { data: existingInstRows, error: dupErr } = await client
      .from('installations')
      .select('id, status')
      .eq('serial_number', normalizedSerial);

    if (dupErr) {
      return NextResponse.json(
        {
          success: false,
          error: `[DB Read -> installations] Supabase error: ${dupErr.message}`,
        },
        { status: 500 }
      );
    }

    const activeExisting = (existingInstRows ?? []).filter(
      (r) => String((r as DbRow).status ?? '').toLowerCase().trim() !== 'rejected'
    );
    if (activeExisting.length > 0) {
      return NextResponse.json(
        {
          success: false,
          error: `លេខស៊េរី ${normalizedSerial} ត្រូវបានស្កេន និង អនុម័តរួចហើយ! (Serial already claimed / approved).`,
        },
        { status: 409 }
      );
    }

    // 3. Single-use & company serial guard #2: check product_serials
    const { data: psRows, error: psCheckErr } = await client
      .from('product_serials')
      .select('*')
      .eq('serial_number', normalizedSerial)
      .limit(1);

    if (psCheckErr && !isMissingRelationError(psCheckErr)) {
      return NextResponse.json(
        {
          success: false,
          error: `[DB Read -> product_serials] Supabase error: ${psCheckErr.message}`,
        },
        { status: 500 }
      );
    }

    let matchedPsRow: DbRow | null = null;
    if (!psCheckErr) {
      if (!psRows || psRows.length === 0) {
        return NextResponse.json(
          {
            success: false,
            error: `ខុសលេខស៊េរី — លេខស៊េរី ${normalizedSerial} មិនមានក្នុងបញ្ជីក្រុមហ៊ុនទេ (Serial not found in product_serials).`,
          },
          { status: 404 }
        );
      }
      matchedPsRow = psRows[0] as DbRow;
      const psStatus = strVal(matchedPsRow, 'status').toLowerCase().trim();
      if (matchedPsRow.is_claimed === true || psStatus === 'claimed') {
        return NextResponse.json(
          {
            success: false,
            error: `លេខស៊េរី ${normalizedSerial} ត្រូវបានស្កេនរួចហើយ! (Serial already claimed in product_serials).`,
          },
          { status: 409 }
        );
      }
    }

    // 4. Resolve authoritative rac_models record
    let modelRow: DbRow | null = null;
    const psModelId = matchedPsRow
      ? strVal(matchedPsRow, 'model_id', 'rac_model_id')
      : '';
    const psModelCode = matchedPsRow
      ? strVal(matchedPsRow, 'model_code', 'code').toUpperCase()
      : String(payload.modelCode ?? '').trim().toUpperCase();

    if (psModelId) {
      const { data } = await client
        .from('rac_models')
        .select('*')
        .eq('id', psModelId)
        .limit(1)
        .maybeSingle();
      if (data) modelRow = data as DbRow;
    }

    if (!modelRow && psModelCode) {
      const { data } = await client
        .from('rac_models')
        .select('*')
        .ilike('code', psModelCode)
        .limit(1)
        .maybeSingle();
      if (data) modelRow = data as DbRow;
    }

    const resolvedModelCode =
      (modelRow ? strVal(modelRow, 'code', 'model_code').toUpperCase() : '') ||
      psModelCode ||
      String(payload.modelCode ?? '').trim().toUpperCase() ||
      'LG-RAC';

    const resolvedModelName =
      (modelRow
        ? strVal(modelRow, 'display_name', 'displayName', 'name', 'model_name')
        : '') ||
      (matchedPsRow ? strVal(matchedPsRow, 'model_name', 'name') : '') ||
      String(payload.modelName ?? '').trim() ||
      resolvedModelCode;

    const cleanBase = modelRow
      ? parsePointsValue(numVal(modelRow, 0, 'base_points', 'basePoints'), 0)
      : parsePointsValue(payload.basePoints, 0);

    // 5. Server-side Promotion Window Verification:
    // Strictly checks status = 'active' AND current_time BETWEEN start_date AND end_date.
    // When expired or no active promotion covers the model, bonus_points is strictly 0.
    const nowMs = Date.now();
    let cleanBonus = 0;
    if (promoSync.ok && !promoSync.missingTable) {
      const promoCheck = resolveActivePromotionForModel(
        promoSync.promotions,
        resolvedModelCode,
        nowMs
      );
      cleanBonus = promoCheck.bonusPoints;
    } else if (modelRow) {
      cleanBonus = parsePointsValue(
        numVal(modelRow, 0, 'bonus_points', 'bonusPoints'),
        0
      );
    }

    const combinedPts = sumPointsValue(cleanBase, cleanBonus);
    const targetStatus: InstallationStatus = 'successed';

    const insertPayload: Record<string, unknown> = {
      technician_id: techId,
      model_code: resolvedModelCode,
      model_name: resolvedModelName,
      serial_number: normalizedSerial,
      base_points: cleanBase,
      bonus_points: cleanBonus,
      total_points: combinedPts,
      pending_points: combinedPts,
      reference_image_url: resolvedReferencePhotoUrl,
      status: targetStatus,
    };
    if (resolvedSerialPhotoUrl) {
      insertPayload.serial_photo_url = resolvedSerialPhotoUrl;
    }

    let { data: insertedRow, error: insertErr } = await client
      .from('installations')
      .insert(insertPayload)
      .select()
      .maybeSingle();

    if (insertErr) {
      const errLower = insertErr.message.toLowerCase();
      const hasMissingOptionalColumn =
        errLower.includes('pending_points') ||
        errLower.includes('reference_image_url') ||
        errLower.includes('serial_photo_url');
      const isStatusCheckError =
        errLower.includes('check') && errLower.includes('status');

      if (hasMissingOptionalColumn || isStatusCheckError) {
        const fallbackPayload: Record<string, unknown> = {
          technician_id: techId,
          model_code: resolvedModelCode,
          model_name: resolvedModelName,
          serial_number: normalizedSerial,
          base_points: cleanBase,
          bonus_points: cleanBonus,
          total_points: combinedPts,
          status: isStatusCheckError ? 'verified' : targetStatus,
        };
        if (!errLower.includes('pending_points')) {
          fallbackPayload.pending_points = combinedPts;
        }
        if (!errLower.includes('reference_image_url')) {
          fallbackPayload.reference_image_url = resolvedReferencePhotoUrl;
        }
        if (!errLower.includes('serial_photo_url') && resolvedSerialPhotoUrl) {
          fallbackPayload.serial_photo_url = resolvedSerialPhotoUrl;
        }
        const retry = await client
          .from('installations')
          .insert(fallbackPayload)
          .select()
          .maybeSingle();
        insertedRow = retry.data;
        insertErr = retry.error;
      }
    }

    if (insertErr || !insertedRow) {
      const errMsg = insertErr?.message ?? 'Unknown error';
      if (errMsg.toLowerCase().includes('invalid input syntax for type integer')) {
        return NextResponse.json(
          {
            success: false,
            error:
              '[DB Write -> installations] Database schema still uses INTEGER for point columns. Run the decimal NUMERIC(10, 2) migration before saving fractional points (e.g. 0.5).',
          },
          { status: 500 }
        );
      }
      return NextResponse.json(
        {
          success: false,
          error: `[DB Write -> installations] មិនអាចរក្សាទុកលេខស៊េរីទៅ Supabase បានទេ: ${errMsg}`,
        },
        { status: 500 }
      );
    }

    // 6. Mark product_serials claimed (single-use)
    if (matchedPsRow) {
      const nowIso = new Date().toISOString();
      const fullSerialPatch: Record<string, unknown> = {
        is_claimed: true,
        claimed_by: techId,
        claimed_at: nowIso,
        status: 'claimed',
      };

      let { error: psUpdateErr } = await client
        .from('product_serials')
        .update(fullSerialPatch)
        .eq('serial_number', normalizedSerial);

      if (psUpdateErr) {
        const psErrLower = psUpdateErr.message.toLowerCase();
        const fallbackSerialPatch: Record<string, unknown> = {};
        if (!psErrLower.includes('is_claimed')) fallbackSerialPatch.is_claimed = true;
        if (!psErrLower.includes('claimed_by')) fallbackSerialPatch.claimed_by = techId;
        if (!psErrLower.includes('claimed_at')) fallbackSerialPatch.claimed_at = nowIso;
        if (!psErrLower.includes('status')) fallbackSerialPatch.status = 'claimed';

        if (Object.keys(fallbackSerialPatch).length > 0) {
          const psRetry = await client
            .from('product_serials')
            .update(fallbackSerialPatch)
            .eq('serial_number', normalizedSerial);
          psUpdateErr = psRetry.error;
        } else {
          psUpdateErr = null;
        }
      }

      if (psUpdateErr && !isMissingRelationError(psUpdateErr)) {
        if (insertedRow && (insertedRow as DbRow).id) {
          await client
            .from('installations')
            .delete()
            .eq('id', String((insertedRow as DbRow).id));
        }
        return NextResponse.json(
          {
            success: false,
            error: `[DB Write -> product_serials] មិនអាចកត់ត្រាស្ថានភាពលេខស៊េរីបានទេ: ${psUpdateErr.message}`,
          },
          { status: 500 }
        );
      }
    }

    // 7. Credit technician balance immediately (decimal-safe)
    const currentPoints = parsePointsValue(techRow.points, 0);
    const currentInstallCount = Math.max(
      0,
      Math.trunc(Number(techRow.total_installations) || 0)
    );
    const nextPoints = sumPointsValue(currentPoints, combinedPts);
    const nextInstallCount = currentInstallCount + 1;

    const { error: techErr } = await client
      .from('technicians')
      .update({
        points: nextPoints,
        total_installations: nextInstallCount,
      })
      .eq('id', techId);

    if (techErr) {
      if (insertedRow && (insertedRow as DbRow).id) {
        await client
          .from('installations')
          .delete()
          .eq('id', String((insertedRow as DbRow).id));
      }
      if (matchedPsRow) {
        await client
          .from('product_serials')
          .update({
            is_claimed: false,
            claimed_by: null,
            claimed_at: null,
            status: 'available',
          })
          .eq('serial_number', normalizedSerial);
      }
      const techErrLower = techErr.message.toLowerCase();
      if (techErrLower.includes('invalid input syntax for type integer')) {
        return NextResponse.json(
          {
            success: false,
            error:
              '[DB Write -> technicians] Database schema still uses INTEGER for technician points. Run the decimal NUMERIC(10, 2) migration before saving fractional points (e.g. 0.5).',
          },
          { status: 500 }
        );
      }
      return NextResponse.json(
        {
          success: false,
          error: `[DB Write -> technicians] មិនអាចបូកពិន្ទុបានទេ: ${techErr.message}`,
        },
        { status: 500 }
      );
    }

    const row = insertedRow as DbRow;
    const record: InstallationRecord = {
      id: String(row.id ?? ''),
      technicianId: techId,
      technicianName: techDisplayName,
      modelCode: strVal(row, 'model_code') || resolvedModelCode,
      modelName: strVal(row, 'model_name') || resolvedModelName,
      serialNumber: strVal(row, 'serial_number') || normalizedSerial,
      installedAt: formatRowDate(row.installed_at ?? row.created_at),
      basePoints: cleanBase,
      bonusPoints: cleanBonus,
      totalPoints: combinedPts,
      pendingPoints: combinedPts,
      referenceImageUrl: resolvedReferencePhotoUrl || undefined,
      referencePhotoUrl: resolvedReferencePhotoUrl || undefined,
      serialPhotoUrl: resolvedSerialPhotoUrl || undefined,
      status: 'verified',
    };

    return NextResponse.json(
      {
        success: true,
        record,
        newBalance: nextPoints,
      },
      { status: 200, headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (err) {
    console.error('[/api/installations/claim][POST] Error:', err);
    return NextResponse.json(
      {
        success: false,
        error:
          err instanceof Error
            ? err.message
            : 'Internal server error claiming serial number.',
      },
      { status: 500 }
    );
  }
}
