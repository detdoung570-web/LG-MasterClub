import { NextRequest, NextResponse } from 'next/server';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import {
  getSupabaseServerConfig,
  resolveSessionFromRequest,
  verifyCsrfOrigin,
} from '@/lib/serverAuth';
import {
  deletePromotionOnServer,
  endPromotionEarlyOnServer,
  PROMOTIONS_MIGRATION_MISSING_ERROR,
  savePromotionOnServer,
  syncPromotionsAndBonusPointsOnServer,
} from '@/lib/serverPromotions';
import type { AuthSession, RacModel } from '@/types/club';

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

function mapRacModelRow(row: DbRow): RacModel {
  const basePoints = numVal(row, 0, 'base_points', 'basePoints');
  const bonusPoints = numVal(row, 0, 'bonus_points', 'bonusPoints');
  const code = strVal(row, 'code', 'model_code').toUpperCase();
  const displayName = strVal(row, 'display_name', 'displayName') || undefined;
  return {
    id: String(row.id ?? ''),
    code,
    name: strVal(row, 'name', 'model_name') || code,
    displayName,
    series: strVal(row, 'series') || 'VM Series',
    capacity: strVal(row, 'capacity') || '1.0 HP',
    basePoints,
    bonusPoints,
    serialPrefix:
      strVal(row, 'serial_prefix', 'serialPrefix') ||
      `LG-${code.slice(0, 6)}`,
    isDoublePromo:
      typeof row.is_double_promo === 'boolean'
        ? row.is_double_promo
        : bonusPoints > 0,
  };
}

async function fetchRefreshedRacModels(client: SupabaseClient): Promise<RacModel[]> {
  const { data } = await client.from('rac_models').select('*');
  return ((data ?? []) as DbRow[]).map(mapRacModelRow);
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

export async function GET(req: NextRequest) {
  try {
    const auth = await requireAdmin(req);
    if (auth.errorResponse) return auth.errorResponse;

    const scoped = createAdminScopedSupabaseClient(auth.supabaseAccessToken);
    if (!scoped) {
      return NextResponse.json(
        { success: false, error: 'Supabase is not configured on the server.' },
        { status: 500 }
      );
    }

    const synced = await syncPromotionsAndBonusPointsOnServer(scoped.client);
    if (!synced.ok) {
      return NextResponse.json(
        { success: false, error: synced.error ?? 'Failed to fetch promotions.' },
        { status: 500 }
      );
    }

    const racModels = await fetchRefreshedRacModels(scoped.client);

    return NextResponse.json(
      {
        success: true,
        missingTable: Boolean(synced.missingTable),
        warning: synced.missingTable ? PROMOTIONS_MIGRATION_MISSING_ERROR : undefined,
        promotions: synced.promotions,
        expiredCount: synced.expiredCount,
        activatedCount: synced.activatedCount,
        racModels,
      },
      { status: 200, headers: { 'Cache-Control': 'no-store, no-cache, must-revalidate' } }
    );
  } catch (err) {
    console.error('[/api/admin/promotions][GET] Error:', err);
    return NextResponse.json(
      {
        success: false,
        error:
          err instanceof Error
            ? err.message
            : 'Internal server error fetching promotions.',
      },
      { status: 500 }
    );
  }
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
          { success: false, error: 'Authentication required.' },
          { status: 401 }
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
        { success: false, error: 'Promotion payload is required.' },
        { status: 400 }
      );
    }

    const payload = body as Record<string, unknown>;
    const hasIdField =
      Object.prototype.hasOwnProperty.call(payload, 'id') &&
      payload.id !== null &&
      payload.id !== undefined;
    const rawId = typeof payload.id === 'string' ? payload.id.trim() : '';
    const isUpdate = hasIdField || payload.isUpdate === true;

    if (isUpdate && !rawId) {
      return NextResponse.json(
        {
          success: false,
          error:
            'Supabase update promotion error: Promotion ID is required before updating.',
        },
        { status: 400 }
      );
    }

    const modelCodes = Array.isArray(payload.modelCodes)
      ? payload.modelCodes.map((c) => String(c ?? '').trim().toUpperCase()).filter(Boolean)
      : [];

    const result = await savePromotionOnServer(scoped.client, {
      id: rawId || null,
      isUpdate,
      badgeKm: typeof payload.badgeKm === 'string' ? payload.badgeKm : '',
      titleKm: typeof payload.titleKm === 'string' ? payload.titleKm : '',
      subtitleKm: typeof payload.subtitleKm === 'string' ? payload.subtitleKm : '',
      multiplierBadgeKm:
        typeof payload.multiplierBadgeKm === 'string' ? payload.multiplierBadgeKm : '',
      bonusPoints:
        typeof payload.bonusPoints === 'number' || typeof payload.bonusPoints === 'string'
          ? Number(payload.bonusPoints)
          : undefined,
      modelCodes,
      startDate: typeof payload.startDate === 'string' ? payload.startDate : '',
      endDate: typeof payload.endDate === 'string' ? payload.endDate : '',
      timezone:
        typeof payload.timezone === 'string' && payload.timezone.trim()
          ? payload.timezone.trim()
          : 'Asia/Phnom_Penh',
      createdBy: auth.session.email || auth.session.displayName || 'Admin',
    });

    if (!result.ok) {
      const missingElevatedClient = !scoped.hasServiceRole && !auth.supabaseAccessToken;
      const errMsg =
        missingElevatedClient && result.error?.includes('RLS')
          ? `${result.error} (Configure SUPABASE_SERVICE_ROLE_KEY on the server or sign in with a Supabase Admin account whose app_metadata.role = "admin".)`
          : result.error ?? 'Failed to save promotion.';
      return NextResponse.json(
        { success: false, error: errMsg },
        { status: result.status ?? 400 }
      );
    }

    const racModels = await fetchRefreshedRacModels(scoped.client);

    return NextResponse.json(
      {
        success: true,
        promotion: result.promotion,
        promotions: result.promotions ?? [],
        racModels,
      },
      { status: 200, headers: { 'Cache-Control': 'no-store, no-cache, must-revalidate' } }
    );
  } catch (err) {
    console.error('[/api/admin/promotions][POST] Error:', err);
    return NextResponse.json(
      {
        success: false,
        error:
          err instanceof Error
            ? err.message
            : 'Internal server error saving promotion.',
      },
      { status: 500 }
    );
  }
}

export const PUT = POST;

export async function PATCH(req: NextRequest) {
  try {
    if (!verifyCsrfOrigin(req)) {
      return NextResponse.json(
        { success: false, error: 'Invalid request origin.' },
        { status: 403 }
      );
    }

    const auth = await requireAdmin(req);
    if (auth.errorResponse) return auth.errorResponse;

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
        { success: false, error: 'Request payload is required.' },
        { status: 400 }
      );
    }

    const payload = body as Record<string, unknown>;
    const id = typeof payload.id === 'string' ? payload.id.trim() : '';
    const action = typeof payload.action === 'string' ? payload.action.trim() : '';

    if (!id) {
      return NextResponse.json(
        { success: false, error: 'Promotion ID is required.' },
        { status: 400 }
      );
    }

    if (action !== 'end_early') {
      return NextResponse.json(
        { success: false, error: 'Unsupported promotion action.' },
        { status: 400 }
      );
    }

    const result = await endPromotionEarlyOnServer(scoped.client, id);
    if (!result.ok) {
      const missingElevatedClient = !scoped.hasServiceRole && !auth.supabaseAccessToken;
      const errMsg =
        missingElevatedClient && result.error?.includes('RLS')
          ? `${result.error} (Configure SUPABASE_SERVICE_ROLE_KEY on the server or sign in with a Supabase Admin account whose app_metadata.role = "admin".)`
          : result.error ?? 'Unable to end promotion.';
      return NextResponse.json(
        { success: false, error: errMsg },
        { status: result.status ?? 400 }
      );
    }

    const racModels = await fetchRefreshedRacModels(scoped.client);

    return NextResponse.json(
      {
        success: true,
        promotions: result.promotions ?? [],
        racModels,
      },
      { status: 200, headers: { 'Cache-Control': 'no-store, no-cache, must-revalidate' } }
    );
  } catch (err) {
    console.error('[/api/admin/promotions][PATCH] Error:', err);
    return NextResponse.json(
      {
        success: false,
        error:
          err instanceof Error
            ? err.message
            : 'Internal server error updating promotion.',
      },
      { status: 500 }
    );
  }
}

export async function DELETE(req: NextRequest) {
  try {
    if (!verifyCsrfOrigin(req)) {
      return NextResponse.json(
        { success: false, error: 'Invalid request origin.' },
        { status: 403 }
      );
    }

    const auth = await requireAdmin(req);
    if (auth.errorResponse) return auth.errorResponse;

    const scoped = createAdminScopedSupabaseClient(auth.supabaseAccessToken);
    if (!scoped) {
      return NextResponse.json(
        { success: false, error: 'Supabase is not configured on the server.' },
        { status: 500 }
      );
    }

    let id = req.nextUrl.searchParams.get('id')?.trim() ?? '';
    if (!id) {
      try {
        const body = (await req.json()) as { id?: unknown };
        if (typeof body?.id === 'string') {
          id = body.id.trim();
        }
      } catch {
        // Query param might not have JSON body
      }
    }

    if (!id) {
      return NextResponse.json(
        {
          success: false,
          error: 'Supabase delete promotion error: Promotion ID is required.',
        },
        { status: 400 }
      );
    }

    const result = await deletePromotionOnServer(scoped.client, id);
    if (!result.ok) {
      const missingElevatedClient = !scoped.hasServiceRole && !auth.supabaseAccessToken;
      const errMsg =
        missingElevatedClient && result.error?.includes('RLS')
          ? `${result.error} (Configure SUPABASE_SERVICE_ROLE_KEY on the server or sign in with a Supabase Admin account whose app_metadata.role = "admin".)`
          : result.error ?? 'Unable to delete promotion.';
      return NextResponse.json(
        { success: false, error: errMsg },
        { status: result.status ?? 400 }
      );
    }

    const racModels = await fetchRefreshedRacModels(scoped.client);

    return NextResponse.json(
      {
        success: true,
        promotions: result.promotions ?? [],
        racModels,
      },
      { status: 200, headers: { 'Cache-Control': 'no-store, no-cache, must-revalidate' } }
    );
  } catch (err) {
    console.error('[/api/admin/promotions][DELETE] Error:', err);
    return NextResponse.json(
      {
        success: false,
        error:
          err instanceof Error
            ? err.message
            : 'Internal server error deleting promotion.',
      },
      { status: 500 }
    );
  }
}
