import { NextRequest, NextResponse } from 'next/server';
import {
  attachSessionCookie,
  clearSessionCookie,
  signSessionToken,
  verifyCsrfOrigin,
  verifyTechnicianAutoLogin,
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
        error: 'Invalid auto-login payload.',
      },
      { status: 400 }
    );
  }

  const { technicianId, phone, telegramId } = body as Record<string, unknown>;

  if (
    (technicianId !== undefined &&
      technicianId !== null &&
      (typeof technicianId !== 'string' || technicianId.length > 120)) ||
    (phone !== undefined &&
      phone !== null &&
      (typeof phone !== 'string' || phone.length > 60)) ||
    (telegramId !== undefined &&
      telegramId !== null &&
      typeof telegramId !== 'string' &&
      typeof telegramId !== 'number')
  ) {
    return NextResponse.json(
      {
        success: false,
        error: 'Invalid technician lookup parameters.',
      },
      { status: 400 }
    );
  }

  const result = await verifyTechnicianAutoLogin({
    technicianId,
    phone,
    telegramId,
  });

  if (!result.ok || !result.session) {
    const res = NextResponse.json(
      {
        success: false,
        error: result.error ?? 'Unable to restore technician session.',
        approvalStatus: result.approvalStatus,
      },
      { status: result.approvalStatus ? 403 : 401 }
    );
    clearSessionCookie(res, req);
    return res;
  }

  const token = signSessionToken(result.session);
  const res = NextResponse.json(
    {
      success: true,
      session: result.session,
      token,
    },
    { status: 200 }
  );
  attachSessionCookie(res, token, req);
  return res;
}
