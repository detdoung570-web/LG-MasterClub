import { NextRequest, NextResponse } from 'next/server';
import {
  attachSessionCookie,
  signSessionToken,
  verifyCsrfOrigin,
} from '@/lib/serverAuth';
import { completeSetPasswordOnServer } from '@/lib/serverRegistrations';

export async function POST(req: NextRequest) {
  try {
    if (!verifyCsrfOrigin(req)) {
      return NextResponse.json(
        { success: false, error: 'Invalid request origin.' },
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
        { success: false, error: 'Password setup payload is required.' },
        { status: 400 }
      );
    }

    const { email, password, activationToken, supabaseAccessToken } =
      body as Record<string, unknown>;

    if (
      typeof email !== 'string' ||
      typeof password !== 'string' ||
      (activationToken !== undefined && typeof activationToken !== 'string') ||
      (supabaseAccessToken !== undefined &&
        typeof supabaseAccessToken !== 'string')
    ) {
      return NextResponse.json(
        { success: false, error: 'Invalid password setup parameters.' },
        { status: 400 }
      );
    }

    const result = await completeSetPasswordOnServer({
      email,
      password,
      activationToken,
      supabaseAccessToken,
    });

    if (!result.ok || !result.session) {
      console.error('[POST /api/auth/set-password] Password setup rejected:', {
        email,
        status: result.status ?? 403,
        error: result.error,
      });
      return NextResponse.json(
        {
          success: false,
          error: result.error ?? 'Unable to complete password setup.',
        },
        { status: result.status ?? 403 }
      );
    }

    const token = signSessionToken(result.session);
    const res = NextResponse.json(
      {
        success: true,
        session: result.session,
        record: result.record,
        token,
      },
      { status: 200 }
    );
    attachSessionCookie(res, token, req);
    return res;
  } catch (err) {
    console.error('[POST /api/auth/set-password] Unhandled server error:', err);
    return NextResponse.json(
      {
        success: false,
        error:
          err instanceof Error
            ? `Server error while setting password: ${err.message}`
            : 'Internal server error while setting password.',
      },
      { status: 500 }
    );
  }
}
