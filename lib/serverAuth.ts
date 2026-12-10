import crypto from 'crypto';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { NextRequest, NextResponse } from 'next/server';
import { DEFAULT_TECHNICIANS } from '@/lib/clubData';
import type { AuthRole, AuthSession } from '@/types/club';

export const SESSION_COOKIE_NAME = 'lg_club_session';
const SESSION_TTL_SECONDS = 60 * 60 * 24; // 24 hours
const DEFAULT_ADMIN_IDENTIFIERS = ['admin@ggear.com.kh', 'admin'];

interface ClaimedAuthStore {
  sessionSecret: string;
  adminEmail: string | null;
  adminPasswordHash: string | null;
  technicianPasswordHash: string | null;
}

const globalForAuth = globalThis as typeof globalThis & {
  __lgMasterClubAuthStore?: ClaimedAuthStore;
};

function getAuthStore(): ClaimedAuthStore {
  if (!globalForAuth.__lgMasterClubAuthStore) {
    globalForAuth.__lgMasterClubAuthStore = {
      sessionSecret:
        process.env.SESSION_SECRET?.trim() ||
        crypto.randomBytes(32).toString('hex'),
      adminEmail: null,
      adminPasswordHash: null,
      technicianPasswordHash: null,
    };
  }
  return globalForAuth.__lgMasterClubAuthStore;
}

export function getSigningSecret(): string {
  return process.env.SESSION_SECRET?.trim() || getAuthStore().sessionSecret;
}

export function getSupabaseServerConfig(): {
  url: string;
  key: string;
  isConfigured: boolean;
} {
  const url =
    process.env.VITE_SUPABASE_URL?.trim() ||
    process.env.SUPABASE_URL?.trim() ||
    process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() ||
    '';
  const key =
    process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ||
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim() ||
    process.env.VITE_SUPABASE_ANON_KEY?.trim() ||
    process.env.SUPABASE_ANON_KEY?.trim() ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim() ||
    '';

  const isConfigured =
    Boolean(url) &&
    Boolean(key) &&
    url.startsWith('https://') &&
    !url.includes('your-project-ref');

  return { url, key, isConfigured };
}

export function createServerSupabaseClient(): SupabaseClient | null {
  const { url, key, isConfigured } = getSupabaseServerConfig();
  if (!isConfigured) return null;
  return createClient(url, key, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
}

// ============================================================================
// Password Hashing & Constant-Time Comparison
// ============================================================================

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt:${salt}:${derived}`;
}

export function verifyPasswordHash(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 3 || parts[0] !== 'scrypt') {
    return false;
  }
  const [, salt, hashHex] = parts;
  if (!salt || !hashHex) return false;
  try {
    const derived = crypto.scryptSync(password, salt, 64);
    const expected = Buffer.from(hashHex, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

export function safeCompareSecret(input: string, expected: string): boolean {
  const inputDigest = crypto.createHash('sha256').update(input).digest();
  const expectedDigest = crypto.createHash('sha256').update(expected).digest();
  return crypto.timingSafeEqual(inputDigest, expectedDigest);
}

// ============================================================================
// First-Run Credential Setup Status & Atomic Claim
// ============================================================================

export interface AuthConfigurationStatus {
  adminConfigured: boolean;
  technicianConfigured: boolean;
  supabaseConfigured: boolean;
  adminEmailHint: string;
}

export function getAuthConfigurationStatus(): AuthConfigurationStatus {
  const store = getAuthStore();
  const envAdminPasscode = process.env.ADMIN_PASSCODE?.trim();
  const envTechPasscode = process.env.TECHNICIAN_PASSCODE?.trim();
  const { isConfigured: supabaseConfigured } = getSupabaseServerConfig();

  return {
    adminConfigured: Boolean(envAdminPasscode || store.adminPasswordHash),
    technicianConfigured: Boolean(envTechPasscode || store.technicianPasswordHash),
    supabaseConfigured,
    adminEmailHint:
      process.env.ADMIN_EMAIL?.trim() ||
      store.adminEmail ||
      'admin@ggear.com.kh',
  };
}

export function claimInitialCredentials(params: {
  role: AuthRole;
  adminEmail?: string;
  password: string;
}): { ok: boolean; error?: string; status?: number } {
  const store = getAuthStore();
  const cleanPwd = params.password.trim();

  if (cleanPwd.length < 8 || cleanPwd.length > 128) {
    return {
      ok: false,
      status: 400,
      error:
        'ពាក្យសម្ងាត់ត្រូវមានយ៉ាងតិច ៨ តួអក្សរ (Password must be at least 8 characters).',
    };
  }

  if (params.role === 'admin') {
    if (process.env.ADMIN_PASSCODE?.trim() || store.adminPasswordHash) {
      return {
        ok: false,
        status: 409,
        error:
          'គណនីអ្នកគ្រប់គ្រងត្រូវបានកំណត់រួចហើយ (Admin credentials are already configured).',
      };
    }
    const cleanEmail = (params.adminEmail || 'admin@ggear.com.kh').trim().toLowerCase();
    if (!cleanEmail || cleanEmail.length > 120) {
      return {
        ok: false,
        status: 400,
        error: 'សូមបញ្ចូលអ៊ីមែលអ្នកគ្រប់គ្រងឱ្យបានត្រឹមត្រូវ (Valid admin email required).',
      };
    }
    store.adminEmail = cleanEmail;
    store.adminPasswordHash = hashPassword(cleanPwd);
    return { ok: true };
  }

  if (process.env.TECHNICIAN_PASSCODE?.trim() || store.technicianPasswordHash) {
    return {
      ok: false,
      status: 409,
      error:
        'ពាក្យសម្ងាត់ជាងបច្ចេកទេសត្រូវបានកំណត់រួចហើយ (Technician credentials are already configured).',
    };
  }
  store.technicianPasswordHash = hashPassword(cleanPwd);
  return { ok: true };
}

// ============================================================================
// Signed Session Token & Cookie Helpers
// ============================================================================

interface SignedSessionPayload {
  role: AuthRole;
  technicianId?: string;
  email?: string;
  displayName: string;
  iat: number;
  exp: number;
}

export function signSessionToken(session: AuthSession): string {
  const now = Math.floor(Date.now() / 1000);
  const payload: SignedSessionPayload = {
    role: session.role,
    technicianId: session.technicianId,
    email: session.email,
    displayName: session.displayName,
    iat: now,
    exp: now + SESSION_TTL_SECONDS,
  };
  const encodedPayload = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const signature = crypto
    .createHmac('sha256', getSigningSecret())
    .update(encodedPayload)
    .digest('base64url');
  return `${encodedPayload}.${signature}`;
}

export function verifySessionToken(token: string | null | undefined): AuthSession | null {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encodedPayload, signature] = parts;
  if (!encodedPayload || !signature) return null;

  try {
    const expectedSig = crypto
      .createHmac('sha256', getSigningSecret())
      .update(encodedPayload)
      .digest('base64url');

    const sigBuf = Buffer.from(signature);
    const expectedBuf = Buffer.from(expectedSig);
    if (sigBuf.length !== expectedBuf.length) return null;
    if (!crypto.timingSafeEqual(sigBuf, expectedBuf)) return null;

    const parsed = JSON.parse(
      Buffer.from(encodedPayload, 'base64url').toString('utf8')
    ) as Partial<SignedSessionPayload>;

    if (
      !parsed ||
      (parsed.role !== 'technician' && parsed.role !== 'admin') ||
      typeof parsed.displayName !== 'string' ||
      typeof parsed.exp !== 'number'
    ) {
      return null;
    }

    const now = Math.floor(Date.now() / 1000);
    if (parsed.exp <= now) return null;

    return {
      role: parsed.role,
      technicianId:
        typeof parsed.technicianId === 'string' ? parsed.technicianId : undefined,
      email: typeof parsed.email === 'string' ? parsed.email : undefined,
      displayName: parsed.displayName,
    };
  } catch {
    return null;
  }
}

export function readSessionFromRequest(req: NextRequest): AuthSession | null {
  const authHeader = req.headers.get('authorization');
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const bearerToken = authHeader.slice(7).trim();
    const verified = verifySessionToken(bearerToken);
    if (verified) return verified;
  }
  const cookieToken = req.cookies.get(SESSION_COOKIE_NAME)?.value;
  return verifySessionToken(cookieToken);
}

function isHttpsRequest(req?: NextRequest): boolean {
  if (!req) return true;
  const forwardedProto = req.headers.get('x-forwarded-proto');
  if (forwardedProto) {
    return forwardedProto.split(',')[0]?.trim().toLowerCase() === 'https';
  }
  return req.nextUrl?.protocol === 'https:';
}

export function attachSessionCookie(
  res: NextResponse,
  token: string,
  req?: NextRequest
): void {
  const cookieAttrs = isHttpsRequest(req)
    ? 'HttpOnly; Secure; SameSite=None; Partitioned; Path=/'
    : 'HttpOnly; SameSite=Lax; Path=/';
  res.headers.append(
    'Set-Cookie',
    `${SESSION_COOKIE_NAME}=${token}; ${cookieAttrs}; Max-Age=${SESSION_TTL_SECONDS}`
  );
}

export function clearSessionCookie(res: NextResponse, req?: NextRequest): void {
  const cookieAttrs = isHttpsRequest(req)
    ? 'HttpOnly; Secure; SameSite=None; Partitioned; Path=/'
    : 'HttpOnly; SameSite=Lax; Path=/';
  res.headers.append(
    'Set-Cookie',
    `${SESSION_COOKIE_NAME}=; ${cookieAttrs}; Max-Age=0`
  );
}

export function verifyCsrfOrigin(req: NextRequest): boolean {
  const requestedWith = req.headers.get('x-requested-with');
  if (requestedWith === 'XMLHttpRequest' || requestedWith === 'LGMasterClub') {
    return true;
  }

  const origin = req.headers.get('origin');
  const host =
    req.headers.get('x-forwarded-host') || req.headers.get('host');

  if (!origin || !host) {
    return false;
  }

  try {
    const originHost = new URL(origin).host;
    return originHost === host;
  } catch {
    return false;
  }
}

// ============================================================================
// Credential Verification (Supabase Auth / technicians table / Configured Env)
// ============================================================================

interface SupabaseTechnicianRow {
  id?: string;
  phone?: string;
  username?: string;
  email?: string;
  display_name?: string;
  name?: string;
  password_hash?: string;
  password?: string;
  passcode?: string;
  role?: string;
}

function normalizePhoneOrId(value: string): string {
  return value.trim().toLowerCase().replace(/[\s-]+/g, '');
}

async function findSupabaseTechnician(
  supabase: SupabaseClient,
  identifier: string
): Promise<SupabaseTechnicianRow | null> {
  const trimmed = identifier.trim();
  const compact = trimmed.replace(/\s+/g, '');

  const lookups: Array<{ column: string; value: string }> = [
    { column: 'id', value: trimmed },
    { column: 'phone', value: trimmed },
    { column: 'username', value: trimmed.toLowerCase() },
  ];

  if (compact !== trimmed) {
    lookups.push({ column: 'phone', value: compact });
  }
  if (trimmed.includes('@')) {
    lookups.push({ column: 'email', value: trimmed.toLowerCase() });
  }

  for (const lookup of lookups) {
    try {
      const { data, error } = await supabase
        .from('technicians')
        .select('*')
        .eq(lookup.column, lookup.value)
        .limit(1);

      if (!error && Array.isArray(data) && data.length > 0) {
        return data[0] as SupabaseTechnicianRow;
      }
    } catch {
      // Table or column may not exist yet in the target Supabase project
    }
  }

  return null;
}

function verifyConfiguredTechnicianPasscode(password: string): {
  configured: boolean;
  valid: boolean;
} {
  const envPasscode = process.env.TECHNICIAN_PASSCODE?.trim();
  if (envPasscode) {
    return {
      configured: true,
      valid: safeCompareSecret(password, envPasscode),
    };
  }
  const store = getAuthStore();
  if (store.technicianPasswordHash) {
    return {
      configured: true,
      valid: verifyPasswordHash(password, store.technicianPasswordHash),
    };
  }
  return { configured: false, valid: false };
}

function verifyConfiguredAdminPasscode(password: string): {
  configured: boolean;
  valid: boolean;
} {
  const envPasscode = process.env.ADMIN_PASSCODE?.trim();
  if (envPasscode) {
    return {
      configured: true,
      valid: safeCompareSecret(password, envPasscode),
    };
  }
  const store = getAuthStore();
  if (store.adminPasswordHash) {
    return {
      configured: true,
      valid: verifyPasswordHash(password, store.adminPasswordHash),
    };
  }
  return { configured: false, valid: false };
}

export interface CredentialVerifyResult {
  ok: boolean;
  session?: AuthSession;
  authProvider?: 'supabase' | 'configured';
  error?: string;
  setupRequired?: boolean;
  approvalStatus?: 'pending' | 'approved' | 'rejected' | 'active';
  canSetPassword?: boolean;
  rejectionReason?: string;
  email?: string;
}

export async function verifyTechnicianCredentials(
  identifier: string,
  password: string
): Promise<CredentialVerifyResult> {
  const cleanId = identifier.trim();
  const cleanPwd = password;

  if (!cleanId || !cleanPwd.trim()) {
    return {
      ok: false,
      error:
        'សូមបញ្ចូលលេខទូរស័ព្ទ/លេខសម្គាល់ជាង និង ពាក្យសម្ងាត់ (Phone/Technician ID and password are required).',
    };
  }

  const invalidError =
    'លេខទូរស័ព្ទ/លេខសម្គាល់ជាង ឬ ពាក្យសម្ងាត់មិនត្រឹមត្រូវទេ (Invalid phone/ID or password).';

  const supabase = createServerSupabaseClient();

  // 0. Check user_registrations / pending approval state first so unapproved users are always blocked
  if (supabase) {
    try {
      const compactDigits = cleanId.replace(/\D/g, '');
      const candidates = [cleanId];
      if (compactDigits.length >= 8 && compactDigits !== cleanId) {
        candidates.push(compactDigits);
      }

      for (const candidate of candidates) {
        const regRpc = await supabase.rpc('check_registration_status', {
          p_identifier: candidate,
        });
        if (!regRpc.error && Array.isArray(regRpc.data) && regRpc.data.length > 0) {
          const reg = regRpc.data[0] as {
            id?: string;
            technician_id?: string;
            email?: string;
            full_name?: string;
            status?: string;
            password_set?: boolean;
            can_set_password?: boolean;
            rejection_reason?: string;
          };
          if (reg.status === 'pending') {
            return {
              ok: false,
              approvalStatus: 'pending',
              email: reg.email,
              error:
                'គណនីរបស់អ្នកបានចុះឈ្មោះរួចរាល់ កំពុងរង់ចាំការពិនិត្យ និងអនុម័តពី Admin (Pending Admin Approval).',
            };
          }
          if (reg.status === 'rejected') {
            return {
              ok: false,
              approvalStatus: 'rejected',
              rejectionReason: reg.rejection_reason,
              email: reg.email,
              error: reg.rejection_reason
                ? `គណនីរបស់អ្នកត្រូវបានបដិសេធដោយ Admin៖ ${reg.rejection_reason}`
                : 'គណនីរបស់អ្នកត្រូវបានបដិសេធដោយ Admin (Registration Rejected).',
            };
          }
          if (reg.status === 'approved' && !reg.password_set) {
            return {
              ok: false,
              approvalStatus: 'approved',
              canSetPassword: true,
              email: reg.email,
              error:
                'គណនីរបស់អ្នកត្រូវបានអនុម័តរួចរាល់! សូមបង្កើតពាក្យសម្ងាត់ថ្មីជាមុនសិន (Account approved — please create your password).',
            };
          }
          break;
        }
      }
    } catch {
      // RPC may not exist prior to migration; continue checks below
    }
  }

  // 0b. Check server fallback registration store if migration hasn't been applied yet
  const fallbackStore = (
    globalThis as typeof globalThis & {
      __lgMasterClubRegistrations?: Map<
        string,
        {
          id: string;
          technicianId?: string;
          fullName: string;
          email: string;
          phone: string;
          telegramUsername?: string;
          status: 'pending' | 'approved' | 'rejected' | 'active';
          passwordSet: boolean;
          canSetPassword: boolean;
          rejectionReason?: string;
          passwordHash?: string;
        }
      >;
    }
  ).__lgMasterClubRegistrations;

  if (fallbackStore) {
    const cleanLower = cleanId.toLowerCase();
    const cleanDigits = cleanId.replace(/\D/g, '');
    const cleanUser = cleanId.trim().replace(/^@/, '').toLowerCase();

    for (const reg of fallbackStore.values()) {
      const regDigits = reg.phone.replace(/\D/g, '');
      const regUser = reg.telegramUsername?.replace(/^@/, '').toLowerCase();
      if (
        reg.email.toLowerCase() === cleanLower ||
        reg.phone === cleanId ||
        (cleanDigits.length >= 8 && regDigits === cleanDigits) ||
        (cleanUser && regUser === cleanUser) ||
        reg.id === cleanId
      ) {
        if (reg.status === 'pending') {
          return {
            ok: false,
            approvalStatus: 'pending',
            email: reg.email,
            error:
              'គណនីរបស់អ្នកបានចុះឈ្មោះរួចរាល់ កំពុងរង់ចាំការពិនិត្យ និងអនុម័តពី Admin (Pending Admin Approval).',
          };
        }
        if (reg.status === 'rejected') {
          return {
            ok: false,
            approvalStatus: 'rejected',
            rejectionReason: reg.rejectionReason,
            email: reg.email,
            error: reg.rejectionReason
              ? `គណនីរបស់អ្នកត្រូវបានបដិសេធដោយ Admin៖ ${reg.rejectionReason}`
              : 'គណនីរបស់អ្នកត្រូវបានបដិសេធដោយ Admin (Registration Rejected).',
          };
        }
        if (reg.status === 'approved' && !reg.passwordSet) {
          return {
            ok: false,
            approvalStatus: 'approved',
            canSetPassword: true,
            email: reg.email,
            error:
              'គណនីរបស់អ្នកត្រូវបានអនុម័តរួចរាល់! សូមបង្កើតពាក្យសម្ងាត់ថ្មីជាមុនសិន (Account approved — please create your password).',
          };
        }
        if ((reg.status === 'active' || reg.passwordSet) && reg.passwordHash) {
          if (verifyPasswordHash(cleanPwd, reg.passwordHash)) {
            return {
              ok: true,
              session: {
                role: 'technician',
                technicianId: reg.technicianId ?? reg.id,
                email: reg.email,
                displayName: reg.fullName,
              },
            };
          }
          return { ok: false, error: invalidError };
        }
      }
    }
  }

  // 1. Check Supabase Auth + Supabase technicians table when configured
  if (supabase) {
    // 1a. Direct Supabase Auth sign-in when identifier is an email
    if (cleanId.includes('@')) {
      try {
        const { data, error } = await supabase.auth.signInWithPassword({
          email: cleanId,
          password: cleanPwd,
        });
        if (!error && data.user) {
          const emailPrefix = cleanId.split('@')[0]?.toLowerCase() ?? '';
          const matchedRow = await findSupabaseTechnician(supabase, cleanId);
          const matchedStatus = String(
            (matchedRow as { status?: string } | null)?.status ?? 'active'
          ).toLowerCase();
          if (matchedStatus === 'pending') {
            return {
              ok: false,
              approvalStatus: 'pending',
              error:
                'គណនីរបស់អ្នកកំពុងរង់ចាំការពិនិត្យ និងអនុម័តពី Admin (Pending Admin Approval).',
            };
          }
          if (matchedStatus === 'rejected') {
            return {
              ok: false,
              approvalStatus: 'rejected',
              error:
                'គណនីរបស់អ្នកត្រូវបានបដិសេធដោយ Admin (Account Rejected).',
            };
          }
          const localMatch = DEFAULT_TECHNICIANS.find(
            (t) =>
              t.username?.toLowerCase() === emailPrefix ||
              t.id.toLowerCase() === matchedRow?.id?.toLowerCase()
          );

          return {
            ok: true,
            authProvider: 'supabase',
            session: {
              role: 'technician',
              technicianId:
                matchedRow?.id ?? localMatch?.id ?? data.user.id,
              email: data.user.email ?? cleanId,
              displayName:
                matchedRow?.display_name ||
                matchedRow?.name ||
                (typeof data.user.user_metadata?.display_name === 'string'
                  ? data.user.user_metadata.display_name
                  : null) ||
                localMatch?.displayName ||
                emailPrefix ||
                'Technician',
            },
          };
        }
      } catch {
        // Continue to Supabase table / configured accounts check
      }
    }

    // 1b. Query Supabase technicians table by phone / id / username
    const supaRow = await findSupabaseTechnician(supabase, cleanId);
    if (supaRow) {
      const supaTyped = supaRow as {
        status?: string;
        password_set?: boolean;
        can_set_password?: boolean;
        rejection_reason?: string;
      };
      const supaStatus = String(supaTyped.status ?? 'active').toLowerCase();
      if (supaStatus === 'pending') {
        return {
          ok: false,
          approvalStatus: 'pending',
          email: supaRow.email,
          error:
            'គណនីរបស់អ្នកបានចុះឈ្មោះរួចរាល់ កំពុងរង់ចាំការពិនិត្យ និងអនុម័តពី Admin (Pending Admin Approval).',
        };
      }
      if (supaStatus === 'rejected') {
        return {
          ok: false,
          approvalStatus: 'rejected',
          rejectionReason: supaTyped.rejection_reason,
          email: supaRow.email,
          error:
            'គណនីរបស់អ្នកត្រូវបានបដិសេធដោយ Admin (Registration Rejected).',
        };
      }
      const hasStoredPassword =
        (typeof supaRow.password_hash === 'string' &&
          supaRow.password_hash.length > 0) ||
        (typeof supaRow.password === 'string' && supaRow.password.length > 0);

      const isPreSeededTech = DEFAULT_TECHNICIANS.some(
        (t) =>
          t.id === supaRow.id ||
          (supaRow.phone &&
            normalizePhoneOrId(t.phone) === normalizePhoneOrId(supaRow.phone))
      );
      const needsPasswordSetup =
        supaStatus === 'approved' &&
        !hasStoredPassword &&
        (supaTyped.password_set === false ||
          (supaTyped.password_set === undefined && !isPreSeededTech));

      if (needsPasswordSetup) {
        return {
          ok: false,
          approvalStatus: 'approved',
          canSetPassword: true,
          email: supaRow.email,
          error:
            'គណនីរបស់អ្នកត្រូវបានអនុម័តរួចរាល់! សូមបង្កើតពាក្យសម្ងាត់ថ្មីជាមុនសិន (Account approved — please create your password).',
        };
      }
      // If row links to an email in Supabase Auth, verify password via Supabase Auth
      if (supaRow.email) {
        try {
          const { data, error } = await supabase.auth.signInWithPassword({
            email: supaRow.email,
            password: cleanPwd,
          });
          if (!error && data.user) {
            return {
              ok: true,
              session: {
                role: 'technician',
                technicianId: supaRow.id ?? data.user.id,
                email: supaRow.email,
                displayName:
                  supaRow.display_name ||
                  supaRow.name ||
                  supaRow.username ||
                  'Technician',
              },
            };
          }
        } catch {
          // Check row hash/passcode below
        }
      }

      if (typeof supaRow.password_hash === 'string' && supaRow.password_hash.length > 0) {
        if (verifyPasswordHash(cleanPwd, supaRow.password_hash)) {
          return {
            ok: true,
            session: {
              role: 'technician',
              technicianId: supaRow.id ?? cleanId,
              email: supaRow.email,
              displayName:
                supaRow.display_name ||
                supaRow.name ||
                supaRow.username ||
                'Technician',
            },
          };
        }
        return { ok: false, error: invalidError };
      }

      const storedSecret =
        typeof supaRow.password === 'string' && supaRow.password.length > 0
          ? supaRow.password
          : typeof supaRow.passcode === 'string' && supaRow.passcode.length > 0
            ? supaRow.passcode
            : null;

      if (storedSecret !== null) {
        const matchesSecret = storedSecret.startsWith('scrypt:')
          ? verifyPasswordHash(cleanPwd, storedSecret)
          : safeCompareSecret(cleanPwd, storedSecret);
        if (matchesSecret) {
          return {
            ok: true,
            session: {
              role: 'technician',
              technicianId: supaRow.id ?? cleanId,
              email: supaRow.email,
              displayName:
                supaRow.display_name ||
                supaRow.name ||
                supaRow.username ||
                'Technician',
            },
          };
        }
        return { ok: false, error: invalidError };
      }

      // Row exists in Supabase without password column: verify configured server passcode
      const check = verifyConfiguredTechnicianPasscode(cleanPwd);
      if (!check.configured) {
        return {
          ok: false,
          setupRequired: true,
          error:
            'មិនទាន់បានកំណត់ពាក្យសម្ងាត់ជាងនៅលើប្រព័ន្ធទេ។ សូមកំណត់ពាក្យសម្ងាត់ដំបូង (Technician passcode is not configured yet).',
        };
      }
      if (!check.valid) {
        return { ok: false, error: invalidError };
      }

      return {
        ok: true,
        session: {
          role: 'technician',
          technicianId: supaRow.id ?? cleanId,
          email: supaRow.email,
          displayName:
            supaRow.display_name ||
            supaRow.name ||
            supaRow.username ||
            'Technician',
        },
      };
    }
  }

  // 2. Strict match against configured club technicians directory
  const normalizedInput = normalizePhoneOrId(cleanId);
  const matchedTech = DEFAULT_TECHNICIANS.find(
    (tech) =>
      normalizePhoneOrId(tech.phone) === normalizedInput ||
      tech.id.toLowerCase() === cleanId.toLowerCase() ||
      (tech.username && tech.username.toLowerCase() === cleanId.toLowerCase())
  );

  if (!matchedTech) {
    return { ok: false, error: invalidError };
  }

  const passcodeCheck = verifyConfiguredTechnicianPasscode(cleanPwd);
  if (!passcodeCheck.configured) {
    return {
      ok: false,
      setupRequired: true,
      error:
        'មិនទាន់បានកំណត់ពាក្យសម្ងាត់សម្រាប់គណនីជាងទេ។ សូមកំណត់ពាក្យសម្ងាត់ដំបូងខាងក្រោម (Technician password not configured yet — complete first-time setup below).',
    };
  }

  if (!passcodeCheck.valid) {
    return { ok: false, error: invalidError };
  }

  return {
    ok: true,
    session: {
      role: 'technician',
      technicianId: matchedTech.id,
      displayName: matchedTech.displayName,
    },
  };
}

export async function verifyAdminCredentials(
  emailOrUsername: string,
  password: string
): Promise<CredentialVerifyResult> {
  const cleanUser = emailOrUsername.trim();
  const cleanPwd = password;

  if (!cleanUser || !cleanPwd.trim()) {
    return {
      ok: false,
      error:
        'សូមបញ្ចូលអ៊ីមែល/ឈ្មោះអ្នកគ្រប់គ្រង និង ពាក្យសម្ងាត់ (Email/username and password are required).',
    };
  }

  const invalidError =
    'អ៊ីមែល/ឈ្មោះអ្នកគ្រប់គ្រង ឬ ពាក្យសម្ងាត់មិនត្រឹមត្រូវទេ (Invalid email/username or password).';

  const supabase = createServerSupabaseClient();

  // 1. Check Supabase Auth when configured and input is email-formatted
  if (supabase && cleanUser.includes('@')) {
    try {
      const { data, error } = await supabase.auth.signInWithPassword({
        email: cleanUser,
        password: cleanPwd,
      });

      if (!error && data.user) {
        const appRole = data.user.app_metadata?.role;
        const userRole = data.user.user_metadata?.role;
        if (appRole === 'technician' || userRole === 'technician') {
          return {
            ok: false,
            error:
              'គណនីនេះមិនមានសិទ្ធិជាអ្នកគ្រប់គ្រងទេ (This account does not have admin privileges).',
          };
        }

        return {
          ok: true,
          authProvider: 'supabase',
          session: {
            role: 'admin',
            email: data.user.email ?? cleanUser,
            displayName:
              (typeof data.user.user_metadata?.display_name === 'string'
                ? data.user.user_metadata.display_name
                : null) || 'GGear Admin',
          },
        };
      }
    } catch {
      // Fall through to server-configured admin account check
    }
  }

  // 2. Check server-configured Admin account (ADMIN_EMAIL + ADMIN_PASSCODE or claimed hash)
  const store = getAuthStore();
  const allowedAdminIds = new Set<string>();
  const envAdminEmail = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  if (envAdminEmail) {
    allowedAdminIds.add(envAdminEmail);
    if (envAdminEmail.includes('@')) {
      allowedAdminIds.add(envAdminEmail.split('@')[0]);
    }
  } else if (store.adminEmail) {
    allowedAdminIds.add(store.adminEmail.toLowerCase());
    if (store.adminEmail.includes('@')) {
      allowedAdminIds.add(store.adminEmail.toLowerCase().split('@')[0]);
    }
  } else {
    DEFAULT_ADMIN_IDENTIFIERS.forEach((id) => allowedAdminIds.add(id));
  }

  const normalizedUser = cleanUser.toLowerCase();
  const isMatchingAdminId = allowedAdminIds.has(normalizedUser);
  const passcodeCheck = verifyConfiguredAdminPasscode(cleanPwd);

  if (!passcodeCheck.configured) {
    return {
      ok: false,
      setupRequired: true,
      error:
        'មិនទាន់បានកំណត់ពាក្យសម្ងាត់អ្នកគ្រប់គ្រងទេ។ សូមកំណត់ពាក្យសម្ងាត់ដំបូងខាងក្រោម (Admin password not configured yet — complete first-time setup below).',
    };
  }

  if (!isMatchingAdminId || !passcodeCheck.valid) {
    return { ok: false, error: invalidError };
  }

  return {
    ok: true,
    session: {
      role: 'admin',
      email: envAdminEmail || store.adminEmail || cleanUser,
      displayName: 'GGear Admin',
    },
  };
}
