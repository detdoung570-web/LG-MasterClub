import { NextRequest, NextResponse } from 'next/server';
import {
  attachSessionCookie,
  signSessionToken,
  verifyAdminCredentials,
  verifyCsrfOrigin,
  verifyTechnicianCredentials,
} from '@/lib/serverAuth';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export async function POST(req: NextRequest) {
  if (!verifyCsrfOrigin(req)) {
    return NextResponse.json(
      {
        success: false,
        error: 'សំណើមិនត្រឹមត្រូវទេ (Invalid request origin).',
      },
      { status: 403 }
    );
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json(
      {
        success: false,
        error: 'ទម្រង់ទិន្នន័យមិនត្រឹមត្រូវទេ (Invalid JSON request body).',
      },
      { status: 400 }
    );
  }

  if (!body || typeof body !== 'object') {
    return NextResponse.json(
      {
        success: false,
        error: 'សូមបញ្ចូលព័ត៌មានចូលប្រើប្រាស់ (Login credentials required).',
      },
      { status: 400 }
    );
  }

  const { role, identifier, password, telegramId } = body as Record<string, unknown>;

  if (
    (role !== 'technician' && role !== 'admin') ||
    typeof identifier !== 'string' ||
    typeof password !== 'string' ||
    identifier.length > 120 ||
    password.length > 128
  ) {
    return NextResponse.json(
      {
        success: false,
        error: 'សូមបញ្ចូលព័ត៌មានចូលប្រើប្រាស់ឱ្យបានត្រឹមត្រូវ (Invalid login parameters).',
      },
      { status: 400 }
    );
  }

  const result =
    role === 'technician'
      ? await verifyTechnicianCredentials(identifier, password, telegramId)
      : await verifyAdminCredentials(identifier, password);

  if (!result.ok || !result.session) {
    const statusCode = result.approvalStatus ? 403 : 401;
    return NextResponse.json(
      {
        success: false,
        error:
          result.error ??
          'ឈ្មោះគណនី ឬ ពាក្យសម្ងាត់មិនត្រឹមត្រូវទេ (Invalid username or password).',
        setupRequired: Boolean(result.setupRequired),
        approvalStatus: result.approvalStatus,
        canSetPassword: Boolean(result.canSetPassword),
        rejectionReason: result.rejectionReason,
        email: result.email,
      },
      { status: statusCode }
    );
  }

  const token = signSessionToken(result.session);
  const res = NextResponse.json(
    {
      success: true,
      session: result.session,
      authProvider: result.authProvider ?? 'configured',
      token,
    },
    { status: 200 }
  );
  attachSessionCookie(res, token, req);
  return res;
}
