import { NextRequest, NextResponse } from 'next/server';
import {
  MAX_AVATAR_BYTES,
  uploadAccountAvatarOnServer,
} from '@/lib/serverAccount';
import {
  resolveSessionFromRequest,
  verifyActiveSession,
  verifyCsrfOrigin,
} from '@/lib/serverAuth';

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

    const resolved = await resolveSessionFromRequest(req);
    const session = await verifyActiveSession(resolved.session);
    if (!session) {
      return NextResponse.json(
        { success: false, error: 'សូមចូលគណនីជាមុនសិន (Authentication required).' },
        { status: 401 }
      );
    }

    let formData: FormData;
    try {
      formData = await req.formData();
    } catch {
      return NextResponse.json(
        { success: false, error: 'Invalid multipart upload payload.' },
        { status: 400 }
      );
    }

    const fileEntry = formData.get('file');
    if (!(fileEntry instanceof File)) {
      return NextResponse.json(
        { success: false, error: 'សូមជ្រើសរើសឯកសាររូបភាព (Image file required).' },
        { status: 400 }
      );
    }

    if (fileEntry.size > MAX_AVATAR_BYTES) {
      return NextResponse.json(
        { success: false, error: 'ទំហំរូបភាពត្រូវតែតិចជាង ឬស្មើ 5MB' },
        { status: 400 }
      );
    }

    const arrayBuffer = await fileEntry.arrayBuffer();
    const bytes = new Uint8Array(arrayBuffer);

    const result = await uploadAccountAvatarOnServer({
      session,
      fileBytes: bytes,
      mimeType: fileEntry.type,
    });

    if (!result.ok || !result.photoUrl) {
      return NextResponse.json(
        {
          success: false,
          error: result.error ?? 'Failed to upload profile photo.',
        },
        { status: result.status ?? 400 }
      );
    }

    return NextResponse.json(
      {
        success: true,
        photoUrl: result.photoUrl,
      },
      { status: 200 }
    );
  } catch (err) {
    console.error('[POST /api/account/avatar] Unhandled error:', err);
    return NextResponse.json(
      {
        success: false,
        error:
          err instanceof Error
            ? `Failed to upload avatar: ${err.message}`
            : 'Internal server error uploading avatar.',
      },
      { status: 500 }
    );
  }
}
