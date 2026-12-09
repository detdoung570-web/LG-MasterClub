import crypto from 'crypto';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type {
  AuthSession,
  UserApprovalStatus,
  UserRegistrationRecord,
} from '@/types/club';
import {
  getSigningSecret,
  getSupabaseServerConfig,
  hashPassword,
} from '@/lib/serverAuth';

interface RegistrationInternalRecord extends UserRegistrationRecord {
  passwordHash?: string;
  activationTokenHash?: string;
  activationTokenExpiresAt?: string;
}

const globalForRegistrations = globalThis as typeof globalThis & {
  __lgMasterClubRegistrations?: Map<string, RegistrationInternalRecord>;
};

function getFallbackRegistrationMap(): Map<string, RegistrationInternalRecord> {
  if (!globalForRegistrations.__lgMasterClubRegistrations) {
    globalForRegistrations.__lgMasterClubRegistrations = new Map();
  }
  return globalForRegistrations.__lgMasterClubRegistrations;
}

function createServerClient(useServiceRoleIfAvailable = true): SupabaseClient | null {
  const { url, isConfigured } = getSupabaseServerConfig();
  if (!isConfigured) return null;

  const serviceKey = useServiceRoleIfAvailable
    ? process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()
    : undefined;
  const key = serviceKey || getSupabaseServerConfig().key;
  if (!key) return null;

  return createClient(url, key, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
}

function hasServiceRoleKey(): boolean {
  return Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY?.trim());
}

function hashToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

function signActivationToken(payload: {
  id: string;
  email: string;
  exp: number;
}): string {
  const encoded = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSigningSecret())
    .update(`activate:${encoded}`)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

function verifySignedActivationToken(
  token: string,
  expectedEmail: string
): boolean {
  const parts = token.split('.');
  if (parts.length !== 2) return false;
  const [encoded, sig] = parts;
  if (!encoded || !sig) return false;

  try {
    const expectedSig = crypto
      .createHmac('sha256', getSigningSecret())
      .update(`activate:${encoded}`)
      .digest('base64url');

    const sigBuf = Buffer.from(sig);
    const expBuf = Buffer.from(expectedSig);
    if (sigBuf.length !== expBuf.length) return false;
    if (!crypto.timingSafeEqual(sigBuf, expBuf)) return false;

    const parsed = JSON.parse(
      Buffer.from(encoded, 'base64url').toString('utf8')
    ) as { email?: string; exp?: number };

    if (
      !parsed ||
      typeof parsed.email !== 'string' ||
      typeof parsed.exp !== 'number'
    ) {
      return false;
    }

    if (parsed.email.toLowerCase() !== expectedEmail.toLowerCase()) {
      return false;
    }

    return parsed.exp > Math.floor(Date.now() / 1000);
  } catch {
    return false;
  }
}

function toPublicRecord(
  rec: RegistrationInternalRecord
): UserRegistrationRecord {
  return {
    id: rec.id,
    technicianId: rec.technicianId,
    authUserId: rec.authUserId,
    fullName: rec.fullName,
    email: rec.email,
    phone: rec.phone,
    department: rec.department,
    telegramUsername: rec.telegramUsername,
    status: rec.status,
    passwordSet: rec.passwordSet,
    canSetPassword: rec.canSetPassword,
    approvedAt: rec.approvedAt,
    approvedBy: rec.approvedBy,
    rejectedAt: rec.rejectedAt,
    rejectionReason: rec.rejectionReason,
    createdAt: rec.createdAt,
  };
}

function mapRegistrationRow(row: Record<string, unknown>): RegistrationInternalRecord {
  const rawStatus = String(row.status ?? 'pending').toLowerCase();
  const status: UserApprovalStatus =
    rawStatus === 'approved' ||
    rawStatus === 'rejected' ||
    rawStatus === 'active'
      ? rawStatus
      : 'pending';

  return {
    id: String(row.id ?? ''),
    technicianId:
      typeof row.technician_id === 'string' && row.technician_id
        ? row.technician_id
        : undefined,
    authUserId:
      typeof row.auth_user_id === 'string' && row.auth_user_id
        ? row.auth_user_id
        : undefined,
    fullName: String(row.full_name ?? row.display_name ?? 'User'),
    email: String(row.email ?? '').toLowerCase(),
    phone: String(row.phone ?? ''),
    department:
      typeof row.department === 'string' && row.department.trim()
        ? row.department.trim()
        : undefined,
    telegramUsername:
      typeof row.telegram_username === 'string' && row.telegram_username.trim()
        ? row.telegram_username.trim()
        : typeof row.username === 'string' && row.username.trim()
          ? row.username.trim()
          : undefined,
    status,
    passwordSet: Boolean(row.password_set),
    canSetPassword:
      typeof row.can_set_password === 'boolean'
        ? row.can_set_password
        : status === 'approved' && !row.password_set,
    approvedAt:
      typeof row.approved_at === 'string' ? row.approved_at : undefined,
    approvedBy:
      typeof row.approved_by === 'string' ? row.approved_by : undefined,
    rejectedAt:
      typeof row.rejected_at === 'string' ? row.rejected_at : undefined,
    rejectionReason:
      typeof row.rejection_reason === 'string'
        ? row.rejection_reason
        : undefined,
    passwordHash:
      typeof row.password_hash === 'string' ? row.password_hash : undefined,
    activationTokenHash:
      typeof row.activation_token_hash === 'string'
        ? row.activation_token_hash
        : undefined,
    activationTokenExpiresAt:
      typeof row.activation_token_expires_at === 'string'
        ? row.activation_token_expires_at
        : undefined,
    createdAt:
      typeof row.created_at === 'string'
        ? row.created_at
        : new Date().toISOString(),
  };
}

function isMissingTableOrFunctionError(message: string): boolean {
  const lower = message.toLowerCase();
  return (
    lower.includes('could not find the table') ||
    lower.includes('does not exist') ||
    lower.includes('could not find the function') ||
    lower.includes('schema cache')
  );
}

export async function findRegistrationInternalByIdentifier(
  identifier: string
): Promise<RegistrationInternalRecord | null> {
  const clean = identifier.trim();
  if (!clean) return null;
  const lower = clean.toLowerCase();

  // 1. Check in-memory server store first for any matching record
  const fallbackMap = getFallbackRegistrationMap();
  for (const item of fallbackMap.values()) {
    if (
      item.email.toLowerCase() === lower ||
      item.phone === clean ||
      item.id === clean ||
      item.technicianId === clean
    ) {
      return item;
    }
  }

  const supabase = createServerClient(true);
  if (!supabase) return null;

  // 2. Try direct table read when service role key is configured
  if (hasServiceRoleKey()) {
    const emailRes = await supabase
      .from('user_registrations')
      .select('*')
      .eq('email', lower)
      .limit(1);

    if (!emailRes.error && Array.isArray(emailRes.data) && emailRes.data.length > 0) {
      return mapRegistrationRow(emailRes.data[0] as Record<string, unknown>);
    }

    const phoneRes = await supabase
      .from('user_registrations')
      .select('*')
      .eq('phone', clean)
      .limit(1);

    if (!phoneRes.error && Array.isArray(phoneRes.data) && phoneRes.data.length > 0) {
      return mapRegistrationRow(phoneRes.data[0] as Record<string, unknown>);
    }
  }

  // 3. Try safe SECURITY DEFINER RPC check_registration_status
  const rpcRes = await supabase.rpc('check_registration_status', {
    p_identifier: clean,
  });
  if (!rpcRes.error && Array.isArray(rpcRes.data) && rpcRes.data.length > 0) {
    return mapRegistrationRow(rpcRes.data[0] as Record<string, unknown>);
  }

  // 4. Fallback lookup in technicians table (by email, phone, username, or synthetic @partner.local)
  const partnerPhone = lower.endsWith('@partner.local')
    ? clean.slice(0, clean.indexOf('@'))
    : '';
  let techRow: Record<string, unknown> | null = null;

  if (lower.includes('@')) {
    const emailTech = await supabase
      .from('technicians')
      .select('*')
      .eq('email', lower)
      .limit(1);
    if (!emailTech.error && Array.isArray(emailTech.data) && emailTech.data.length > 0) {
      techRow = emailTech.data[0] as Record<string, unknown>;
    }
  }

  if (!techRow) {
    const phoneTarget = partnerPhone || clean;
    const phoneTech = await supabase
      .from('technicians')
      .select('*')
      .eq('phone', phoneTarget)
      .limit(1);
    if (!phoneTech.error && Array.isArray(phoneTech.data) && phoneTech.data.length > 0) {
      techRow = phoneTech.data[0] as Record<string, unknown>;
    }
  }

  if (!techRow) {
    const userTech = await supabase
      .from('technicians')
      .select('*')
      .eq('username', lower)
      .limit(1);
    if (!userTech.error && Array.isArray(userTech.data) && userTech.data.length > 0) {
      techRow = userTech.data[0] as Record<string, unknown>;
    }
  }

  if (techRow) {
    return mapRegistrationRow({
      ...techRow,
      technician_id: techRow.id,
      full_name: techRow.display_name,
      email:
        typeof techRow.email === 'string' && techRow.email.trim()
          ? techRow.email
          : lower.includes('@')
            ? lower
            : `${String(techRow.phone || techRow.id)}@partner.local`,
    });
  }

  return null;
}

export async function registerPendingUserOnServer(payload: {
  fullName: string;
  email: string;
  phone: string;
  department?: string;
  telegramUsername?: string;
}): Promise<{
  ok: boolean;
  record?: UserRegistrationRecord;
  error?: string;
  status?: number;
}> {
  const fullName = payload.fullName.trim();
  const email = payload.email.trim().toLowerCase();
  const phone = payload.phone.trim();
  const department = payload.department?.trim() || undefined;
  const telegramUsername = payload.telegramUsername?.trim().replace(/^@/, '') || undefined;

  if (fullName.length < 2 || fullName.length > 120) {
    return {
      ok: false,
      status: 400,
      error: 'សូមបញ្ចូលឈ្មោះពេញរបស់អ្នកឱ្យបានត្រឹមត្រូវ (Full name is required).',
    };
  }

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 160) {
    return {
      ok: false,
      status: 400,
      error: 'សូមបញ្ចូលអ៊ីមែលឱ្យបានត្រឹមត្រូវ (Valid email address is required).',
    };
  }

  if (phone.replace(/\D/g, '').length < 8 || phone.length > 30) {
    return {
      ok: false,
      status: 400,
      error: 'សូមបញ្ចូលលេខទូរស័ព្ទឱ្យបានត្រឹមត្រូវ យ៉ាងតិច ៨ ខ្ទង់ (Valid phone number is required).',
    };
  }

  const supabase = createServerClient(true);

  if (supabase) {
    // Prefer SECURITY DEFINER RPC so user_registrations & technicians stay atomic
    const { data: rpcData, error: rpcError } = await supabase.rpc(
      'register_pending_user',
      {
        p_full_name: fullName,
        p_email: email,
        p_phone: phone,
        p_department: department ?? null,
        p_telegram_username: telegramUsername ?? null,
      }
    );

    if (!rpcError && Array.isArray(rpcData) && rpcData.length > 0) {
      const mapped = mapRegistrationRow(rpcData[0] as Record<string, unknown>);
      getFallbackRegistrationMap().set(mapped.id, mapped);
      return { ok: true, record: toPublicRecord(mapped) };
    }

    if (rpcError && !isMissingTableOrFunctionError(rpcError.message)) {
      return {
        ok: false,
        status: 409,
        error: rpcError.message,
      };
    }

    // Fallback when migration hasn't been executed yet: create 'pending' technician in technicians table
    const existingTech = await supabase
      .from('technicians')
      .select('id, status')
      .eq('phone', phone)
      .limit(1);

    let technicianId: string | undefined;
    if (!existingTech.error && Array.isArray(existingTech.data) && existingTech.data.length > 0) {
      const existingRow = existingTech.data[0] as { id: string; status?: string };
      if (existingRow.status === 'active' || existingRow.status === 'approved') {
        return {
          ok: false,
          status: 409,
          error: 'លេខទូរស័ព្ទនេះមានគណនីរួចហើយ (Phone number already registered).',
        };
      }
      technicianId = existingRow.id;
    } else {
      let insertTech = await supabase
        .from('technicians')
        .insert({
          display_name: fullName,
          phone,
          email,
          department: department ?? null,
          username: telegramUsername ?? null,
          telegram_id: 0,
          role_badge_km: 'ជាង',
          tier_name: 'Silver',
          tier_label_km: 'ជាងកម្រិតប្រាក់ · Silver',
          points: 0,
          total_installations: 0,
          total_redeemed: 0,
          status: 'pending',
        })
        .select('id')
        .single();

      if (insertTech.error) {
        insertTech = await supabase
          .from('technicians')
          .insert({
            display_name: fullName,
            phone,
            username: telegramUsername ?? null,
            telegram_id: 0,
            role_badge_km: 'ជាង',
            tier_name: 'Silver',
            tier_label_km: 'ជាងកម្រិតប្រាក់ · Silver',
            points: 0,
            total_installations: 0,
            total_redeemed: 0,
            status: 'pending',
          })
          .select('id')
          .single();
      }

      if (!insertTech.error && insertTech.data) {
        technicianId = String((insertTech.data as { id: string }).id);
      }
    }

    const fallbackRecord: RegistrationInternalRecord = {
      id: technicianId || `reg-${crypto.randomUUID()}`,
      technicianId,
      fullName,
      email,
      phone,
      department,
      telegramUsername,
      status: 'pending',
      passwordSet: false,
      canSetPassword: false,
      createdAt: new Date().toISOString(),
    };
    getFallbackRegistrationMap().set(fallbackRecord.id, fallbackRecord);
    return { ok: true, record: toPublicRecord(fallbackRecord) };
  }

  // Pure memory fallback when Supabase env is missing
  const fallbackMap = getFallbackRegistrationMap();
  for (const existing of fallbackMap.values()) {
    if (existing.email === email || existing.phone === phone) {
      if (existing.status === 'pending') {
        return {
          ok: false,
          status: 409,
          error:
            'គណនីរបស់អ្នកបានចុះឈ្មោះរួចរាល់ កំពុងរង់ចាំការពិនិត្យ និងអនុម័តពី Admin។',
        };
      }
      if (existing.status === 'active') {
        return {
          ok: false,
          status: 409,
          error: 'អ៊ីមែល ឬ លេខទូរស័ព្ទនេះត្រូវបានចុះឈ្មោះរួចហើយ។',
        };
      }
    }
  }

  const record: RegistrationInternalRecord = {
    id: `reg-${crypto.randomUUID()}`,
    fullName,
    email,
    phone,
    department,
    telegramUsername,
    status: 'pending',
    passwordSet: false,
    canSetPassword: false,
    createdAt: new Date().toISOString(),
  };
  fallbackMap.set(record.id, record);
  return { ok: true, record: toPublicRecord(record) };
}

export async function checkRegistrationStatusOnServer(identifier: string): Promise<{
  found: boolean;
  record?: UserRegistrationRecord;
}> {
  const found = await findRegistrationInternalByIdentifier(identifier);
  if (!found) {
    // Also check technicians table directly by phone/username if user registered previously
    const supabase = createServerClient(true);
    if (supabase) {
      const clean = identifier.trim();
      let matchedRows: Record<string, unknown>[] | null = null;

      const phoneLookup = await supabase
        .from('technicians')
        .select('*')
        .eq('phone', clean)
        .limit(1);

      if (!phoneLookup.error && Array.isArray(phoneLookup.data) && phoneLookup.data.length > 0) {
        matchedRows = phoneLookup.data as Record<string, unknown>[];
      } else {
        const userLookup = await supabase
          .from('technicians')
          .select('*')
          .eq('username', clean.toLowerCase())
          .limit(1);
        if (!userLookup.error && Array.isArray(userLookup.data) && userLookup.data.length > 0) {
          matchedRows = userLookup.data as Record<string, unknown>[];
        }
      }

      if (matchedRows && matchedRows.length > 0) {
        const row = matchedRows[0];
        const rawStatus = String(row.status ?? 'pending').toLowerCase();
        const status: UserApprovalStatus =
          rawStatus === 'approved' ||
          rawStatus === 'rejected' ||
          rawStatus === 'active'
            ? rawStatus
            : 'pending';
        return {
          found: true,
          record: {
            id: String(row.id ?? ''),
            technicianId: String(row.id ?? ''),
            fullName: String(row.display_name ?? 'Technician'),
            email: typeof row.email === 'string' ? row.email : '',
            phone: String(row.phone ?? ''),
            department:
              typeof row.department === 'string' ? row.department : undefined,
            telegramUsername:
              typeof row.username === 'string' ? row.username : undefined,
            status,
            passwordSet: Boolean(row.password_set),
            canSetPassword:
              typeof row.can_set_password === 'boolean'
                ? row.can_set_password
                : status === 'approved' && !row.password_set,
            approvedAt:
              typeof row.approved_at === 'string' ? row.approved_at : undefined,
            rejectionReason:
              typeof row.rejection_reason === 'string'
                ? row.rejection_reason
                : undefined,
            createdAt:
              typeof row.created_at === 'string'
                ? row.created_at
                : new Date().toISOString(),
          },
        };
      }
    }

    return { found: false };
  }

  return { found: true, record: toPublicRecord(found) };
}

export async function listUserRegistrationsForAdmin(): Promise<{
  registrations: UserRegistrationRecord[];
  error?: string;
}> {
  const merged = new Map<string, UserRegistrationRecord>();

  // Include server memory fallback records
  for (const rec of getFallbackRegistrationMap().values()) {
    merged.set(rec.email || rec.id, toPublicRecord(rec));
  }

  const supabase = createServerClient(true);
  if (supabase) {
    const { data, error } = await supabase
      .from('user_registrations')
      .select(
        'id, technician_id, auth_user_id, full_name, email, phone, department, telegram_username, status, password_set, can_set_password, approved_at, approved_by, rejected_at, rejection_reason, created_at'
      )
      .order('created_at', { ascending: false });

    if (!error && Array.isArray(data)) {
      for (const row of data) {
        const mapped = mapRegistrationRow(row as Record<string, unknown>);
        merged.set(mapped.email || mapped.id, toPublicRecord(mapped));
      }
    } else {
      // Also surface pending/rejected technicians if user_registrations table isn't created yet
      const techRes = await supabase
        .from('technicians')
        .select('*')
        .order('created_at', { ascending: false });

      if (!techRes.error && Array.isArray(techRes.data)) {
        for (const rawRow of techRes.data) {
          const row = rawRow as Record<string, unknown>;
          const mapped = mapRegistrationRow({
            ...row,
            technician_id: row.id,
            full_name: row.display_name,
            email: row.email || `${String(row.phone || row.id)}@partner.local`,
          });
          const key = mapped.email || mapped.id;
          if (!merged.has(key)) {
            merged.set(key, toPublicRecord(mapped));
          }
        }
      }
    }
  }

  const sorted = Array.from(merged.values()).sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );
  return { registrations: sorted };
}

export async function reviewUserRegistrationOnServer(params: {
  registrationId: string;
  nextStatus: 'approved' | 'rejected';
  adminActor: string;
  rejectionReason?: string;
}): Promise<{
  ok: boolean;
  record?: UserRegistrationRecord;
  activationToken?: string;
  error?: string;
}> {
  const { registrationId, nextStatus, adminActor, rejectionReason } = params;
  const supabase = createServerClient(true);
  const nowIso = new Date().toISOString();

  // Resolve target email/record for signed activation token
  let existingRecord = getFallbackRegistrationMap().get(registrationId);
  if (!existingRecord && supabase) {
    const { data } = await supabase
      .from('user_registrations')
      .select('*')
      .eq('id', registrationId)
      .limit(1);
    if (Array.isArray(data) && data.length > 0) {
      existingRecord = mapRegistrationRow(data[0] as Record<string, unknown>);
    } else {
      const techRes = await supabase
        .from('technicians')
        .select('*')
        .eq('id', registrationId)
        .limit(1);
      if (!techRes.error && Array.isArray(techRes.data) && techRes.data.length > 0) {
        const rawRow = techRes.data[0] as Record<string, unknown>;
        existingRecord = mapRegistrationRow({
          ...rawRow,
          technician_id: rawRow.id,
          full_name: rawRow.display_name,
          email:
            rawRow.email || `${String(rawRow.phone || rawRow.id)}@partner.local`,
        });
      }
    }
  }

  let activationToken: string | undefined;
  let activationTokenHash: string | undefined;
  const expiresAtIso = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();

  if (nextStatus === 'approved') {
    const emailForToken = existingRecord?.email || registrationId;
    activationToken = signActivationToken({
      id: registrationId,
      email: emailForToken,
      exp: Math.floor(Date.now() / 1000) + 7 * 24 * 60 * 60,
    });
    activationTokenHash = hashToken(activationToken);
  }

  if (supabase) {
    const rpcRes = await supabase.rpc('admin_review_user_registration', {
      p_registration_id: registrationId,
      p_next_status: nextStatus,
      p_admin_actor: adminActor,
      p_rejection_reason: rejectionReason ?? null,
      p_activation_token_hash: activationTokenHash ?? null,
      p_activation_expires_at: nextStatus === 'approved' ? expiresAtIso : null,
    });

    if (!rpcRes.error && Array.isArray(rpcRes.data) && rpcRes.data.length > 0) {
      const mapped = mapRegistrationRow(
        rpcRes.data[0] as Record<string, unknown>
      );
      mapped.activationTokenHash = activationTokenHash;
      mapped.activationTokenExpiresAt =
        nextStatus === 'approved' ? expiresAtIso : undefined;
      getFallbackRegistrationMap().set(mapped.id, mapped);

      return {
        ok: true,
        record: toPublicRecord(mapped),
        activationToken,
      };
    }

    // Fallback update on technicians table if user_registrations RPC isn't present yet
    await supabase
      .from('technicians')
      .update({ status: nextStatus })
      .eq('id', existingRecord?.technicianId || registrationId);
  }

  if (existingRecord) {
    const updated: RegistrationInternalRecord = {
      ...existingRecord,
      status: nextStatus,
      canSetPassword: nextStatus === 'approved',
      passwordSet: false,
      approvedAt: nextStatus === 'approved' ? nowIso : undefined,
      approvedBy: nextStatus === 'approved' ? adminActor : undefined,
      rejectedAt: nextStatus === 'rejected' ? nowIso : undefined,
      rejectionReason:
        nextStatus === 'rejected' ? rejectionReason?.trim() || undefined : undefined,
      activationTokenHash,
      activationTokenExpiresAt:
        nextStatus === 'approved' ? expiresAtIso : undefined,
    };
    getFallbackRegistrationMap().set(updated.id, updated);
    return {
      ok: true,
      record: toPublicRecord(updated),
      activationToken,
    };
  }

  return {
    ok: false,
    error: 'រកមិនឃើញព័ត៌មានចុះឈ្មោះនេះទេ (Registration record not found).',
  };
}

export async function completeSetPasswordOnServer(params: {
  email: string;
  password: string;
  activationToken?: string;
  supabaseAccessToken?: string;
}): Promise<{
  ok: boolean;
  session?: AuthSession;
  record?: UserRegistrationRecord;
  error?: string;
  status?: number;
}> {
  const cleanEmail = params.email.trim().toLowerCase();
  const cleanPassword = params.password;

  if (!cleanEmail || !cleanEmail.includes('@')) {
    return {
      ok: false,
      status: 400,
      error: 'សូមបញ្ចូលអ៊ីមែលឱ្យបានត្រឹមត្រូវ (Valid email is required).',
    };
  }

  if (cleanPassword.length < 8 || cleanPassword.length > 128) {
    return {
      ok: false,
      status: 400,
      error:
        'ពាក្យសម្ងាត់ត្រូវមានយ៉ាងតិច ៨ តួអក្សរ (Password must be at least 8 characters).',
    };
  }

  const record = await findRegistrationInternalByIdentifier(cleanEmail);
  if (!record) {
    return {
      ok: false,
      status: 404,
      error:
        'រកមិនឃើញគណនីចុះឈ្មោះសម្រាប់អ៊ីមែលនេះទេ (Registration record not found).',
    };
  }

  // Server-side enforcement: block pending, rejected, or already-active accounts
  if (record.status === 'pending') {
    return {
      ok: false,
      status: 403,
      error:
        'គណនីរបស់អ្នកកំពុងរង់ចាំការពិនិត្យ និងអនុម័តពី Admin មិនទាន់អាចកំណត់ពាក្យសម្ងាត់បានទេ។',
    };
  }
  if (record.status === 'rejected') {
    return {
      ok: false,
      status: 403,
      error:
        'គណនីរបស់អ្នកត្រូវបានបដិសេធដោយ Admin មិនអាចកំណត់ពាក្យសម្ងាត់បានទេ។',
    };
  }
  if (record.status === 'active' || record.passwordSet) {
    return {
      ok: false,
      status: 409,
      error:
        'ពាក្យសម្ងាត់ត្រូវបានកំណត់រួចហើយ។ សូមចូលប្រើប្រាស់តាមទំព័រ Login (Password already configured).',
    };
  }
  if (record.status !== 'approved' || record.canSetPassword === false) {
    return {
      ok: false,
      status: 403,
      error: 'គណនីមិនទាន់ត្រូវបានអនុម័តសម្រាប់កំណត់ពាក្យសម្ងាត់ទេ។',
    };
  }

  // Proof of identity check: require verified Supabase Auth session OR valid activationToken
  let verifiedAuthUserId: string | undefined;
  const supabase = createServerClient(true);

  if (params.supabaseAccessToken && supabase) {
    try {
      const { data, error } = await supabase.auth.getUser(
        params.supabaseAccessToken
      );
      if (error) {
        console.error('[completeSetPasswordOnServer] supabase.auth.getUser failed:', error.message);
      } else if (
        data.user?.email &&
        data.user.email.toLowerCase() === cleanEmail
      ) {
        verifiedAuthUserId = data.user.id;
      }
    } catch (err) {
      console.error('[completeSetPasswordOnServer] supabase.auth.getUser threw:', err);
    }
  }

  let tokenVerified = false;
  if (params.activationToken) {
    const rawTok = params.activationToken.trim();
    const providedHash = hashToken(rawTok);

    if (record.activationTokenHash) {
      const isExpired =
        record.activationTokenExpiresAt &&
        new Date(record.activationTokenExpiresAt).getTime() < Date.now();
      if (
        !isExpired &&
        providedHash.length === record.activationTokenHash.length &&
        crypto.timingSafeEqual(
          Buffer.from(providedHash),
          Buffer.from(record.activationTokenHash)
        )
      ) {
        tokenVerified = true;
      }
    }

    if (!tokenVerified && verifySignedActivationToken(rawTok, cleanEmail)) {
      tokenVerified = true;
    }

    if (!tokenVerified && supabase) {
      try {
        const { data: tokenMatch, error: tokenRpcErr } = await supabase.rpc(
          'verify_registration_activation_token',
          {
            p_email: cleanEmail,
            p_token_hash: providedHash,
          }
        );
        if (!tokenRpcErr && tokenMatch === true) {
          tokenVerified = true;
        }
      } catch (err) {
        console.error(
          '[completeSetPasswordOnServer] verify_registration_activation_token RPC error:',
          err
        );
      }
    }
  }

  if (!verifiedAuthUserId && !tokenVerified) {
    return {
      ok: false,
      status: 403,
      error:
        'សូមផ្ទៀងផ្ទាត់អ៊ីមែលតាម OTP/Magic Link ឬ ប្រើតំណភ្ជាប់អនុម័ត (Activation Link) ពី Admin ជាមុនសិន។',
    };
  }

  // If service role is available and Supabase Auth user doesn't exist yet, provision/update in Supabase Auth
  if (supabase && hasServiceRoleKey()) {
    try {
      if (verifiedAuthUserId) {
        await supabase.auth.admin.updateUserById(verifiedAuthUserId, {
          password: cleanPassword,
          email_confirm: true,
        });
      } else {
        const created = await supabase.auth.admin.createUser({
          email: cleanEmail,
          password: cleanPassword,
          email_confirm: true,
          user_metadata: {
            display_name: record.fullName,
            role: 'technician',
          },
        });
        if (created.data?.user?.id) {
          verifiedAuthUserId = created.data.user.id;
        }
      }
    } catch (err) {
      console.error('[completeSetPasswordOnServer] Supabase admin auth sync error:', err);
    }
  }

  const pwdHash = hashPassword(cleanPassword);

  if (supabase) {
    const rpcRes = await supabase.rpc('complete_user_password_setup', {
      p_email: cleanEmail,
      p_password_hash: pwdHash,
      p_auth_user_id: verifiedAuthUserId ?? null,
    });

    if (!rpcRes.error && Array.isArray(rpcRes.data) && rpcRes.data.length > 0) {
      const row = rpcRes.data[0] as Record<string, unknown>;
      const updatedRecord: RegistrationInternalRecord = {
        ...record,
        status: 'active',
        passwordSet: true,
        canSetPassword: false,
        authUserId: verifiedAuthUserId ?? record.authUserId,
        passwordHash: pwdHash,
        activationTokenHash: undefined,
        activationTokenExpiresAt: undefined,
      };
      getFallbackRegistrationMap().set(updatedRecord.id, updatedRecord);

      return {
        ok: true,
        record: toPublicRecord(updatedRecord),
        session: {
          role: 'technician',
          technicianId:
            typeof row.technician_id === 'string'
              ? row.technician_id
              : updatedRecord.technicianId ?? updatedRecord.id,
          email: cleanEmail,
          displayName: updatedRecord.fullName,
        },
      };
    }

    if (rpcRes.error && !isMissingTableOrFunctionError(rpcRes.error.message)) {
      console.error(
        '[completeSetPasswordOnServer] complete_user_password_setup RPC error:',
        rpcRes.error.message
      );
      return {
        ok: false,
        status: 400,
        error: `Database error: ${rpcRes.error.message}`,
      };
    }

    // Fallback update on technicians table if RPC isn't present yet
    if (record.technicianId) {
      const techUpd = await supabase
        .from('technicians')
        .update({
          status: 'active',
          password_set: true,
          can_set_password: false,
          password_hash: pwdHash,
        })
        .eq('id', record.technicianId);

      if (techUpd.error) {
        const simpleUpd = await supabase
          .from('technicians')
          .update({ status: 'approved' })
          .eq('id', record.technicianId);
        if (simpleUpd.error) {
          console.error(
            '[completeSetPasswordOnServer] Fallback technicians update failed:',
            simpleUpd.error.message
          );
        }
      }
    }
  }

  const updatedRecord: RegistrationInternalRecord = {
    ...record,
    status: 'active',
    passwordSet: true,
    canSetPassword: false,
    authUserId: verifiedAuthUserId ?? record.authUserId,
    passwordHash: pwdHash,
    activationTokenHash: undefined,
    activationTokenExpiresAt: undefined,
  };
  getFallbackRegistrationMap().set(updatedRecord.id, updatedRecord);

  return {
    ok: true,
    record: toPublicRecord(updatedRecord),
    session: {
      role: 'technician',
      technicianId: updatedRecord.technicianId ?? updatedRecord.id,
      email: cleanEmail,
      displayName: updatedRecord.fullName,
    },
  };
}
