import { NextRequest, NextResponse } from 'next/server';
import { createServerSupabaseClient, verifyCsrfOrigin } from '@/lib/serverAuth';
import { syncPromotionsAndBonusPointsOnServer } from '@/lib/serverPromotions';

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

    const client = createServerSupabaseClient();
    if (!client) {
      return NextResponse.json(
        { success: false, error: 'Supabase is not configured on the server.' },
        { status: 500 }
      );
    }

    const result = await syncPromotionsAndBonusPointsOnServer(client);
    if (!result.ok) {
      return NextResponse.json(
        { success: false, error: result.error ?? 'Failed to sync promotions.' },
        { status: 500 }
      );
    }

    return NextResponse.json(
      {
        success: true,
        missingTable: Boolean(result.missingTable),
        expiredCount: result.expiredCount,
        activatedCount: result.activatedCount,
        promotions: result.promotions,
      },
      {
        status: 200,
        headers: { 'Cache-Control': 'no-store, no-cache, must-revalidate' },
      }
    );
  } catch (err) {
    console.error('[/api/promotions/sync][POST] Error:', err);
    return NextResponse.json(
      {
        success: false,
        error:
          err instanceof Error
            ? err.message
            : 'Internal server error syncing promotions.',
      },
      { status: 500 }
    );
  }
}
