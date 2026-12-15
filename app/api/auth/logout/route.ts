import { NextRequest, NextResponse } from 'next/server';
import { clearSessionCookie, verifyCsrfOrigin } from '@/lib/serverAuth';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export async function POST(req: NextRequest) {
  if (!verifyCsrfOrigin(req)) {
    return NextResponse.json(
      { success: false, error: 'Invalid request origin.' },
      { status: 403 }
    );
  }

  const res = NextResponse.json({ success: true }, { status: 200 });
  clearSessionCookie(res, req);
  return res;
}
