import { NextRequest, NextResponse } from 'next/server';
import {
  type UpdateAccountProfileInput,
  updateAccountProfileOnServer,
} from '@/lib/serverAccount';
import {
  attachSessionCookie,
  resolveSessionFromRequest,
  signSessionToken,
  verifyActiveSession,
  verifyCsrfOrigin,
} from '@/lib/serverAuth';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export async function PATCH(req: NextRequest) {
  try {
    if (!verifyCsrfOrigin(req)) {
      return NextResponse.json(
        { success: false, error: 'Invalid request origin.' },
        { status: 403 }
      );
    }

    const resolved = await resolveSessionFromRequest(req);
    const session = await verifyActiveSession(resolved.session);
    if (!session) {
      return NextResponse.json(
        { success: false, error: 'សូមចូលគណនីជាមុនសិន (Authentication required).' },
        { status: 401 }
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
        { success: false, error: 'Profile update payload is required.' },
        { status: 400 }
      );
    }

    const raw = body as Record<string, unknown>;
    const input: UpdateAccountProfileInput = {
      fullName: typeof raw.fullName === 'string' ? raw.fullName : '',
      phone: typeof raw.phone === 'string' ? raw.phone : '',
      shopLocation:
        typeof raw.shopLocation === 'string' ? raw.shopLocation : '',
      username: typeof raw.username === 'string' ? raw.username : '',
      email: typeof raw.email === 'string' ? raw.email : '',
      photoUrl: typeof raw.photoUrl === 'string' ? raw.photoUrl : '',
      currentPassword:
        typeof raw.currentPassword === 'string' ? raw.currentPassword : '',
      newPassword: typeof raw.newPassword === 'string' ? raw.newPassword : '',
      confirmPassword:
        typeof raw.confirmPassword === 'string' ? raw.confirmPassword : '',
    };

    const result = await updateAccountProfileOnServer({ session, input });
    if (!result.ok || !result.session) {
      return NextResponse.json(
        {
          success: false,
          error: result.error ?? 'Unable to save profile updates.',
        },
        { status: result.status ?? 400 }
      );
    }

    const nextToken = signSessionToken(result.session);
    const res = NextResponse.json(
      {
        success: true,
        session: result.session,
        token: nextToken,
        photoUrl: result.photoUrl,
        passwordChanged: Boolean(result.passwordChanged),
      },
      { status: 200 }
    );
    attachSessionCookie(res, nextToken, req);
    return res;
  } catch (err) {
    console.error('[PATCH /api/account/profile] Unhandled error:', err);
    return NextResponse.json(
      {
        success: false,
        error:
          err instanceof Error
            ? `Failed to update profile: ${err.message}`
            : 'Internal server error updating profile.',
      },
      { status: 500 }
    );
  }
}
