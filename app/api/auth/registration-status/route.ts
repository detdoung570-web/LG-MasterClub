import { NextRequest, NextResponse } from 'next/server';
import { verifyCsrfOrigin } from '@/lib/serverAuth';
import { checkRegistrationStatusOnServer } from '@/lib/serverRegistrations';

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

    const identifier =
      body && typeof body === 'object'
        ? (body as Record<string, unknown>).identifier
        : undefined;

    if (
      typeof identifier !== 'string' ||
      !identifier.trim() ||
      identifier.length > 160
    ) {
      return NextResponse.json(
        { success: false, error: 'Email or phone number is required.' },
        { status: 400 }
      );
    }

    const result = await checkRegistrationStatusOnServer(identifier);

    if (!result.found || !result.record) {
      return NextResponse.json(
        {
          success: true,
          found: false,
          error:
            'រកមិនឃើញព័ត៌មានចុះឈ្មោះសម្រាប់អ៊ីមែល ឬ លេខទូរស័ព្ទនេះទេ (Registration record not found).',
        },
        {
          status: 200,
          headers: { 'Cache-Control': 'no-store' },
        }
      );
    }

    return NextResponse.json(
      {
        success: true,
        found: true,
        record: result.record,
      },
      {
        status: 200,
        headers: { 'Cache-Control': 'no-store' },
      }
    );
  } catch (err) {
    console.error(
      '[POST /api/auth/registration-status] Unhandled server error:',
      err
    );
    return NextResponse.json(
      {
        success: false,
        error:
          err instanceof Error
            ? `Server error checking status: ${err.message}`
            : 'Internal server error checking status.',
      },
      { status: 500 }
    );
  }
}
