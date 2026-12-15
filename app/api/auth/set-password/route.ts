import { NextRequest, NextResponse } from 'next/server';
import {
  attachSessionCookie,
  enrichAndLinkTechnicianSession,
  signSessionToken,
  verifyCsrfOrigin,
} from '@/lib/serverAuth';
import { completeSetPasswordOnServer } from '@/lib/serverRegistrations';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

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

    const { identifier, email, password, telegramId } = body as Record<string, unknown>;
    const resolvedIdentifier =
      typeof identifier === 'string' && identifier.trim()
        ? identifier
        : typeof email === 'string'
          ? email
          : '';

    if (
      !resolvedIdentifier.trim() ||
      typeof password !== 'string'
    ) {
      return NextResponse.json(
        { success: false, error: 'Invalid password setup parameters.' },
        { status: 400 }
      );
    }

    const result = await completeSetPasswordOnServer({
      identifier: resolvedIdentifier,
      password,
    });

    if (!result.ok || !result.session) {
      console.error('[POST /api/auth/set-password] Password setup rejected:', {
        identifier: resolvedIdentifier,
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

    const enrichedSession = await enrichAndLinkTechnicianSession(
      result.session,
      telegramId
    );
    const token = signSessionToken(enrichedSession);
    const res = NextResponse.json(
      {
        success: true,
        session: enrichedSession,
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
