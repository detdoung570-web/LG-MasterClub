import { NextRequest, NextResponse } from 'next/server';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import {
  getSupabaseServerConfig,
  resolveSessionFromRequest,
  verifyCsrfOrigin,
} from '@/lib/serverAuth';
import {
  createPointsTableModelOnServer,
  deletePointsTableModelOnServer,
  listPointsTableModelsOnServer,
  reorderPointsTableModelsOnServer,
  updatePointsTableModelOnServer,
} from '@/lib/serverPointsTable';
import type { AuthSession } from '@/types/club';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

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

    const res = await listPointsTableModelsOnServer(scoped.client, {
      includeInactive: true,
    });
    if (!res.ok) {
      return NextResponse.json(
        { success: false, error: res.error ?? 'Failed to fetch points table.' },
        { status: 500 }
      );
    }

    return NextResponse.json(
      {
        success: true,
        rows: res.rows,
        source: res.source,
        migrationMissing: res.migrationMissing,
      },
      {
        status: 200,
        headers: { 'Cache-Control': 'no-store, no-cache, must-revalidate' },
      }
    );
  } catch (err) {
    console.error('[/api/admin/points-table][GET] Error:', err);
    return NextResponse.json(
      {
        success: false,
        error:
          err instanceof Error
            ? err.message
            : 'Internal server error fetching points table.',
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
    const rawId = typeof payload.id === 'string' ? payload.id.trim() : '';

    // Support both create and update via POST or PATCH
    if (rawId) {
      const updated = await updatePointsTableModelOnServer(scoped.client, {
        id: rawId,
        sortOrder:
          payload.sortOrder !== undefined ? Number(payload.sortOrder) : undefined,
        modelCode:
          typeof payload.modelCode === 'string' ? payload.modelCode : undefined,
        hpLabel:
          typeof payload.hpLabel === 'string' ? payload.hpLabel : undefined,
        points:
          payload.points !== undefined ? Number(payload.points) : undefined,
        isActive:
          typeof payload.isActive === 'boolean' ? payload.isActive : undefined,
      });

      if (!updated.ok) {
        return NextResponse.json(
          { success: false, error: updated.error ?? 'Failed to update model.' },
          { status: updated.status ?? 400 }
        );
      }

      return NextResponse.json(
        {
          success: true,
          row: updated.row,
          rows: updated.rows ?? [],
          source: updated.source,
        },
        {
          status: 200,
          headers: { 'Cache-Control': 'no-store, no-cache, must-revalidate' },
        }
      );
    }

    const created = await createPointsTableModelOnServer(scoped.client, {
      sortOrder:
        payload.sortOrder !== undefined ? Number(payload.sortOrder) : undefined,
      modelCode:
        typeof payload.modelCode === 'string' ? payload.modelCode : '',
      hpLabel:
        typeof payload.hpLabel === 'string' ? payload.hpLabel : '1HP',
      points:
        payload.points !== undefined ? Number(payload.points) : NaN,
      isActive:
        typeof payload.isActive === 'boolean' ? payload.isActive : true,
    });

    if (!created.ok) {
      return NextResponse.json(
        { success: false, error: created.error ?? 'Failed to create model.' },
        { status: created.status ?? 400 }
      );
    }

    return NextResponse.json(
      {
        success: true,
        row: created.row,
        rows: created.rows ?? [],
        source: created.source,
      },
      {
        status: 200,
        headers: { 'Cache-Control': 'no-store, no-cache, must-revalidate' },
      }
    );
  } catch (err) {
    console.error('[/api/admin/points-table][POST] Error:', err);
    return NextResponse.json(
      {
        success: false,
        error:
          err instanceof Error
            ? err.message
            : 'Internal server error saving points table model.',
      },
      { status: 500 }
    );
  }
}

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
    const action = typeof payload.action === 'string' ? payload.action.trim() : '';

    if (action === 'reorder') {
      const orderedIds = Array.isArray(payload.orderedIds)
        ? payload.orderedIds.map((v) => String(v ?? '').trim()).filter(Boolean)
        : [];
      const reordered = await reorderPointsTableModelsOnServer(
        scoped.client,
        orderedIds
      );
      if (!reordered.ok) {
        return NextResponse.json(
          { success: false, error: reordered.error ?? 'Failed to reorder rows.' },
          { status: reordered.status ?? 400 }
        );
      }
      return NextResponse.json(
        {
          success: true,
          rows: reordered.rows ?? [],
          source: reordered.source,
        },
        {
          status: 200,
          headers: { 'Cache-Control': 'no-store, no-cache, must-revalidate' },
        }
      );
    }

    const id = typeof payload.id === 'string' ? payload.id.trim() : '';
    if (!id) {
      return NextResponse.json(
        { success: false, error: 'Model ID is required.' },
        { status: 400 }
      );
    }

    const updated = await updatePointsTableModelOnServer(scoped.client, {
      id,
      sortOrder:
        payload.sortOrder !== undefined ? Number(payload.sortOrder) : undefined,
      modelCode:
        typeof payload.modelCode === 'string' ? payload.modelCode : undefined,
      hpLabel:
        typeof payload.hpLabel === 'string' ? payload.hpLabel : undefined,
      points:
        payload.points !== undefined ? Number(payload.points) : undefined,
      isActive:
        typeof payload.isActive === 'boolean' ? payload.isActive : undefined,
    });

    if (!updated.ok) {
      return NextResponse.json(
        { success: false, error: updated.error ?? 'Failed to update model.' },
        { status: updated.status ?? 400 }
      );
    }

    return NextResponse.json(
      {
        success: true,
        row: updated.row,
        rows: updated.rows ?? [],
        source: updated.source,
      },
      {
        status: 200,
        headers: { 'Cache-Control': 'no-store, no-cache, must-revalidate' },
      }
    );
  } catch (err) {
    console.error('[/api/admin/points-table][PATCH] Error:', err);
    return NextResponse.json(
      {
        success: false,
        error:
          err instanceof Error
            ? err.message
            : 'Internal server error updating points table model.',
      },
      { status: 500 }
    );
  }
}

export const PUT = PATCH;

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
        // Optional JSON body
      }
    }

    if (!id) {
      return NextResponse.json(
        { success: false, error: 'Model ID is required.' },
        { status: 400 }
      );
    }

    const deleted = await deletePointsTableModelOnServer(scoped.client, id);
    if (!deleted.ok) {
      return NextResponse.json(
        { success: false, error: deleted.error ?? 'Failed to delete model.' },
        { status: deleted.status ?? 400 }
      );
    }

    return NextResponse.json(
      {
        success: true,
        rows: deleted.rows ?? [],
        source: deleted.source,
      },
      {
        status: 200,
        headers: { 'Cache-Control': 'no-store, no-cache, must-revalidate' },
      }
    );
  } catch (err) {
    console.error('[/api/admin/points-table][DELETE] Error:', err);
    return NextResponse.json(
      {
        success: false,
        error:
          err instanceof Error
            ? err.message
            : 'Internal server error deleting points table model.',
      },
      { status: 500 }
    );
  }
}
