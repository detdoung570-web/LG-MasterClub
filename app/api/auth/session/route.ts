import { NextRequest, NextResponse } from 'next/server';
import {
  clearSessionCookie,
  getAuthConfigurationStatus,
  readSessionFromRequest,
  verifyActiveSession,
} from '@/lib/serverAuth';

export async function GET(req: NextRequest) {
  const rawSession = readSessionFromRequest(req);
  const session = await verifyActiveSession(rawSession);
  const authStatus = getAuthConfigurationStatus();

  const res = NextResponse.json(
    {
      session,
      authStatus,
    },
    {
      status: 200,
      headers: {
        'Cache-Control': 'no-store',
      },
    }
  );

  if (rawSession && !session) {
    clearSessionCookie(res, req);
  }

  return res;
}
