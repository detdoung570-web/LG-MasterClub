import { NextRequest, NextResponse } from 'next/server';
import {
  attachSessionCookie,
  clearSessionCookie,
  getAuthConfigurationStatus,
  resolveSessionFromRequest,
  signSessionToken,
  verifyActiveSession,
} from '@/lib/serverAuth';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export async function GET(req: NextRequest) {
  const resolved = await resolveSessionFromRequest(req);
  const session = await verifyActiveSession(resolved.session);
  const authStatus = getAuthConfigurationStatus();

  const refreshedToken = session ? signSessionToken(session) : null;

  const res = NextResponse.json(
    {
      session,
      token: refreshedToken,
      authStatus,
    },
    {
      status: 200,
      headers: {
        'Cache-Control': 'no-store',
      },
    }
  );

  if (session && refreshedToken && !resolved.hasValidHmacCookie) {
    attachSessionCookie(res, refreshedToken, req);
  } else if (resolved.session && !session) {
    clearSessionCookie(res, req);
  }

  return res;
}
