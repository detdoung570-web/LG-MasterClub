import { NextRequest, NextResponse } from 'next/server';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import {
  getSupabaseServerConfig,
  resolveSessionFromRequest,
  verifyCsrfOrigin,
} from '@/lib/serverAuth';
import {
  createTechnicianOnServer,
  deleteTechnicianOnServer,
  listTechniciansForAdmin,
  updateTechnicianOnServer,
} from '@/lib/serverTechnicians';
import type {
  AuthSession,
  TechnicianStatus,
  TechnicianTier,
} from '@/types/club';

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

    const result = await listTechniciansForAdmin(scoped.client);
    if (!result.ok) {
      return NextResponse.json(
        {
          success: false,
          error: result.error ?? 'Failed to fetch technicians.',
        },
        { status: 500 }
      );
    }

    return NextResponse.json(
      {
        success: true,
        technicians: result.technicians ?? [],
      },
      {
        status: 200,
        headers: { 'Cache-Control': 'no-store, no-cache, must-revalidate' },
      }
    );
  } catch (err) {
    console.error('[/api/admin/technicians][GET] Error:', err);
    return NextResponse.json(
      {
        success: false,
        error:
          err instanceof Error
            ? err.message
            : 'Internal server error fetching technicians.',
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
        { success: false, error: 'Technician payload is required.' },
        { status: 400 }
      );
    }

    const payload = body as Record<string, unknown>;
    const tierRaw = payload.tierName;
    const tierName: TechnicianTier =
      tierRaw === 'VIP' || tierRaw === 'Gold' || tierRaw === 'Silver'
        ? tierRaw
        : 'Silver';
    const statusRaw = payload.status;
    const status: TechnicianStatus =
      statusRaw === 'active' ||
      statusRaw === 'approved' ||
      statusRaw === 'suspended' ||
      statusRaw === 'pending' ||
      statusRaw === 'rejected'
        ? statusRaw
        : 'active';

    const result = await createTechnicianOnServer(scoped.client, {
      displayName:
        typeof payload.displayName === 'string' ? payload.displayName : '',
      phone: typeof payload.phone === 'string' ? payload.phone : '',
      department:
        typeof payload.department === 'string' ? payload.department : undefined,
      username:
        typeof payload.username === 'string' ? payload.username : undefined,
      email: typeof payload.email === 'string' ? payload.email : undefined,
      tierName,
      initialPoints:
        typeof payload.initialPoints === 'number' ||
        typeof payload.initialPoints === 'string'
          ? Number(payload.initialPoints)
          : 0,
      status,
      newPassword:
        typeof payload.newPassword === 'string'
          ? payload.newPassword
          : undefined,
    });

    if (!result.ok) {
      return NextResponse.json(
        {
          success: false,
          error: result.error ?? 'Failed to create technician.',
        },
        { status: result.status ?? 400 }
      );
    }

    return NextResponse.json(
      {
        success: true,
        technician: result.technician,
      },
      {
        status: 200,
        headers: { 'Cache-Control': 'no-store, no-cache, must-revalidate' },
      }
    );
  } catch (err) {
    console.error('[/api/admin/technicians][POST] Error:', err);
    return NextResponse.json(
      {
        success: false,
        error:
          err instanceof Error
            ? err.message
            : 'Internal server error creating technician.',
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
        { success: false, error: 'Update payload is required.' },
        { status: 400 }
      );
    }

    const payload = body as Record<string, unknown>;
    const technicianId =
      typeof payload.technicianId === 'string'
        ? payload.technicianId.trim()
        : typeof payload.id === 'string'
          ? payload.id.trim()
          : '';

    if (!technicianId) {
      return NextResponse.json(
        { success: false, error: 'Technician ID is required.' },
        { status: 400 }
      );
    }

    const tierRaw = payload.tierName;
    const tierName: TechnicianTier | undefined =
      tierRaw === 'VIP' || tierRaw === 'Gold' || tierRaw === 'Silver'
        ? tierRaw
        : undefined;

    const statusRaw = payload.status;
    const status: TechnicianStatus | undefined =
      statusRaw === 'active' ||
      statusRaw === 'approved' ||
      statusRaw === 'suspended' ||
      statusRaw === 'pending' ||
      statusRaw === 'rejected'
        ? statusRaw
        : undefined;

    const parsedPoints =
      typeof payload.points === 'number'
        ? payload.points
        : typeof payload.points === 'string' && payload.points.trim() !== ''
          ? Number(payload.points)
          : undefined;

    const result = await updateTechnicianOnServer(scoped.client, {
      technicianId,
      displayName:
        typeof payload.displayName === 'string'
          ? payload.displayName
          : undefined,
      phone: typeof payload.phone === 'string' ? payload.phone : undefined,
      department:
        typeof payload.department === 'string' ? payload.department : undefined,
      username:
        typeof payload.username === 'string' ? payload.username : undefined,
      email: typeof payload.email === 'string' ? payload.email : undefined,
      points: parsedPoints,
      tierName,
      status,
      newPassword:
        typeof payload.newPassword === 'string'
          ? payload.newPassword
          : undefined,
    });

    if (!result.ok) {
      return NextResponse.json(
        {
          success: false,
          error: result.error ?? 'Failed to update technician.',
        },
        { status: result.status ?? 400 }
      );
    }

    return NextResponse.json(
      {
        success: true,
        technician: result.technician,
        passwordUpdatedAt: result.passwordUpdatedAt,
      },
      {
        status: 200,
        headers: { 'Cache-Control': 'no-store, no-cache, must-revalidate' },
      }
    );
  } catch (err) {
    console.error('[/api/admin/technicians][PATCH] Error:', err);
    return NextResponse.json(
      {
        success: false,
        error:
          err instanceof Error
            ? err.message
            : 'Internal server error updating technician.',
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

    let technicianId =
      req.nextUrl.searchParams.get('id')?.trim() ??
      req.nextUrl.searchParams.get('technicianId')?.trim() ??
      '';
    let mode: 'delete' | 'deactivate' =
      req.nextUrl.searchParams.get('mode') === 'deactivate'
        ? 'deactivate'
        : 'delete';

    if (!technicianId) {
      try {
        const body = (await req.json()) as {
          id?: unknown;
          technicianId?: unknown;
          mode?: unknown;
        };
        if (typeof body?.technicianId === 'string') {
          technicianId = body.technicianId.trim();
        } else if (typeof body?.id === 'string') {
          technicianId = body.id.trim();
        }
        if (body?.mode === 'deactivate') {
          mode = 'deactivate';
        }
      } catch {
        // Optional body
      }
    }

    if (!technicianId) {
      return NextResponse.json(
        { success: false, error: 'Technician ID is required.' },
        { status: 400 }
      );
    }

    const result = await deleteTechnicianOnServer(
      scoped.client,
      technicianId,
      mode
    );

    if (!result.ok) {
      return NextResponse.json(
        {
          success: false,
          error: result.error ?? 'Failed to delete technician.',
        },
        { status: result.status ?? 400 }
      );
    }

    return NextResponse.json(
      {
        success: true,
        action: result.action,
        technician: result.technician,
      },
      {
        status: 200,
        headers: { 'Cache-Control': 'no-store, no-cache, must-revalidate' },
      }
    );
  } catch (err) {
    console.error('[/api/admin/technicians][DELETE] Error:', err);
    return NextResponse.json(
      {
        success: false,
        error:
          err instanceof Error
            ? err.message
            : 'Internal server error deleting technician.',
      },
      { status: 500 }
    );
  }
}
