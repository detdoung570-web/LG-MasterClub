import type { SupabaseClient } from '@supabase/supabase-js';
import {
  createServerSupabaseClient,
  getSupabaseServerConfig,
  hashPassword,
  recordPasswordUpdatedAt,
  safeCompareSecret,
  verifyPasswordHash,
} from '@/lib/serverSupabase';
import type { AuthSession } from '@/types/club';

export const MAX_AVATAR_BYTES = 5 * 1024 * 1024; // 5MB
export const ALLOWED_AVATAR_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
]);

interface TechnicianDbRow {
  id?: string;
  auth_user_id?: string | null;
  display_name?: string | null;
  name?: string | null;
  phone?: string | null;
  email?: string | null;
  department?: string | null;
  username?: string | null;
  photo_url?: string | null;
  telegram_id?: string | number | null;
  password_hash?: string | null;
  password?: string | null;
  passcode?: string | null;
  status?: string | null;
}

function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
    value.trim()
  );
}

function extractMissingColumnName(message: string): string | null {
  const postgrestMatch = message.match(
    /Could not find the '([^']+)' column/i
  );
  if (postgrestMatch?.[1]) return postgrestMatch[1];

  const pgMatch = message.match(/column "([^"]+)" of relation/i);
  if (pgMatch?.[1]) return pgMatch[1];

  return null;
}

export function detectImageTypeFromBuffer(
  bytes: Uint8Array
): 'image/jpeg' | 'image/png' | 'image/gif' | 'image/webp' | null {
  if (bytes.length < 12) return null;

  // JPEG: FF D8 FF
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'image/jpeg';
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return 'image/png';
  }

  // GIF87a / GIF89a
  if (
    bytes[0] === 0x47 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x38 &&
    (bytes[4] === 0x37 || bytes[4] === 0x39) &&
    bytes[5] === 0x61
  ) {
    return 'image/gif';
  }

  // WEBP: RIFF....WEBP
  if (
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return 'image/webp';
  }

  return null;
}

export function isAllowedPhotoUrl(rawUrl: string): boolean {
  const trimmed = rawUrl.trim();
  if (!trimmed) return true;
  if (trimmed.length > 2048) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

async function updateRowResilient(
  supabase: SupabaseClient,
  table: 'technicians' | 'user_registrations',
  matchColumn: string,
  matchValue: string,
  initialPatch: Record<string, unknown>
): Promise<{ ok: boolean; error?: string }> {
  const patch: Record<string, unknown> = { ...initialPatch };

  for (let attempt = 0; attempt < 12; attempt += 1) {
    if (Object.keys(patch).length === 0) {
      return { ok: true };
    }

    const { error } = await supabase
      .from(table)
      .update(patch)
      .eq(matchColumn, matchValue);

    if (!error) {
      return { ok: true };
    }

    const missingCol = extractMissingColumnName(error.message);
    if (missingCol && missingCol in patch) {
      delete patch[missingCol];
      continue;
    }

    if (
      error.message.toLowerCase().includes('duplicate key') &&
      error.message.toLowerCase().includes('username') &&
      'username' in patch
    ) {
      return {
        ok: false,
        error: 'ឈ្មោះគណនីនេះត្រូវបានប្រើប្រាស់រួចហើយ (Username already in use).',
      };
    }

    return { ok: false, error: error.message };
  }

  return { ok: true };
}

async function findTechnicianRowForSession(
  supabase: SupabaseClient,
  session: AuthSession
): Promise<TechnicianDbRow | null> {
  if (session.technicianId && isUuid(session.technicianId)) {
    const { data, error } = await supabase
      .from('technicians')
      .select('*')
      .eq('id', session.technicianId)
      .limit(1);
    if (!error && Array.isArray(data) && data.length > 0) {
      return data[0] as TechnicianDbRow;
    }

    const byAuth = await supabase
      .from('technicians')
      .select('*')
      .eq('auth_user_id', session.technicianId)
      .limit(1);
    if (!byAuth.error && Array.isArray(byAuth.data) && byAuth.data.length > 0) {
      return byAuth.data[0] as TechnicianDbRow;
    }
  }

  if (session.email) {
    const { data, error } = await supabase
      .from('technicians')
      .select('*')
      .ilike('email', session.email.trim())
      .limit(1);
    if (!error && Array.isArray(data) && data.length > 0) {
      return data[0] as TechnicianDbRow;
    }
  }

  if (session.phone) {
    const { data, error } = await supabase
      .from('technicians')
      .select('*')
      .eq('phone', session.phone.trim())
      .limit(1);
    if (!error && Array.isArray(data) && data.length > 0) {
      return data[0] as TechnicianDbRow;
    }

    const digits = session.phone.replace(/\D/g, '');
    if (digits.length >= 8) {
      const { data: listData, error: listError } = await supabase
        .from('technicians')
        .select('*')
        .limit(500);
      if (!listError && Array.isArray(listData)) {
        const matched = listData.find(
          (row) =>
            String((row as { phone?: string | null }).phone ?? '').replace(
              /\D/g,
              ''
            ) === digits
        );
        if (matched) {
          return matched as TechnicianDbRow;
        }
      }
    }
  }

  return null;
}

export async function uploadAccountAvatarOnServer(params: {
  session: AuthSession;
  fileBytes: Uint8Array;
  mimeType: string;
}): Promise<{ ok: boolean; photoUrl?: string; error?: string; status?: number }> {
  if (params.fileBytes.byteLength === 0) {
    return {
      ok: false,
      status: 400,
      error: 'សូមជ្រើសរើសរូបភាពត្រឹមត្រូវ (Selected image file is empty).',
    };
  }

  if (params.fileBytes.byteLength > MAX_AVATAR_BYTES) {
    return {
      ok: false,
      status: 400,
      error: 'ទំហំរូបភាពត្រូវតែតិចជាង ឬស្មើ 5MB',
    };
  }

  const detectedMime = detectImageTypeFromBuffer(params.fileBytes);
  if (!detectedMime || !ALLOWED_AVATAR_MIME_TYPES.has(detectedMime)) {
    return {
      ok: false,
      status: 400,
      error:
        'ប្រភេទឯកសារមិនត្រឹមត្រូវទេ — សូមជ្រើសរើស JPG, PNG, WEBP ឬ GIF។',
    };
  }

  const supabase = createServerSupabaseClient();
  if (!supabase) {
    return {
      ok: false,
      status: 500,
      error: 'Supabase is not configured on the server.',
    };
  }

  const matchedTech = await findTechnicianRowForSession(supabase, params.session);
  const { hasServiceRole } = getSupabaseServerConfig();
  const safeId =
    (
      matchedTech?.id ||
      params.session.technicianId ||
      params.session.phone ||
      'user'
    )
      .trim()
      .replace(/[^a-zA-Z0-9_-]/g, '') || 'user';
  const ext =
    detectedMime === 'image/png'
      ? 'png'
      : detectedMime === 'image/webp'
        ? 'webp'
        : detectedMime === 'image/gif'
          ? 'gif'
          : 'jpg';
  const timestamp = Date.now();
  const objectPath = `avatars/${safeId}/avatar_${timestamp}.${ext}`;

  const orderedBuckets =
    detectedMime === 'image/gif'
      ? (['avatars', 'rewards', 'cleaning-references'] as const)
      : (['cleaning-references', 'rewards', 'avatars'] as const);

  let lastError = 'Storage upload failed';

  for (const bucket of orderedBuckets) {
    const firstAttempt = await supabase.storage
      .from(bucket)
      .upload(objectPath, params.fileBytes, {
        cacheControl: '3600',
        upsert: true,
        contentType: detectedMime,
      });

    if (!firstAttempt.error) {
      const { data } = supabase.storage.from(bucket).getPublicUrl(objectPath);
      const sep = data.publicUrl.includes('?') ? '&' : '?';
      return { ok: true, photoUrl: `${data.publicUrl}${sep}v=${timestamp}` };
    }

    lastError = firstAttempt.error.message;
    const lower = lastError.toLowerCase();
    const isMissingBucket =
      lower.includes('bucket') &&
      (lower.includes('not found') || lower.includes('does not exist'));

    if (bucket === 'avatars' && isMissingBucket && hasServiceRole) {
      const created = await supabase.storage.createBucket('avatars', {
        public: true,
        fileSizeLimit: MAX_AVATAR_BYTES,
        allowedMimeTypes: Array.from(ALLOWED_AVATAR_MIME_TYPES),
      });
      if (!created.error) {
        const retry = await supabase.storage
          .from('avatars')
          .upload(objectPath, params.fileBytes, {
            cacheControl: '3600',
            upsert: true,
            contentType: detectedMime,
          });
        if (!retry.error) {
          const { data } = supabase.storage
            .from('avatars')
            .getPublicUrl(objectPath);
          const sep = data.publicUrl.includes('?') ? '&' : '?';
          return {
            ok: true,
            photoUrl: `${data.publicUrl}${sep}v=${timestamp}`,
          };
        }
        lastError = retry.error.message;
      }
    }
  }

  return {
    ok: false,
    status: 500,
    error: `មិនអាចផ្ទុករូបភាពប្រវត្តិរូបបានទេ (${lastError})`,
  };
}

export interface UpdateAccountProfileInput {
  fullName: string;
  phone: string;
  shopLocation?: string;
  username?: string;
  email?: string;
  photoUrl?: string;
  currentPassword?: string;
  newPassword?: string;
  confirmPassword?: string;
}

export async function updateAccountProfileOnServer(params: {
  session: AuthSession;
  input: UpdateAccountProfileInput;
}): Promise<{
  ok: boolean;
  status?: number;
  error?: string;
  session?: AuthSession;
  photoUrl?: string;
  passwordChanged?: boolean;
}> {
  const cleanName = params.input.fullName.trim();
  const cleanPhone = params.input.phone.trim();
  const cleanLocation = (params.input.shopLocation ?? '').trim();
  const rawUsername = (params.input.username ?? '').trim();
  const cleanUsername = rawUsername.replace(/^@+/, '');
  const cleanEmail = (params.input.email ?? '').trim().toLowerCase();
  const cleanPhotoUrl = (params.input.photoUrl ?? '').trim();

  if (cleanName.length < 2 || cleanName.length > 120) {
    return {
      ok: false,
      status: 400,
      error: 'សូមបញ្ចូលឈ្មោះពេញឱ្យបានត្រឹមត្រូវ (Full name is required).',
    };
  }

  const phoneDigits = cleanPhone.replace(/\D/g, '');
  if (phoneDigits.length < 8 || cleanPhone.length > 30) {
    return {
      ok: false,
      status: 400,
      error: 'សូមបញ្ចូលលេខទូរស័ព្ទឱ្យបានត្រឹមត្រូវ (Valid phone number required).',
    };
  }

  if (cleanLocation.length > 160) {
    return {
      ok: false,
      status: 400,
      error: 'ទីតាំងហាងវែងពេក (Shop location is too long).',
    };
  }

  if (cleanUsername.length > 80) {
    return {
      ok: false,
      status: 400,
      error: 'ឈ្មោះគណនីវែងពេក (Username is too long).',
    };
  }

  if (cleanEmail && (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail) || cleanEmail.length > 160)) {
    return {
      ok: false,
      status: 400,
      error: 'ទម្រង់អ៊ីមែលមិនត្រឹមត្រូវទេ (Invalid email address).',
    };
  }

  if (!isAllowedPhotoUrl(cleanPhotoUrl)) {
    return {
      ok: false,
      status: 400,
      error: 'តំណភ្ជាប់រូបភាពមិនត្រឹមត្រូវទេ (Invalid photo URL).',
    };
  }

  const curPwd = params.input.currentPassword ?? '';
  const newPwd = params.input.newPassword ?? '';
  const confPwd = params.input.confirmPassword ?? '';
  const wantsPasswordChange = Boolean(curPwd || newPwd || confPwd);

  if (wantsPasswordChange) {
    if (!curPwd) {
      return {
        ok: false,
        status: 400,
        error: 'សូមបញ្ចូលលេខសម្ងាត់បច្ចុប្បន្ន (Current password is required).',
      };
    }
    if (newPwd.length < 8 || newPwd.length > 128) {
      return {
        ok: false,
        status: 400,
        error:
          'លេខសម្ងាត់ថ្មីត្រូវមានយ៉ាងតិច ៨ តួអក្សរ (New password must be at least 8 characters).',
      };
    }
    if (newPwd !== confPwd) {
      return {
        ok: false,
        status: 400,
        error:
          'ការបញ្ជាក់លេខសម្ងាត់ថ្មីមិនត្រូវគ្នាទេ (New passwords do not match).',
      };
    }
  }

  const supabase = createServerSupabaseClient();
  if (!supabase) {
    return {
      ok: false,
      status: 500,
      error: 'Supabase is not configured on the server.',
    };
  }

  if (params.session.role === 'admin') {
    return {
      ok: false,
      status: 400,
      error:
        'គណនី Admin មិនអាចកែប្រែព័ត៌មានជាងពីផ្ទាំង Preview នេះបានទេ។',
    };
  }

  const techRow = await findTechnicianRowForSession(supabase, params.session);
  if (!techRow || !techRow.id) {
    return {
      ok: false,
      status: 404,
      error: 'រកមិនឃើញព័ត៌មានគណនីរបស់អ្នកទេ (Technician account not found).',
    };
  }

  let newPasswordHash: string | undefined;

  if (wantsPasswordChange) {
    let currentMatches = false;

    if (typeof techRow.password_hash === 'string' && techRow.password_hash) {
      currentMatches = verifyPasswordHash(curPwd, techRow.password_hash);
    } else if (typeof techRow.password === 'string' && techRow.password) {
      currentMatches = techRow.password.startsWith('scrypt:')
        ? verifyPasswordHash(curPwd, techRow.password)
        : safeCompareSecret(curPwd, techRow.password);
    } else if (typeof techRow.passcode === 'string' && techRow.passcode) {
      currentMatches = techRow.passcode.startsWith('scrypt:')
        ? verifyPasswordHash(curPwd, techRow.passcode)
        : safeCompareSecret(curPwd, techRow.passcode);
    }

    // Check linked user_registrations hash if technician row did not match yet
    if (!currentMatches) {
      const regRes = await supabase
        .from('user_registrations')
        .select('id, password_hash')
        .eq('technician_id', techRow.id)
        .limit(1);
      if (
        !regRes.error &&
        Array.isArray(regRes.data) &&
        regRes.data.length > 0
      ) {
        const regHash = String(
          (regRes.data[0] as { password_hash?: string | null }).password_hash ??
            ''
        );
        if (regHash) {
          currentMatches = verifyPasswordHash(curPwd, regHash);
        }
      }
    }

    // Check Supabase Auth password if user is backed by Supabase Auth
    const authEmail = (techRow.email || params.session.email || '').trim();
    if (!currentMatches && authEmail) {
      try {
        const { data, error } = await supabase.auth.signInWithPassword({
          email: authEmail,
          password: curPwd,
        });
        if (!error && data.user) {
          currentMatches = true;
        }
      } catch {
        // Ignore auth check error
      }
    }

    if (!currentMatches) {
      return {
        ok: false,
        status: 401,
        error:
          'លេខសម្ងាត់បច្ចុប្បន្នមិនត្រឹមត្រូវទេ (Current password is incorrect).',
      };
    }

    newPasswordHash = hashPassword(newPwd);

    const { hasServiceRole } = getSupabaseServerConfig();
    if (techRow.auth_user_id && hasServiceRole) {
      try {
        await supabase.auth.admin.updateUserById(techRow.auth_user_id, {
          password: newPwd,
        });
      } catch {
        // Non-fatal: scrypt password_hash in DB remains authoritative for Mini App login
      }
    }
  }

  const nowIso = new Date().toISOString();
  const techPatch: Record<string, unknown> = {
    display_name: cleanName,
    phone: cleanPhone,
    department: cleanLocation || null,
    username: cleanUsername || null,
    email: cleanEmail || null,
    updated_at: nowIso,
  };

  if (cleanPhotoUrl) {
    techPatch.photo_url = cleanPhotoUrl;
  }

  if (newPasswordHash) {
    techPatch.password_hash = newPasswordHash;
    techPatch.password_set = true;
    techPatch.can_set_password = false;
    techPatch.password_updated_at = nowIso;
    recordPasswordUpdatedAt(techRow.id, nowIso);
  }

  const techUpdate = await updateRowResilient(
    supabase,
    'technicians',
    'id',
    techRow.id,
    techPatch
  );

  if (!techUpdate.ok) {
    return {
      ok: false,
      status: 400,
      error: techUpdate.error ?? 'មិនអាចរក្សាទុកព័ត៌មានគណនីបានទេ។',
    };
  }

  // Keep linked user_registrations in sync if present
  try {
    const regLookup = await supabase
      .from('user_registrations')
      .select('id')
      .eq('technician_id', techRow.id)
      .limit(1);

    if (
      !regLookup.error &&
      Array.isArray(regLookup.data) &&
      regLookup.data.length > 0
    ) {
      const regId = String((regLookup.data[0] as { id: string }).id);
      const regPatch: Record<string, unknown> = {
        full_name: cleanName,
        phone: cleanPhone,
        department: cleanLocation || null,
        telegram_username: cleanUsername || null,
      };
      if (cleanEmail) {
        regPatch.email = cleanEmail;
      }
      if (newPasswordHash) {
        regPatch.password_hash = newPasswordHash;
        regPatch.password_set = true;
        regPatch.can_set_password = false;
        regPatch.password_updated_at = nowIso;
      }
      await updateRowResilient(
        supabase,
        'user_registrations',
        'id',
        regId,
        regPatch
      );
    }
  } catch {
    // Non-fatal if user_registrations does not exist
  }

  const resolvedPhotoUrl =
    cleanPhotoUrl ||
    (typeof techRow.photo_url === 'string' && techRow.photo_url.trim()
      ? techRow.photo_url.trim()
      : undefined) ||
    params.session.photoUrl ||
    undefined;

  const updatedSession: AuthSession = {
    ...params.session,
    technicianId: techRow.id,
    displayName: cleanName,
    phone: cleanPhone,
    email: cleanEmail || params.session.email,
    photoUrl: resolvedPhotoUrl,
  };

  return {
    ok: true,
    session: updatedSession,
    photoUrl: resolvedPhotoUrl,
    passwordChanged: wantsPasswordChange,
  };
}
