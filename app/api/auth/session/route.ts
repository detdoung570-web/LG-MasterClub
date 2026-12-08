import { NextRequest, NextResponse } from 'next/server';
import {
  getAuthConfigurationStatus,
  readSessionFromRequest,
} from '@/lib/serverAuth';

export async function GET(req: NextRequest) {
  const session = readSessionFromRequest(req);
  const authStatus = getAuthConfigurationStatus();

  return NextResponse.json(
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
}
