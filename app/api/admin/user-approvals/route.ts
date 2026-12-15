import { NextRequest, NextResponse } from 'next/server';
import { resolveSessionFromRequest, verifyCsrfOrigin } from '@/lib/serverAuth';
import {
  listUserRegistrationsForAdmin,
  reviewUserRegistrationOnServer,
} from '@/lib/serverRegistrations';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export async function GET(req: NextRequest) {
  try {
    const { session, supabaseAccessToken } = await resolveSessionFromRequest(req);
    if (!session) {
      return NextResponse.json(
        { success: false, error: 'Authentication required.' },
        { status: 401 }
      );
    }
    if (session.role !== 'admin') {
      return NextResponse.json(
        { success: false, error: 'Admin privileges required.' },
        { status: 403 }
      );
    }

    const result = await listUserRegistrationsForAdmin(supabaseAccessToken);
    return NextResponse.json(
      {
        success: true,
        registrations: result.registrations,
        syncedCount: result.syncedCount,
      },
      {
        status: 200,
        headers: { 'Cache-Control': 'no-store' },
      }
    );
  } catch (err) {
    console.error('[/api/admin/user-approvals][GET] Unhandled error:', err);
    return NextResponse.json(
      {
        success: false,
        error:
          err instanceof Error
            ? `Internal server error: ${err.message}`
            : 'Internal server error while loading user approvals.',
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

    const { session, supabaseAccessToken } = await resolveSessionFromRequest(req);
    if (!session) {
      return NextResponse.json(
        { success: false, error: 'Authentication required.' },
        { status: 401 }
      );
    }
    if (session.role !== 'admin') {
      return NextResponse.json(
        { success: false, error: 'Admin privileges required.' },
        { status: 403 }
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

    const { registrationId, status, rejectionReason } = body as Record<
      string,
      unknown
    >;

    if (
      typeof registrationId !== 'string' ||
      !registrationId.trim() ||
      (status !== 'approved' && status !== 'rejected') ||
      (rejectionReason !== undefined && typeof rejectionReason !== 'string')
    ) {
      return NextResponse.json(
        { success: false, error: 'Invalid registration review parameters.' },
        { status: 400 }
      );
    }

    const result = await reviewUserRegistrationOnServer({
      registrationId: registrationId.trim(),
      nextStatus: status,
      adminActor: session.email || session.displayName || 'Admin',
      rejectionReason,
      userAccessToken: supabaseAccessToken,
    });

    if (!result.ok || !result.record) {
      console.error('[/api/admin/user-approvals][POST] Review rejected:', {
        registrationId: registrationId.trim(),
        status,
        error: result.error,
      });
      return NextResponse.json(
        {
          success: false,
          error: result.error ?? 'Unable to update registration status.',
        },
        { status: 400 }
      );
    }

    return NextResponse.json(
      {
        success: true,
        record: result.record,
      },
      { status: 200, headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (err) {
    console.error('[/api/admin/user-approvals][POST] Unhandled error:', err);
    return NextResponse.json(
      {
        success: false,
        error:
          err instanceof Error
            ? `Internal server error: ${err.message}`
            : 'Internal server error while reviewing registration.',
      },
      { status: 500 }
    );
  }
}
