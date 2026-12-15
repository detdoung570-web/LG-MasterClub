import { NextRequest, NextResponse } from 'next/server';
import { verifyCsrfOrigin } from '@/lib/serverAuth';
import { registerPendingUserOnServer } from '@/lib/serverRegistrations';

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
        { success: false, error: 'Registration payload is required.' },
        { status: 400 }
      );
    }

    const { fullName, email, phone, department, telegramUsername } =
      body as Record<string, unknown>;

    if (
      typeof fullName !== 'string' ||
      typeof phone !== 'string' ||
      (email !== undefined && typeof email !== 'string') ||
      (department !== undefined && typeof department !== 'string') ||
      (telegramUsername !== undefined && typeof telegramUsername !== 'string')
    ) {
      return NextResponse.json(
        { success: false, error: 'Invalid registration input fields.' },
        { status: 400 }
      );
    }

    const result = await registerPendingUserOnServer({
      fullName,
      email,
      phone,
      department,
      telegramUsername,
    });

    if (!result.ok || !result.record) {
      console.error('[POST /api/auth/register] Failed:', {
        email,
        status: result.status ?? 400,
        error: result.error,
      });
      return NextResponse.json(
        {
          success: false,
          error: result.error ?? 'Unable to submit registration.',
        },
        { status: result.status ?? 400 }
      );
    }

    return NextResponse.json(
      {
        success: true,
        record: result.record,
      },
      { status: 201 }
    );
  } catch (err) {
    console.error('[POST /api/auth/register] Unhandled server error:', err);
    return NextResponse.json(
      {
        success: false,
        error:
          err instanceof Error
            ? `Server error during registration: ${err.message}`
            : 'Internal server error during registration.',
      },
      { status: 500 }
    );
  }
}
