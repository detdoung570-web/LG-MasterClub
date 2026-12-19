import { NextRequest, NextResponse } from 'next/server';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { parsePointsValue, sumPointsValue } from '@/lib/pointsUtils';
import {
  getSupabaseServerConfig,
  resolveSessionFromRequest,
  verifyCsrfOrigin,
} from '@/lib/serverAuth';
import type { AuthSession } from '@/types/club';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

type DbRow = Record<string, unknown>;

export interface ReviewInstallationResult {
  installationId: string;
  previousStatus: string;
  newStatus: 'approved' | 'rejected';
  pointsAwarded: number;
  pointsDelta: number;
  newTechnicianBalance: number;
  serialNumber: string;
  rejectReason?: string | null;
  reviewedAt: string;
  reviewedBy?: string | null;
  mode: 'rpc' | 'fallback';
}

function isUuidString(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
    value.trim()
  );
}

function isApprovedRawStatus(status: string): boolean {
  const s = status.trim().toLowerCase();
  return (
    s === 'approved' ||
    s === 'successed' ||
    s === 'succeeded' ||
    s === 'verified'
  );
}

function isMissingRpcError(error: { code?: string; message?: string }): boolean {
  const msg = (error.message ?? '').toLowerCase();
  return (
    error.code === 'PGRST202' ||
    error.code === '42883' ||
    msg.includes('could not find the function') ||
    (msg.includes('function') && msg.includes('does not exist'))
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

function strVal(row: DbRow, ...keys: string[]): string {
  for (const key of keys) {
    const val = row[key];
    if (typeof val === 'string' && val.trim().length > 0) {
      return val.trim();
    }
  }
  return '';
}

function createAdminScopedSupabaseClient(
  supabaseAccessToken?: string | null
): { client: SupabaseClient; hasServiceRole: boolean } | null {
  const { url, key, isConfigured, hasServiceRole } = getSupabaseServerConfig();
  if (!isConfigured) return null;

  const cleanToken =
    !hasServiceRole && supabaseAccessToken && supabaseAccessToken.trim()
      ? supabaseAccessToken.trim()
      : undefined;

  const client = createClient(url, key, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
    ...(cleanToken
      ? {
          global: {
            headers: {
              Authorization: `Bearer ${cleanToken}`,
            },
          },
        }
      : {}),
  });

  return { client, hasServiceRole };
}

async function requireAdmin(
  req: NextRequest
): Promise<{
  session?: AuthSession;
  supabaseAccessToken?: string | null;
  errorResponse?: NextResponse;
}> {
  const { session, supabaseAccessToken } = await resolveSessionFromRequest(req);
  if (!session) {
    return {
      errorResponse: NextResponse.json(
        { success: false, error: 'Authentication required.' },
        { status: 401 }
      ),
    };
  }
  if (session.role !== 'admin') {
    return {
      errorResponse: NextResponse.json(
        { success: false, error: 'Admin privileges required.' },
        { status: 403 }
      ),
    };
  }
  return { session, supabaseAccessToken };
}

async function syncProductSerialAvailability(
  client: SupabaseClient,
  serialNumber: string,
  action: 'release' | 'claim',
  technicianId: string,
  nowIso: string
): Promise<void> {
  const normalizedSerial = serialNumber.trim().toUpperCase();
  if (!normalizedSerial) return;

  const patch: Record<string, unknown> =
    action === 'release'
      ? {
          status: 'available',
          is_claimed: false,
          claimed_by: null,
          claimed_at: null,
        }
      : {
          status: 'claimed',
          is_claimed: true,
          claimed_by: technicianId,
          claimed_at: nowIso,
        };

  const { error } = await client
    .from('product_serials')
    .update(patch)
    .eq('serial_number', normalizedSerial);

  if (error && isMissingColumnError(error)) {
    const msg = error.message.toLowerCase();
    const safePatch: Record<string, unknown> = {};
    if (!msg.includes('status')) safePatch.status = patch.status;
    if (!msg.includes('is_claimed')) safePatch.is_claimed = patch.is_claimed;
    if (!msg.includes('claimed_by')) safePatch.claimed_by = patch.claimed_by;
    if (!msg.includes('claimed_at')) safePatch.claimed_at = patch.claimed_at;
    if (Object.keys(safePatch).length > 0) {
      await client
        .from('product_serials')
        .update(safePatch)
        .eq('serial_number', normalizedSerial);
    }
  }
}

async function executeFallbackReview(
  client: SupabaseClient,
  params: {
    installationId: string;
    decision: 'approved' | 'rejected';
    reason: string | null;
    adminId: string;
  }
): Promise<{
  ok: boolean;
  status?: number;
  error?: string;
  result?: ReviewInstallationResult;
}> {
  const { data: instData, error: instLookupErr } = await client
    .from('installations')
    .select('*')
    .eq('id', params.installationId)
    .maybeSingle();

  if (instLookupErr) {
    return {
      ok: false,
      status: 500,
      error: `Failed to load installation: ${instLookupErr.message}`,
    };
  }
  if (!instData) {
    return {
      ok: false,
      status: 404,
      error: 'រកមិនឃើញកំណត់ត្រាដំឡើងនេះទេ (Installation not found).',
    };
  }

  const inst = instData as DbRow;
  const rawPrevStatus = String(inst.status ?? 'pending');
  const prevStatus = rawPrevStatus.trim().toLowerCase();
  const prevIsApproved = isApprovedRawStatus(prevStatus);
  const technicianId = strVal(inst, 'technician_id');
  const serialNumber = strVal(inst, 'serial_number');
  const normalizedSerial = serialNumber.toUpperCase();
  const nowIso = new Date().toISOString();

  const basePts = parsePointsValue(numVal(inst, 0, 'base_points'), 0);
  const bonusPts = parsePointsValue(numVal(inst, 0, 'bonus_points'), 0);
  const combinedPts = sumPointsValue(basePts, bonusPts);
  const awardedPts = parsePointsValue(
    numVal(
      inst,
      combinedPts,
      'points_awarded',
      'total_points',
      'pending_points'
    ) || combinedPts,
    combinedPts
  );
  const effectiveAwardedPts = awardedPts > 0 ? awardedPts : combinedPts;

  const { data: techData, error: techLookupErr } = await client
    .from('technicians')
    .select('id, points, total_installations')
    .eq('id', technicianId)
    .maybeSingle();

  if (techLookupErr) {
    return {
      ok: false,
      status: 500,
      error: `Failed to load technician: ${techLookupErr.message}`,
    };
  }

  const techRow = (techData ?? null) as DbRow | null;
  const balanceBefore = techRow
    ? parsePointsValue(numVal(techRow, 0, 'points'), 0)
    : 0;
  const countBefore = techRow
    ? Math.max(0, Math.trunc(numVal(techRow, 0, 'total_installations')))
    : 0;

  // Idempotent guard if already in target logical state
  if (
    (params.decision === 'approved' && prevIsApproved) ||
    (params.decision === 'rejected' && prevStatus === 'rejected')
  ) {
    return {
      ok: true,
      result: {
        installationId: params.installationId,
        previousStatus: prevStatus,
        newStatus: params.decision,
        pointsAwarded: effectiveAwardedPts,
        pointsDelta: 0,
        newTechnicianBalance: balanceBefore,
        serialNumber,
        rejectReason:
          params.decision === 'rejected'
            ? strVal(inst, 'reject_reason', 'rejection_reason') || null
            : null,
        reviewedAt: strVal(inst, 'reviewed_at') || nowIso,
        reviewedBy: strVal(inst, 'reviewed_by') || params.adminId,
        mode: 'fallback',
      },
    };
  }

  // Serial conflict check when approving / re-approving
  if (params.decision === 'approved' && normalizedSerial) {
    const { data: otherInstRows, error: conflictErr } = await client
      .from('installations')
      .select('id, status')
      .neq('id', params.installationId)
      .eq('serial_number', normalizedSerial);

    if (conflictErr) {
      return {
        ok: false,
        status: 500,
        error: `Failed to check serial conflict: ${conflictErr.message}`,
      };
    }

    const activeConflict = (otherInstRows ?? []).find(
      (r) => String((r as DbRow).status ?? '').toLowerCase().trim() !== 'rejected'
    );
    if (activeConflict) {
      return {
        ok: false,
        status: 409,
        error: `លេខស៊េរី ${serialNumber} ត្រូវបានអនុម័តដោយកំណត់ត្រាផ្សេងរួចហើយ (Serial conflict).`,
      };
    }

    const { data: psRow } = await client
      .from('product_serials')
      .select('status, is_claimed, claimed_by')
      .eq('serial_number', normalizedSerial)
      .maybeSingle();

    if (psRow) {
      const ps = psRow as DbRow;
      const psStatus = strVal(ps, 'status').toLowerCase();
      const psClaimedBy = strVal(ps, 'claimed_by');
      if (
        (ps.is_claimed === true || psStatus === 'claimed') &&
        psClaimedBy &&
        psClaimedBy !== technicianId
      ) {
        return {
          ok: false,
          status: 409,
          error: `លេខស៊េរី ${serialNumber} ត្រូវបានប្រើប្រាស់ដោយជាងផ្សេងរួចហើយ (Serial claimed by another technician).`,
        };
      }
    }
  }

  // Conditional compare-and-swap update on installations to block concurrent double point deductions
  const targetDbStatus = params.decision === 'approved' ? 'approved' : 'rejected';
  const fullPatch: Record<string, unknown> = {
    status: targetDbStatus,
    total_points: params.decision === 'approved' ? effectiveAwardedPts : 0,
    points_awarded: effectiveAwardedPts,
    reject_reason: params.decision === 'rejected' ? params.reason : null,
    rejection_reason: params.decision === 'rejected' ? params.reason : null,
    reviewed_at: nowIso,
    reviewed_by: params.adminId,
  };

  let { data: updatedRow, error: updErr } = await client
    .from('installations')
    .update(fullPatch)
    .eq('id', params.installationId)
    .eq('status', rawPrevStatus)
    .select('id, status')
    .maybeSingle();

  // Retry cleanly if live DB does not yet have new columns or 'approved' check value
  if (updErr) {
    const msg = updErr.message.toLowerCase();
    const compatStatus =
      params.decision === 'approved' && msg.includes('check')
        ? 'successed'
        : targetDbStatus;

    const compatPatch: Record<string, unknown> = {
      status: compatStatus,
      total_points: params.decision === 'approved' ? effectiveAwardedPts : 0,
      reviewed_at: nowIso,
      rejection_reason: params.decision === 'rejected' ? params.reason : null,
    };

    const retry = await client
      .from('installations')
      .update(compatPatch)
      .eq('id', params.installationId)
      .eq('status', rawPrevStatus)
      .select('id, status')
      .maybeSingle();

    updatedRow = retry.data;
    updErr = retry.error;
  }

  if (updErr) {
    return {
      ok: false,
      status: 400,
      error: `មិនអាចធ្វើបច្ចុប្បន្នភាពស្ថានភាពបានទេ: ${updErr.message}`,
    };
  }

  if (!updatedRow) {
    return {
      ok: false,
      status: 409,
      error:
        'កំណត់ត្រានេះត្រូវបានកែប្រែដោយសំណើផ្សេងរួចហើយ — សូមធ្វើបច្ចុប្បន្នភាពទិន្នន័យ (Concurrent update conflict).',
    };
  }

  // Update technician points & total_installations
  let pointsDelta = 0;
  let countDelta = 0;
  if (params.decision === 'rejected' && prevIsApproved) {
    pointsDelta = -effectiveAwardedPts;
    countDelta = -1;
  } else if (params.decision === 'approved' && !prevIsApproved) {
    pointsDelta = effectiveAwardedPts;
    countDelta = 1;
  }

  let balanceAfter = balanceBefore;
  if (techRow && (pointsDelta !== 0 || countDelta !== 0)) {
    balanceAfter = Math.max(0, sumPointsValue(balanceBefore, pointsDelta));
    const countAfter = Math.max(0, countBefore + countDelta);

    const { error: techUpdErr } = await client
      .from('technicians')
      .update({
        points: balanceAfter,
        total_installations: countAfter,
      })
      .eq('id', technicianId);

    if (techUpdErr) {
      // Best-effort rollback of installation status if technician update fails
      await client
        .from('installations')
        .update({
          status: rawPrevStatus,
          total_points: prevIsApproved ? effectiveAwardedPts : 0,
        })
        .eq('id', params.installationId);

      return {
        ok: false,
        status: 500,
        error: `Failed to adjust technician balance: ${techUpdErr.message}`,
      };
    }
  }

  // Sync serial number lock / release in product_serials
  await syncProductSerialAvailability(
    client,
    serialNumber,
    params.decision === 'rejected' ? 'release' : 'claim',
    technicianId,
    nowIso
  );

  return {
    ok: true,
    result: {
      installationId: params.installationId,
      previousStatus: prevStatus,
      newStatus: params.decision,
      pointsAwarded: effectiveAwardedPts,
      pointsDelta,
      newTechnicianBalance: balanceAfter,
      serialNumber,
      rejectReason: params.decision === 'rejected' ? params.reason : null,
      reviewedAt: nowIso,
      reviewedBy: params.adminId,
      mode: 'fallback',
    },
  };
}

export async function POST(req: NextRequest) {
  try {
    if (!verifyCsrfOrigin(req)) {
      return NextResponse.json(
        { success: false, error: 'Invalid request origin.' },
        { status: 403 }
      );
    }

    const auth = await requireAdmin(req);
    if (auth.errorResponse || !auth.session) {
      return (
        auth.errorResponse ??
        NextResponse.json(
          { success: false, error: 'Admin privileges required.' },
          { status: 403 }
        )
      );
    }

    const scoped = createAdminScopedSupabaseClient(auth.supabaseAccessToken);
    if (!scoped) {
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
        { success: false, error: 'Review payload is required.' },
        { status: 400 }
      );
    }

    const payload = body as Record<string, unknown>;
    const installationId =
      typeof payload.installationId === 'string'
        ? payload.installationId.trim()
        : '';

    if (!installationId || !isUuidString(installationId)) {
      return NextResponse.json(
        { success: false, error: 'Valid installationId (UUID) is required.' },
        { status: 400 }
      );
    }

    const rawDecision = String(payload.decision ?? '')
      .trim()
      .toLowerCase();
    let decision: 'approved' | 'rejected' | null = null;
    if (isApprovedRawStatus(rawDecision)) {
      decision = 'approved';
    } else if (rawDecision === 'rejected') {
      decision = 'rejected';
    }

    if (!decision) {
      return NextResponse.json(
        {
          success: false,
          error: 'decision must be "approved" or "rejected".',
        },
        { status: 400 }
      );
    }

    const cleanReason =
      typeof payload.reason === 'string' && payload.reason.trim().length > 0
        ? payload.reason.trim().slice(0, 500)
        : null;

    // Derive admin identity strictly from verified session (never trust client-supplied adminId)
    const adminId =
      auth.session.email?.trim() ||
      auth.session.displayName?.trim() ||
      auth.session.technicianId?.trim() ||
      'admin';

    // 1. Try atomic transactional RPC review_installation (row-level FOR UPDATE locking)
    const rpcRes = await scoped.client.rpc('review_installation', {
      p_installation_id: installationId,
      p_decision: decision,
      p_reason: cleanReason,
      p_admin_id: adminId,
    });

    if (!rpcRes.error) {
      const rpcRow = (
        Array.isArray(rpcRes.data) ? rpcRes.data[0] : rpcRes.data
      ) as DbRow | null;

      if (rpcRow) {
        const result: ReviewInstallationResult = {
          installationId: strVal(rpcRow, 'installation_id') || installationId,
          previousStatus: strVal(rpcRow, 'previous_status'),
          newStatus:
            strVal(rpcRow, 'new_status').toLowerCase() === 'rejected'
              ? 'rejected'
              : 'approved',
          pointsAwarded: parsePointsValue(numVal(rpcRow, 0, 'points_awarded'), 0),
          pointsDelta: parsePointsValue(numVal(rpcRow, 0, 'points_delta'), 0),
          newTechnicianBalance: parsePointsValue(
            numVal(rpcRow, 0, 'new_technician_balance'),
            0
          ),
          serialNumber: strVal(rpcRow, 'serial_number'),
          rejectReason: strVal(rpcRow, 'reject_reason') || null,
          reviewedAt: strVal(rpcRow, 'reviewed_at') || new Date().toISOString(),
          reviewedBy: strVal(rpcRow, 'reviewed_by') || adminId,
          mode: 'rpc',
        };

        return NextResponse.json(
          { success: true, result },
          {
            status: 200,
            headers: { 'Cache-Control': 'no-store, no-cache, must-revalidate' },
          }
        );
      }
    } else if (!isMissingRpcError(rpcRes.error)) {
      const msg = rpcRes.error.message ?? '';
      if (msg.includes('SERIAL_CONFLICT')) {
        return NextResponse.json(
          {
            success: false,
            error: msg.replace(/^.*SERIAL_CONFLICT:\s*/i, '').trim(),
          },
          { status: 409 }
        );
      }
      if (msg.includes('NOT_FOUND')) {
        return NextResponse.json(
          {
            success: false,
            error: 'រកមិនឃើញកំណត់ត្រាដំឡើងនេះទេ (Installation not found).',
          },
          { status: 404 }
        );
      }
      return NextResponse.json(
        {
          success: false,
          error: `Review RPC error: ${msg}`,
        },
        { status: 400 }
      );
    }

    // 2. Graceful server-side fallback when migration SQL has not yet been executed
    const fallback = await executeFallbackReview(scoped.client, {
      installationId,
      decision,
      reason: cleanReason,
      adminId,
    });

    if (!fallback.ok || !fallback.result) {
      return NextResponse.json(
        { success: false, error: fallback.error ?? 'Failed to review installation.' },
        { status: fallback.status ?? 400 }
      );
    }

    return NextResponse.json(
      { success: true, result: fallback.result },
      {
        status: 200,
        headers: { 'Cache-Control': 'no-store, no-cache, must-revalidate' },
      }
    );
  } catch (err) {
    console.error('[/api/admin/installations/review][POST] Error:', err);
    return NextResponse.json(
      {
        success: false,
        error:
          err instanceof Error
            ? err.message
            : 'Internal server error reviewing installation.',
      },
      { status: 500 }
    );
  }
}
