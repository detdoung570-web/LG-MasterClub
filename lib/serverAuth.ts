import crypto from 'crypto';
import type { SupabaseClient, User } from '@supabase/supabase-js';
import type { NextRequest, NextResponse } from 'next/server';
import { DEFAULT_TECHNICIANS } from '@/lib/clubData';
import {
  ensureTechnicianForRegistration,
  findRegistrationInternalByIdentifier,
} from '@/lib/serverRegistrations';
import {
  createServerSupabaseClient,
  getSupabaseServerConfig,
  hashPassword,
  safeCompareSecret,
  verifyPasswordHash,
} from '@/lib/serverSupabase';
import type { AuthRole, AuthSession } from '@/types/club';

export {
  createServerSupabaseClient,
  getSupabaseServerConfig,
  hashPassword,
  safeCompareSecret,
  verifyPasswordHash,
};

export const SESSION_COOKIE_NAME = 'lg_club_session';
const SESSION_TTL_SECONDS = 60 * 60 * 24 * 30; // 30 days persistent Mini App session
const DEFAULT_ADMIN_IDENTIFIERS = ['e.g.kai@deo.com', 'admin'];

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
      'e.g.kai@deo.com',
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
    const cleanEmail = (params.adminEmail || 'e.g.kai@deo.com').trim().toLowerCase();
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
  phone?: string;
  telegramId?: string;
  email?: string;
  displayName: string;
  photoUrl?: string;
  iat: number;
  exp: number;
}

export function signSessionToken(session: AuthSession): string {
  const now = Math.floor(Date.now() / 1000);
  const payload: SignedSessionPayload = {
    role: session.role,
    technicianId: session.technicianId,
    phone: session.phone,
    telegramId: session.telegramId,
    email: session.email,
    displayName: session.displayName,
    photoUrl: session.photoUrl,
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
      phone: typeof parsed.phone === 'string' ? parsed.phone : undefined,
      telegramId:
        typeof parsed.telegramId === 'string' ? parsed.telegramId : undefined,
      email: typeof parsed.email === 'string' ? parsed.email : undefined,
      displayName: parsed.displayName,
      photoUrl:
        typeof parsed.photoUrl === 'string' && parsed.photoUrl.trim()
          ? parsed.photoUrl.trim()
          : undefined,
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

export interface ResolvedRequestSession {
  session: AuthSession | null;
  supabaseAccessToken?: string;
  hasValidHmacCookie: boolean;
  hasValidHmacBearer: boolean;
}

async function resolveSupabaseAuthUserSession(
  supabase: SupabaseClient,
  user: User
): Promise<AuthSession | null> {
  const email = (user.email ?? '').trim().toLowerCase();
  const appRole =
    typeof user.app_metadata?.role === 'string'
      ? user.app_metadata.role.trim().toLowerCase()
      : '';
  const userRole =
    typeof user.user_metadata?.role === 'string'
      ? user.user_metadata.role.trim().toLowerCase()
      : '';

  const store = getAuthStore();
  const configuredAdminEmail = (
    process.env.ADMIN_EMAIL?.trim() ||
    store.adminEmail ||
    ''
  )
    .trim()
    .toLowerCase();

  let matchedTech: SupabaseTechnicianRow | null = null;
  try {
    const byAuthRes = await supabase
      .from('technicians')
      .select('*')
      .eq('auth_user_id', user.id)
      .limit(1);
    if (
      !byAuthRes.error &&
      Array.isArray(byAuthRes.data) &&
      byAuthRes.data.length > 0
    ) {
      matchedTech = byAuthRes.data[0] as SupabaseTechnicianRow;
    }
  } catch {
    // auth_user_id column may not exist in older schemas
  }

  if (!matchedTech && email) {
    matchedTech = await findSupabaseTechnician(supabase, email);
  }

  const isExplicitAdmin = appRole === 'admin';
  const isExplicitTechnician =
    appRole === 'technician' || userRole === 'technician';
  const isAdminByEmail =
    !isExplicitTechnician &&
    Boolean(email) &&
    ((configuredAdminEmail && email === configuredAdminEmail) ||
      email === 'e.g.kai@deo.com' ||
      (email.startsWith('admin@') && !matchedTech));

  if (isExplicitAdmin || isAdminByEmail) {
    const metaDisplayName =
      typeof user.user_metadata?.display_name === 'string'
        ? user.user_metadata.display_name.trim()
        : '';
    return {
      role: 'admin',
      email: user.email ?? undefined,
      displayName:
        metaDisplayName || user.email?.split('@')[0] || 'GGear Admin',
    };
  }

  if (matchedTech) {
    const techStatus = String(matchedTech.status ?? 'active').toLowerCase();
    if (techStatus !== 'active' && techStatus !== 'approved') {
      return null;
    }
    const resolvedPhoto = await resolveTechnicianPhotoUrl(
      supabase,
      matchedTech.id ?? user.id,
      matchedTech.photo_url
    );
    return {
      role: 'technician',
      technicianId: matchedTech.id ?? user.id,
      phone: matchedTech.phone || undefined,
      telegramId: extractTelegramIdString(matchedTech.telegram_id),
      email: matchedTech.email || user.email || undefined,
      displayName:
        matchedTech.display_name ||
        matchedTech.name ||
        matchedTech.username ||
        user.email?.split('@')[0] ||
        'Technician',
      photoUrl: resolvedPhoto,
    };
  }

  return {
    role: 'technician',
    technicianId: user.id,
    email: user.email ?? undefined,
    displayName:
      (typeof user.user_metadata?.display_name === 'string'
        ? user.user_metadata.display_name.trim()
        : '') ||
      user.email?.split('@')[0] ||
      'Technician',
  };
}

export async function resolveSessionFromRequest(
  req: NextRequest
): Promise<ResolvedRequestSession> {
  const authHeader = req.headers.get('authorization');
  const bearerToken =
    authHeader && authHeader.startsWith('Bearer ')
      ? authHeader.slice(7).trim()
      : '';
  const cookieToken = req.cookies.get(SESSION_COOKIE_NAME)?.value;

  const hmacBearer = bearerToken ? verifySessionToken(bearerToken) : null;
  const hmacCookie = cookieToken ? verifySessionToken(cookieToken) : null;

  if (hmacBearer || hmacCookie) {
    const activeSession = hmacBearer || hmacCookie;
    const forwardedSupaJwt =
      req.headers.get('x-supabase-access-token')?.trim() ||
      (bearerToken && bearerToken.split('.').length === 3 ? bearerToken : '');
    let verifiedSupabaseAccessToken: string | undefined;

    if (forwardedSupaJwt && forwardedSupaJwt.split('.').length === 3) {
      const supabase = createServerSupabaseClient();
      if (supabase) {
        try {
          const { data, error } = await supabase.auth.getUser(forwardedSupaJwt);
          if (!error && data?.user) {
            const mappedSupaSession = await resolveSupabaseAuthUserSession(
              supabase,
              data.user
            );
            if (
              mappedSupaSession &&
              mappedSupaSession.role === activeSession?.role
            ) {
              verifiedSupabaseAccessToken = forwardedSupaJwt;
            }
          }
        } catch {
          // Ignore invalid/expired forwarded Supabase JWT
        }
      }
    }

    return {
      session: activeSession,
      supabaseAccessToken: verifiedSupabaseAccessToken,
      hasValidHmacCookie: Boolean(hmacCookie),
      hasValidHmacBearer: Boolean(hmacBearer),
    };
  }

  if (bearerToken && bearerToken.split('.').length === 3) {
    const supabase = createServerSupabaseClient();
    if (supabase) {
      try {
        const { data, error } = await supabase.auth.getUser(bearerToken);
        if (!error && data?.user) {
          const mappedSession = await resolveSupabaseAuthUserSession(
            supabase,
            data.user
          );
          if (mappedSession) {
            return {
              session: mappedSession,
              supabaseAccessToken: bearerToken,
              hasValidHmacCookie: false,
              hasValidHmacBearer: false,
            };
          }
        }
      } catch {
        // Fall through to unauthenticated
      }
    }
  }

  return {
    session: null,
    hasValidHmacCookie: false,
    hasValidHmacBearer: false,
  };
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
  telegram_id?: string | number | null;
  display_name?: string;
  name?: string;
  photo_url?: string | null;
  avatar_url?: string | null;
  password_hash?: string;
  password?: string;
  passcode?: string;
  role?: string;
  status?: string | null;
  tier_name?: string | null;
  points?: number | string | null;
}

async function resolveTechnicianPhotoUrl(
  supabase: SupabaseClient,
  technicianId?: string | null,
  rowPhotoUrl?: string | null,
  existingSessionPhotoUrl?: string
): Promise<string | undefined> {
  const direct = typeof rowPhotoUrl === 'string' ? rowPhotoUrl.trim() : '';
  if (direct) return direct;

  if (existingSessionPhotoUrl && existingSessionPhotoUrl.trim()) {
    return existingSessionPhotoUrl.trim();
  }

  const safeId = (technicianId ?? '').trim().replace(/[^a-zA-Z0-9_-]/g, '');
  if (!safeId) return undefined;

  for (const bucket of ['cleaning-references', 'avatars', 'rewards'] as const) {
    try {
      const { data, error } = await supabase.storage
        .from(bucket)
        .list(`avatars/${safeId}`, {
          limit: 1,
          sortBy: { column: 'created_at', order: 'desc' },
        });
      if (!error && Array.isArray(data) && data.length > 0) {
        const sorted = [...data]
          .filter((item) => item && typeof item.name === 'string' && !item.name.startsWith('.'))
          .sort((a, b) => b.name.localeCompare(a.name));
        const latest = sorted[0];
        if (latest?.name) {
          const objectPath = `avatars/${safeId}/${latest.name}`;
          const { data: pub } = supabase.storage
            .from(bucket)
            .getPublicUrl(objectPath);
          if (pub?.publicUrl) {
            const version = encodeURIComponent(
              latest.updated_at || latest.created_at || latest.name
            );
            return `${pub.publicUrl}?v=${version}`;
          }
        }
      }
    } catch {
      // Try next bucket
    }
  }

  return undefined;
}

function normalizePhoneOrId(value: string): string {
  return value.trim().toLowerCase().replace(/[\s-]+/g, '');
}

function isUuidString(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
    value.trim()
  );
}

export function sanitizeTelegramId(raw: unknown): string | null {
  if (raw === null || raw === undefined) return null;
  const trimmed = String(raw).trim();
  if (!trimmed || trimmed === '0' || trimmed.startsWith('-')) return null;
  if (!/^[0-9A-Za-z_]{1,64}$/.test(trimmed)) return null;
  return trimmed;
}

function extractTelegramIdString(raw: unknown): string | undefined {
  return sanitizeTelegramId(raw) ?? undefined;
}

async function clearConflictingTelegramId(
  supabase: SupabaseClient,
  technicianId: string,
  tgId: string
): Promise<void> {
  const clearNullRes = await supabase
    .from('technicians')
    .update({ telegram_id: null })
    .eq('telegram_id', tgId)
    .neq('id', technicianId);

  if (!clearNullRes.error) {
    return;
  }

  // Fallback when telegram_id column is NOT NULL: reassign conflicting rows to unique negative placeholders
  const existingConflict = await supabase
    .from('technicians')
    .select('id')
    .eq('telegram_id', tgId)
    .neq('id', technicianId);

  if (!existingConflict.error && Array.isArray(existingConflict.data)) {
    for (const conflictRow of existingConflict.data) {
      const conflictId = String((conflictRow as { id?: string }).id ?? '');
      if (!conflictId) continue;
      const placeholder = `-${Date.now().toString().slice(-8)}${Math.floor(10 + Math.random() * 89)}`;
      await supabase
        .from('technicians')
        .update({ telegram_id: placeholder })
        .eq('id', conflictId);
    }
  }
}

export async function linkTelegramIdToTechnician(
  supabase: SupabaseClient,
  technicianId: string,
  rawTelegramId: unknown
): Promise<string | undefined> {
  const tgId = sanitizeTelegramId(rawTelegramId);
  if (!tgId || !technicianId || !isUuidString(technicianId)) {
    return undefined;
  }

  try {
    await clearConflictingTelegramId(supabase, technicianId, tgId);

    const firstUpd = await supabase
      .from('technicians')
      .update({ telegram_id: tgId })
      .eq('id', technicianId);

    if (!firstUpd.error) {
      return tgId;
    }

    const msg = firstUpd.error.message.toLowerCase();
    if (msg.includes('duplicate') || msg.includes('23505') || msg.includes('telegram_id')) {
      await clearConflictingTelegramId(supabase, technicianId, tgId);
      const retryUpd = await supabase
        .from('technicians')
        .update({ telegram_id: tgId })
        .eq('id', technicianId);
      if (!retryUpd.error) {
        return tgId;
      }
    }
  } catch {
    // Non-fatal: do not block login if telegram_id schema differs
  }

  return undefined;
}

export async function enrichAndLinkTechnicianSession(
  session: AuthSession,
  rawTelegramId?: unknown
): Promise<AuthSession> {
  if (session.role !== 'technician') return session;

  const supabase = createServerSupabaseClient();
  if (!supabase || !session.technicianId) {
    return session;
  }

  let nextSession: AuthSession = { ...session };

  if (isUuidString(session.technicianId)) {
    try {
      const { data, error } = await supabase
        .from('technicians')
        .select('*')
        .eq('id', session.technicianId)
        .limit(1);
      if (!error && Array.isArray(data) && data.length > 0) {
        const row = data[0] as SupabaseTechnicianRow;
        const resolvedPhoto = await resolveTechnicianPhotoUrl(
          supabase,
          row.id ?? session.technicianId,
          row.photo_url || row.avatar_url,
          nextSession.photoUrl
        );
        nextSession = {
          ...nextSession,
          phone: row.phone || nextSession.phone,
          telegramId:
            extractTelegramIdString(row.telegram_id) ?? nextSession.telegramId,
          email: row.email || nextSession.email,
          displayName:
            row.display_name || row.name || nextSession.displayName,
          photoUrl: resolvedPhoto,
        };
      }
    } catch {
      // Ignore read fallback
    }

    const tgId = sanitizeTelegramId(rawTelegramId);
    if (tgId && nextSession.telegramId !== tgId) {
      const linked = await linkTelegramIdToTechnician(
        supabase,
        session.technicianId,
        tgId
      );
      if (linked) {
        nextSession.telegramId = linked;
      }
    }
  }

  return nextSession;
}

async function findSupabaseTechnician(
  supabase: SupabaseClient,
  identifier: string
): Promise<SupabaseTechnicianRow | null> {
  const trimmed = identifier.trim();
  const compact = trimmed.replace(/\s+/g, '');
  const cleanDigits = trimmed.replace(/\D/g, '');
  const cleanUsername = trimmed.replace(/^@/, '').toLowerCase();

  const lookups: Array<{ column: string; value: string; ilike?: boolean }> = [];
  if (isUuidString(trimmed)) {
    lookups.push({ column: 'id', value: trimmed });
  }
  lookups.push({ column: 'phone', value: trimmed });
  if (compact !== trimmed) {
    lookups.push({ column: 'phone', value: compact });
  }
  if (cleanUsername) {
    lookups.push({ column: 'username', value: cleanUsername, ilike: true });
  }
  if (trimmed.includes('@')) {
    lookups.push({ column: 'email', value: trimmed.toLowerCase(), ilike: true });
  }
  lookups.push({ column: 'display_name', value: trimmed, ilike: true });
  lookups.push({ column: 'name', value: trimmed, ilike: true });

  for (const lookup of lookups) {
    try {
      const query = supabase.from('technicians').select('*');
      const { data, error } = lookup.ilike
        ? await query.ilike(lookup.column, lookup.value).limit(1)
        : await query.eq(lookup.column, lookup.value).limit(1);

      if (!error && Array.isArray(data) && data.length > 0) {
        return data[0] as SupabaseTechnicianRow;
      }
    } catch {
      // Table or column may not exist yet in the target Supabase project
    }
  }

  if (cleanDigits.length >= 8) {
    try {
      const { data, error } = await supabase
        .from('technicians')
        .select('*')
        .limit(1000);
      if (!error && Array.isArray(data)) {
        const matched = data.find(
          (row) =>
            String((row as { phone?: string }).phone ?? '').replace(/\D/g, '') ===
            cleanDigits
        );
        if (matched) {
          return matched as SupabaseTechnicianRow;
        }
      }
    } catch {
      // Ignore scan error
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
  password: string,
  rawTelegramId?: unknown
): Promise<CredentialVerifyResult> {
  const result = await verifyTechnicianCredentialsCore(identifier, password);
  if (result.ok && result.session) {
    result.session = await enrichAndLinkTechnicianSession(
      result.session,
      rawTelegramId
    );
  }
  return result;
}

export async function verifyTechnicianAutoLogin(params: {
  technicianId?: unknown;
  phone?: unknown;
  telegramId?: unknown;
}): Promise<CredentialVerifyResult> {
  const cleanTechId =
    typeof params.technicianId === 'string' ? params.technicianId.trim() : '';
  const cleanPhone =
    typeof params.phone === 'string' ? params.phone.trim() : '';
  const cleanTgId = sanitizeTelegramId(params.telegramId);

  if (!cleanTechId && !cleanPhone && !cleanTgId) {
    return {
      ok: false,
      error: 'No saved technician session or Telegram user ID provided.',
    };
  }

  const supabase = createServerSupabaseClient();
  if (!supabase) {
    const normalizedPhone = cleanPhone ? normalizePhoneOrId(cleanPhone) : '';
    const localMatch = DEFAULT_TECHNICIANS.find(
      (t) =>
        (cleanTechId && t.id.toLowerCase() === cleanTechId.toLowerCase()) ||
        (normalizedPhone && normalizePhoneOrId(t.phone) === normalizedPhone) ||
        (cleanTgId && t.telegramId && String(t.telegramId) === cleanTgId)
    );
    if (!localMatch) {
      return { ok: false, error: 'Technician account not found.' };
    }
    return {
      ok: true,
      session: {
        role: 'technician',
        technicianId: localMatch.id,
        phone: localMatch.phone || undefined,
        telegramId:
          cleanTgId ||
          (localMatch.telegramId ? String(localMatch.telegramId) : undefined),
        email: localMatch.email,
        displayName: localMatch.displayName,
      },
    };
  }

  let matchedRow: SupabaseTechnicianRow | null = null;

  // 1. Lookup by telegram_id first when launched inside Telegram
  if (cleanTgId) {
    try {
      const { data, error } = await supabase
        .from('technicians')
        .select('*')
        .eq('telegram_id', cleanTgId)
        .limit(1);
      if (!error && Array.isArray(data) && data.length > 0) {
        matchedRow = data[0] as SupabaseTechnicianRow;
      }
    } catch {
      // Continue to UUID / phone lookup
    }
  }

  // 2. Lookup by stored technician id
  if (!matchedRow && cleanTechId && isUuidString(cleanTechId)) {
    try {
      const { data, error } = await supabase
        .from('technicians')
        .select('*')
        .eq('id', cleanTechId)
        .limit(1);
      if (!error && Array.isArray(data) && data.length > 0) {
        matchedRow = data[0] as SupabaseTechnicianRow;
      }
    } catch {
      // Continue to phone lookup
    }
  }

  // 3. Lookup by stored phone
  if (!matchedRow && cleanPhone) {
    matchedRow = await findSupabaseTechnician(supabase, cleanPhone);
  }

  if (!matchedRow || !matchedRow.id) {
    return {
      ok: false,
      error: 'មិនមានគណនីជាងសកម្មដែលត្រូវគ្នាទេ (Technician record not found).',
    };
  }

  const rowStatus = String(matchedRow.status ?? 'active').toLowerCase();
  if (rowStatus !== 'active' && rowStatus !== 'approved') {
    return {
      ok: false,
      approvalStatus:
        rowStatus === 'pending' || rowStatus === 'rejected'
          ? rowStatus
          : 'rejected',
      error:
        rowStatus === 'pending'
          ? 'គណនីរបស់អ្នកកំពុងរង់ចាំការអនុម័ត (Pending Admin Approval).'
          : rowStatus === 'suspended'
            ? 'គណនីរបស់អ្នកត្រូវបានផ្អាកបណ្តោះអាសន្នដោយ Admin (Account Suspended).'
            : 'គណនីរបស់អ្នកមិនសកម្ម ឬ ត្រូវបានបិទ (Account is inactive or blocked).',
    };
  }

  let resolvedTelegramId = extractTelegramIdString(matchedRow.telegram_id);
  if (cleanTgId && resolvedTelegramId !== cleanTgId) {
    const linked = await linkTelegramIdToTechnician(
      supabase,
      matchedRow.id,
      cleanTgId
    );
    if (linked) {
      resolvedTelegramId = linked;
    }
  }

  const resolvedPhoto = await resolveTechnicianPhotoUrl(
    supabase,
    matchedRow.id,
    matchedRow.photo_url || matchedRow.avatar_url
  );

  return {
    ok: true,
    session: {
      role: 'technician',
      technicianId: matchedRow.id,
      phone: matchedRow.phone || undefined,
      telegramId: resolvedTelegramId,
      email: matchedRow.email || undefined,
      displayName:
        matchedRow.display_name ||
        matchedRow.name ||
        matchedRow.username ||
        matchedRow.phone ||
        'Technician',
      photoUrl: resolvedPhoto,
    },
  };
}

export async function verifyActiveSession(
  session: AuthSession | null
): Promise<AuthSession | null> {
  if (!session) return null;
  if (session.role !== 'technician') return session;

  const supabase = createServerSupabaseClient();
  if (!supabase) return session;

  let row: SupabaseTechnicianRow | null = null;
  if (session.technicianId && isUuidString(session.technicianId)) {
    try {
      const { data, error } = await supabase
        .from('technicians')
        .select('*')
        .eq('id', session.technicianId)
        .limit(1);
      if (!error && Array.isArray(data) && data.length > 0) {
        row = data[0] as SupabaseTechnicianRow;
      }
    } catch {
      return session;
    }
  }

  if (!row && session.phone) {
    row = await findSupabaseTechnician(supabase, session.phone);
  }

  if (!row) {
    // Do not invalidate synthetic fallback technicians if table check fails/unavailable
    if (session.technicianId && !isUuidString(session.technicianId)) {
      return session;
    }
    return null;
  }

  const rowStatus = String(row.status ?? 'active').toLowerCase();
  if (rowStatus !== 'active' && rowStatus !== 'approved') {
    return null;
  }

  const resolvedPhoto = await resolveTechnicianPhotoUrl(
    supabase,
    row.id ?? session.technicianId,
    row.photo_url || row.avatar_url,
    session.photoUrl
  );

  return {
    ...session,
    technicianId: row.id ?? session.technicianId,
    phone: row.phone || session.phone,
    telegramId: extractTelegramIdString(row.telegram_id) ?? session.telegramId,
    email: row.email || session.email,
    displayName: row.display_name || row.name || session.displayName,
    photoUrl: resolvedPhoto,
  };
}

async function verifyTechnicianCredentialsCore(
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

  // 0. Resolve registration status & synced password hash across user_registrations, RPC, memory store, and technicians
  const matchedRegistration = await findRegistrationInternalByIdentifier(cleanId);
  if (matchedRegistration) {
    if (matchedRegistration.status === 'pending') {
      return {
        ok: false,
        approvalStatus: 'pending',
        email: matchedRegistration.email,
        error:
          'គណនីរបស់អ្នកបានចុះឈ្មោះរួចរាល់ កំពុងរង់ចាំការពិនិត្យ និងអនុម័តពី Admin (Pending Admin Approval).',
      };
    }
    if (matchedRegistration.status === 'rejected') {
      return {
        ok: false,
        approvalStatus: 'rejected',
        rejectionReason: matchedRegistration.rejectionReason,
        email: matchedRegistration.email,
        error: matchedRegistration.rejectionReason
          ? `គណនីរបស់អ្នកត្រូវបានបដិសេធដោយ Admin៖ ${matchedRegistration.rejectionReason}`
          : 'គណនីរបស់អ្នកត្រូវបានបដិសេធដោយ Admin (Registration Rejected).',
      };
    }

    if (
      (matchedRegistration.status === 'active' ||
        matchedRegistration.status === 'approved') &&
      matchedRegistration.passwordHash
    ) {
      if (verifyPasswordHash(cleanPwd, matchedRegistration.passwordHash)) {
        let resolvedTechId = matchedRegistration.technicianId;
        if (supabase) {
          try {
            const ensured = await ensureTechnicianForRegistration(
              supabase,
              matchedRegistration
            );
            if (ensured.technicianId) {
              resolvedTechId = ensured.technicianId;
            }
          } catch {
            // Do not block login if technician backfill warning occurs
          }
        }
        return {
          ok: true,
          session: {
            role: 'technician',
            technicianId: resolvedTechId ?? matchedRegistration.id,
            email: matchedRegistration.email || undefined,
            displayName: matchedRegistration.fullName,
          },
        };
      }
      return { ok: false, error: invalidError };
    }

    if (
      matchedRegistration.status === 'approved' &&
      !matchedRegistration.passwordSet &&
      matchedRegistration.canSetPassword
    ) {
      return {
        ok: false,
        approvalStatus: 'approved',
        canSetPassword: true,
        email: matchedRegistration.email,
        error:
          'គណនីរបស់អ្នកត្រូវបានអនុម័តរួចរាល់! សូមបង្កើតពាក្យសម្ងាត់ថ្មីជាមុនសិន (Account approved — please create your password).',
      };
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
          if (matchedStatus === 'suspended') {
            return {
              ok: false,
              approvalStatus: 'rejected',
              error:
                'គណនីរបស់អ្នកត្រូវបានផ្អាកបណ្តោះអាសន្នដោយ Admin (Account Suspended).',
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

    // 1b. Query Supabase technicians table by phone / id / username / email / display_name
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
      if (supaStatus === 'suspended') {
        return {
          ok: false,
          approvalStatus: 'rejected',
          email: supaRow.email,
          error:
            'គណនីរបស់អ្នកត្រូវបានផ្អាកបណ្តោះអាសន្នដោយ Admin (Account Suspended).',
        };
      }
      const hasStoredPassword =
        (typeof supaRow.password_hash === 'string' &&
          supaRow.password_hash.length > 0) ||
        (typeof supaRow.password === 'string' && supaRow.password.length > 0) ||
        Boolean(matchedRegistration?.passwordHash);

      const needsPasswordSetup =
        supaStatus === 'approved' &&
        !hasStoredPassword &&
        supaTyped.password_set === false &&
        supaTyped.can_set_password === true;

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
        const authEmail = (data.user.email ?? cleanUser).trim().toLowerCase();
        const appRole =
          typeof data.user.app_metadata?.role === 'string'
            ? data.user.app_metadata.role.trim().toLowerCase()
            : '';
        const userRole =
          typeof data.user.user_metadata?.role === 'string'
            ? data.user.user_metadata.role.trim().toLowerCase()
            : '';

        const storeForCheck = getAuthStore();
        const configuredAdminEmail = (
          process.env.ADMIN_EMAIL?.trim() ||
          storeForCheck.adminEmail ||
          ''
        )
          .trim()
          .toLowerCase();

        const isExplicitTech =
          appRole === 'technician' || userRole === 'technician';
        const matchedTech = !isExplicitTech
          ? await findSupabaseTechnician(supabase, authEmail)
          : null;

        const isExplicitAdmin = appRole === 'admin';
        const isAdminByEmail =
          !isExplicitTech &&
          !matchedTech &&
          Boolean(authEmail) &&
          ((configuredAdminEmail && authEmail === configuredAdminEmail) ||
            authEmail === 'e.g.kai@deo.com' ||
            authEmail.startsWith('admin@'));

        if (!isExplicitAdmin && !isAdminByEmail) {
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
