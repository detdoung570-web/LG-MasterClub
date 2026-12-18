import { NextRequest, NextResponse } from 'next/server';
import {
  createServerSupabaseClient,
  resolveSessionFromRequest,
} from '@/lib/serverAuth';
import { listPointsTableModelsOnServer } from '@/lib/serverPointsTable';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export async function GET(req: NextRequest) {
  try {
    const client = createServerSupabaseClient();
    if (!client) {
      return NextResponse.json(
        { success: false, error: 'Supabase is not configured on the server.' },
        { status: 500 }
      );
    }

    const wantsInactive = req.nextUrl.searchParams.get('includeInactive') === '1';
    let includeInactive = false;
    if (wantsInactive) {
      const { session } = await resolveSessionFromRequest(req);
      includeInactive = session?.role === 'admin';
    }

    const res = await listPointsTableModelsOnServer(client, { includeInactive });
    if (!res.ok) {
      return NextResponse.json(
        { success: false, error: res.error ?? 'Failed to fetch points table.' },
        { status: 500 }
      );
    }

    return NextResponse.json(
      {
        success: true,
        rows: res.rows,
        source: res.source,
        migrationMissing: res.migrationMissing,
      },
      {
        status: 200,
        headers: { 'Cache-Control': 'no-store, no-cache, must-revalidate' },
      }
    );
  } catch (err) {
    console.error('[/api/points-table][GET] Error:', err);
    return NextResponse.json(
      {
        success: false,
        error:
          err instanceof Error
            ? err.message
            : 'Internal server error fetching points table.',
      },
      { status: 500 }
    );
  }
}
