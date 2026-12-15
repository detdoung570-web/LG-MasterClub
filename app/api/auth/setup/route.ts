import { NextRequest, NextResponse } from 'next/server';
import {
  claimInitialCredentials,
  getAuthConfigurationStatus,
  verifyCsrfOrigin,
} from '@/lib/serverAuth';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export async function POST(req: NextRequest) {
  if (!verifyCsrfOrigin(req)) {
    return NextResponse.json(
      { success: false, error: 'សំណើមិនត្រឹមត្រូវទេ (Invalid request origin).' },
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
      { success: false, error: 'Invalid setup payload.' },
      { status: 400 }
    );
  }

  const { role, adminEmail, password } = body as Record<string, unknown>;
  if (
    (role !== 'admin' && role !== 'technician') ||
    typeof password !== 'string' ||
    (adminEmail !== undefined && typeof adminEmail !== 'string')
  ) {
    return NextResponse.json(
      { success: false, error: 'Invalid setup parameters.' },
      { status: 400 }
    );
  }

  const result = claimInitialCredentials({
    role,
    adminEmail,
    password,
  });

  if (!result.ok) {
    return NextResponse.json(
      { success: false, error: result.error },
      { status: result.status ?? 400 }
    );
  }

  return NextResponse.json(
    {
      success: true,
      authStatus: getAuthConfigurationStatus(),
    },
    { status: 200 }
  );
}
