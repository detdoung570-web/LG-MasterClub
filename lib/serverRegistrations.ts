import crypto from 'crypto';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type {
  AuthSession,
  UserApprovalStatus,
  UserRegistrationRecord,
} from '@/types/club';
import { getSupabaseServerConfig, hashPassword } from '@/lib/serverAuth';

interface RegistrationInternalRecord extends UserRegistrationRecord {
  passwordHash?: string;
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

function createServerClient(
  useServiceRoleIfAvailable = true
): SupabaseClient | null {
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

function normalizePhoneDigits(value: string): string {
  return value.replace(/\D/g, '');
}

function normalizeUsername(value: string): string {
  return value.trim().replace(/^@/, '').toLowerCase();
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

function mapRegistrationRow(
  row: Record<string, unknown>
): RegistrationInternalRecord {
  const rawStatus = String(row.status ?? 'pending').toLowerCase();
  const status: UserApprovalStatus =
    rawStatus === 'approved' ||
    rawStatus === 'rejected' ||
    rawStatus === 'active'
      ? rawStatus
      : 'pending';

  const hasPasswordHash =
    (typeof row.password_hash === 'string' && row.password_hash.length > 0) ||
    (typeof row.password === 'string' && row.password.startsWith('scrypt:'));
  const passwordSet =
    typeof row.password_set === 'boolean'
      ? row.password_set
      : status === 'active' || hasPasswordHash;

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
    passwordSet,
    canSetPassword:
      status === 'approved' && !passwordSet
        ? true
        : typeof row.can_set_password === 'boolean'
          ? row.can_set_password
          : false,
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

function extractMissingColumnName(message: string): string | null {
  const postgrestMatch = message.match(
    /Could not find the '([^']+)' column/i
  );
  if (postgrestMatch?.[1]) return postgrestMatch[1];

  const pgMatch = message.match(/column "([^"]+)" of relation/i);
  if (pgMatch?.[1]) return pgMatch[1];

  return null;
}

async function updateTechnicianRowResilient(
  supabase: SupabaseClient,
  technicianId: string,
  initialPatch: Record<string, unknown>
): Promise<{ ok: boolean; error?: string }> {
  const patch: Record<string, unknown> = { ...initialPatch };
  const strippedColumns = new Set<string>();
  let triedApprovedFallback = false;

  for (let attempt = 0; attempt < 10; attempt += 1) {
    if (Object.keys(patch).length === 0) {
      return { ok: true };
    }

    const { error } = await supabase
      .from('technicians')
      .update(patch)
      .eq('id', technicianId);

    if (!error) {
      return { ok: true };
    }

    const missingCol = extractMissingColumnName(error.message);
    if (missingCol && missingCol in patch) {
      strippedColumns.add(missingCol);
      delete patch[missingCol];
      if (
        missingCol === 'password_hash' &&
        typeof initialPatch.password_hash === 'string' &&
        !strippedColumns.has('password') &&
        !('password' in patch)
      ) {
        patch.password = initialPatch.password_hash;
      }
      continue;
    }

    if (
      !triedApprovedFallback &&
      patch.status === 'active' &&
      error.message.toLowerCase().includes('check')
    ) {
      triedApprovedFallback = true;
      patch.status = 'approved';
      continue;
    }

    return { ok: false, error: error.message };
  }

  return { ok: false, error: 'Exceeded maximum column fallback attempts.' };
}

export async function findRegistrationInternalByIdentifier(
  identifier: string
): Promise<RegistrationInternalRecord | null> {
  const clean = identifier.trim();
  if (!clean) return null;
  const lower = clean.toLowerCase();
  const cleanDigits = normalizePhoneDigits(clean);
  const cleanUser = normalizeUsername(clean);

  // 1. Check in-memory server store first for any matching record
  const fallbackMap = getFallbackRegistrationMap();
  for (const item of fallbackMap.values()) {
    const itemDigits = normalizePhoneDigits(item.phone);
    const itemUser = item.telegramUsername
      ? normalizeUsername(item.telegramUsername)
      : '';
    if (
      (item.email && item.email.toLowerCase() === lower) ||
      item.phone === clean ||
      (cleanDigits.length >= 8 && itemDigits === cleanDigits) ||
      (cleanUser && itemUser === cleanUser) ||
      item.id === clean ||
      item.technicianId === clean
    ) {
      return item;
    }
  }

  const supabase = createServerClient(true);
  if (!supabase) return null;

  // 2. Direct user_registrations read when service role key is configured
  if (hasServiceRoleKey()) {
    if (lower.includes('@')) {
      const emailRes = await supabase
        .from('user_registrations')
        .select('*')
        .eq('email', lower)
        .limit(1);
      if (
        !emailRes.error &&
        Array.isArray(emailRes.data) &&
        emailRes.data.length > 0
      ) {
        return mapRegistrationRow(emailRes.data[0] as Record<string, unknown>);
      }
    }

    const phoneRes = await supabase
      .from('user_registrations')
      .select('*')
      .eq('phone', clean)
      .limit(1);
    if (
      !phoneRes.error &&
      Array.isArray(phoneRes.data) &&
      phoneRes.data.length > 0
    ) {
      return mapRegistrationRow(phoneRes.data[0] as Record<string, unknown>);
    }

    if (cleanUser) {
      const userRes = await supabase
        .from('user_registrations')
        .select('*')
        .ilike('telegram_username', cleanUser)
        .limit(1);
      if (
        !userRes.error &&
        Array.isArray(userRes.data) &&
        userRes.data.length > 0
      ) {
        return mapRegistrationRow(userRes.data[0] as Record<string, unknown>);
      }
    }

    if (cleanDigits.length >= 8) {
      const allRegs = await supabase
        .from('user_registrations')
        .select('*')
        .limit(500);
      if (!allRegs.error && Array.isArray(allRegs.data)) {
        const matched = allRegs.data.find(
          (row) =>
            normalizePhoneDigits(String((row as { phone?: string }).phone ?? '')) ===
            cleanDigits
        );
        if (matched) {
          return mapRegistrationRow(matched as Record<string, unknown>);
        }
      }
    }
  }

  // 3. Try SECURITY DEFINER RPC check_registration_status (by raw, compact phone, or synthetic partner email)
  const rpcCandidates = [clean];
  if (cleanDigits.length >= 8 && cleanDigits !== clean) {
    rpcCandidates.push(cleanDigits);
    rpcCandidates.push(`${cleanDigits}@partner.local`);
  }

  for (const candidate of rpcCandidates) {
    const rpcRes = await supabase.rpc('check_registration_status', {
      p_identifier: candidate,
    });
    if (!rpcRes.error && Array.isArray(rpcRes.data) && rpcRes.data.length > 0) {
      return mapRegistrationRow(rpcRes.data[0] as Record<string, unknown>);
    }
  }

  // 4. Fallback lookup in technicians table (by email, phone, username, compact digits, or synthetic @partner.local)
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
    if (
      !emailTech.error &&
      Array.isArray(emailTech.data) &&
      emailTech.data.length > 0
    ) {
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
    if (
      !phoneTech.error &&
      Array.isArray(phoneTech.data) &&
      phoneTech.data.length > 0
    ) {
      techRow = phoneTech.data[0] as Record<string, unknown>;
    }
  }

  if (!techRow && cleanUser) {
    const userTech = await supabase
      .from('technicians')
      .select('*')
      .eq('username', cleanUser)
      .limit(1);
    if (
      !userTech.error &&
      Array.isArray(userTech.data) &&
      userTech.data.length > 0
    ) {
      techRow = userTech.data[0] as Record<string, unknown>;
    }
  }

  if (!techRow && cleanDigits.length >= 8) {
    const listTech = await supabase.from('technicians').select('*').limit(500);
    if (!listTech.error && Array.isArray(listTech.data)) {
      const matched = listTech.data.find(
        (row) =>
          normalizePhoneDigits(String((row as { phone?: string }).phone ?? '')) ===
          cleanDigits
      );
      if (matched) {
        techRow = matched as Record<string, unknown>;
      }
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
            : `${normalizePhoneDigits(String(techRow.phone || '')) || String(techRow.id)}@partner.local`,
    });
  }

  return null;
}

export async function registerPendingUserOnServer(payload: {
  fullName: string;
  email?: string;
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
  const phone = payload.phone.trim();
  const phoneDigits = normalizePhoneDigits(phone);
  const rawEmail = payload.email?.trim().toLowerCase() ?? '';
  const department = payload.department?.trim() || undefined;
  const telegramUsername =
    payload.telegramUsername?.trim().replace(/^@/, '') || undefined;

  if (fullName.length < 2 || fullName.length > 120) {
    return {
      ok: false,
      status: 400,
      error:
        'សូមបញ្ចូលឈ្មោះពេញរបស់អ្នកឱ្យបានត្រឹមត្រូវ (Full name is required).',
    };
  }

  if (phoneDigits.length < 8 || phone.length > 30) {
    return {
      ok: false,
      status: 400,
      error:
        'សូមបញ្ចូលលេខទូរស័ព្ទឱ្យបានត្រឹមត្រូវ យ៉ាងតិច ៨ ខ្ទង់ (Valid phone number is required).',
    };
  }

  if (
    rawEmail &&
    (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawEmail) || rawEmail.length > 160)
  ) {
    return {
      ok: false,
      status: 400,
      error:
        'សូមបញ្ចូលអ៊ីមែលឱ្យបានត្រឹមត្រូវ (Valid email address is required).',
    };
  }

  const resolvedEmail = rawEmail || `${phoneDigits}@partner.local`;
  const supabase = createServerClient(true);

  if (supabase) {
    // Prefer SECURITY DEFINER RPC so user_registrations & technicians stay atomic
    const { data: rpcData, error: rpcError } = await supabase.rpc(
      'register_pending_user',
      {
        p_full_name: fullName,
        p_email: resolvedEmail,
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
    if (
      !existingTech.error &&
      Array.isArray(existingTech.data) &&
      existingTech.data.length > 0
    ) {
      const existingRow = existingTech.data[0] as {
        id: string;
        status?: string;
      };
      if (existingRow.status === 'active' || existingRow.status === 'approved') {
        return {
          ok: false,
          status: 409,
          error:
            'លេខទូរស័ព្ទនេះមានគណនីរួចហើយ (Phone number already registered).',
        };
      }
      technicianId = existingRow.id;
    } else {
      let insertTech = await supabase
        .from('technicians')
        .insert({
          display_name: fullName,
          phone,
          email: resolvedEmail,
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
          password_set: false,
          can_set_password: false,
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
      email: resolvedEmail,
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
    if (
      existing.email === resolvedEmail ||
      normalizePhoneDigits(existing.phone) === phoneDigits
    ) {
      if (existing.status === 'pending') {
        return {
          ok: false,
          status: 409,
          error:
            'គណនីរបស់អ្នកបានចុះឈ្មោះរួចរាល់ កំពុងរង់ចាំការពិនិត្យ និងអនុម័តពី Admin។',
        };
      }
      if (existing.status === 'active' || existing.passwordSet) {
        return {
          ok: false,
          status: 409,
          error: 'លេខទូរស័ព្ទ ឬ គណនីនេះត្រូវបានចុះឈ្មោះរួចហើយ។',
        };
      }
    }
  }

  const record: RegistrationInternalRecord = {
    id: `reg-${crypto.randomUUID()}`,
    fullName,
    email: resolvedEmail,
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

export async function checkRegistrationStatusOnServer(
  identifier: string
): Promise<{
  found: boolean;
  record?: UserRegistrationRecord;
}> {
  const found = await findRegistrationInternalByIdentifier(identifier);
  if (!found) {
    return { found: false };
  }
  return { found: true, record: toPublicRecord(found) };
}

export async function listUserRegistrationsForAdmin(): Promise<{
  registrations: UserRegistrationRecord[];
  error?: string;
}> {
  const byId = new Map<string, UserRegistrationRecord>();
  const idByAlias = new Map<string, string>();

  const upsertUnique = (
    record: UserRegistrationRecord,
    preferIncoming: boolean
  ) => {
    if (!record.id) return;

    const aliases: string[] = [`id:${record.id}`];
    if (record.technicianId) {
      aliases.push(`tech:${record.technicianId}`);
    }
    if (record.email) {
      aliases.push(`email:${record.email.toLowerCase()}`);
    }
    const phoneDigits = normalizePhoneDigits(record.phone);
    if (phoneDigits.length >= 8) {
      aliases.push(`phone:${phoneDigits}`);
    }

    let existingId: string | undefined;
    for (const alias of aliases) {
      const hit = idByAlias.get(alias);
      if (hit && byId.has(hit)) {
        existingId = hit;
        break;
      }
    }

    if (existingId) {
      if (!preferIncoming) {
        return;
      }
      if (existingId !== record.id) {
        byId.delete(existingId);
      }
    }

    byId.set(record.id, record);
    for (const alias of aliases) {
      idByAlias.set(alias, record.id);
    }
  };

  // Include server memory fallback records first
  for (const rec of getFallbackRegistrationMap().values()) {
    upsertUnique(toPublicRecord(rec), true);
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
        upsertUnique(toPublicRecord(mapped), true);
      }
    } else {
      // Also surface pending/rejected/approved technicians if user_registrations table isn't created yet
      const techRes = await supabase
        .from('technicians')
        .select('*')
        .order('created_at', { ascending: false });

      if (!techRes.error && Array.isArray(techRes.data)) {
        for (const rawRow of techRes.data) {
          const row = rawRow as Record<string, unknown>;
          const phoneDigits = normalizePhoneDigits(String(row.phone ?? ''));
          const mapped = mapRegistrationRow({
            ...row,
            technician_id: row.id,
            full_name: row.display_name,
            email:
              row.email ||
              `${phoneDigits || String(row.id)}@partner.local`,
          });
          upsertUnique(toPublicRecord(mapped), false);
        }
      }
    }
  }

  const sorted = Array.from(byId.values()).sort(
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
  error?: string;
}> {
  const { registrationId, nextStatus, adminActor, rejectionReason } = params;
  const supabase = createServerClient(true);
  const nowIso = new Date().toISOString();

  // Resolve target record by user_registrations.id, technician_id, or technicians.id
  let existingRecord = getFallbackRegistrationMap().get(registrationId);
  if (!existingRecord) {
    for (const item of getFallbackRegistrationMap().values()) {
      if (item.technicianId === registrationId) {
        existingRecord = item;
        break;
      }
    }
  }

  if (!existingRecord && supabase) {
    const byId = await supabase
      .from('user_registrations')
      .select('*')
      .eq('id', registrationId)
      .limit(1);

    if (!byId.error && Array.isArray(byId.data) && byId.data.length > 0) {
      existingRecord = mapRegistrationRow(byId.data[0] as Record<string, unknown>);
    } else {
      const byTechId = await supabase
        .from('user_registrations')
        .select('*')
        .eq('technician_id', registrationId)
        .limit(1);

      if (
        !byTechId.error &&
        Array.isArray(byTechId.data) &&
        byTechId.data.length > 0
      ) {
        existingRecord = mapRegistrationRow(
          byTechId.data[0] as Record<string, unknown>
        );
      } else {
        const techRes = await supabase
          .from('technicians')
          .select('*')
          .eq('id', registrationId)
          .limit(1);
        if (
          !techRes.error &&
          Array.isArray(techRes.data) &&
          techRes.data.length > 0
        ) {
          const rawRow = techRes.data[0] as Record<string, unknown>;
          existingRecord = mapRegistrationRow({
            ...rawRow,
            technician_id: rawRow.id,
            full_name: rawRow.display_name,
            email:
              rawRow.email ||
              `${String(rawRow.phone || rawRow.id)}@partner.local`,
          });
        }
      }
    }
  }

  const targetRegId = existingRecord?.id || registrationId;

  if (supabase) {
    const rpcRes = await supabase.rpc('admin_review_user_registration', {
      p_registration_id: targetRegId,
      p_next_status: nextStatus,
      p_admin_actor: adminActor,
      p_rejection_reason: rejectionReason ?? null,
    });

    if (!rpcRes.error && Array.isArray(rpcRes.data) && rpcRes.data.length > 0) {
      const mapped = mapRegistrationRow(
        rpcRes.data[0] as Record<string, unknown>
      );
      getFallbackRegistrationMap().set(mapped.id, mapped);

      return {
        ok: true,
        record: toPublicRecord(mapped),
      };
    }

    // Fallback update on user_registrations & technicians tables
    const techId = existingRecord?.technicianId || registrationId;
    const richUpdate =
      nextStatus === 'approved'
        ? {
            status: 'approved',
            can_set_password: true,
            password_set: false,
            approved_at: nowIso,
            approved_by: adminActor,
            rejected_at: null,
            rejection_reason: null,
          }
        : {
            status: 'rejected',
            can_set_password: false,
            password_set: false,
            rejected_at: nowIso,
            rejection_reason: rejectionReason?.trim() || null,
          };

    await updateTechnicianRowResilient(supabase, techId, richUpdate);

    if (hasServiceRoleKey()) {
      await supabase
        .from('user_registrations')
        .update(richUpdate)
        .eq('id', targetRegId);
    }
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
        nextStatus === 'rejected'
          ? rejectionReason?.trim() || undefined
          : undefined,
    };
    getFallbackRegistrationMap().set(updated.id, updated);
    return {
      ok: true,
      record: toPublicRecord(updated),
    };
  }

  return {
    ok: false,
    error: 'រកមិនឃើញព័ត៌មានចុះឈ្មោះនេះទេ (Registration record not found).',
  };
}

export async function completeSetPasswordOnServer(params: {
  identifier: string;
  password: string;
}): Promise<{
  ok: boolean;
  session?: AuthSession;
  record?: UserRegistrationRecord;
  error?: string;
  status?: number;
}> {
  const cleanIdentifier = params.identifier.trim();
  const cleanPassword = params.password;

  if (!cleanIdentifier) {
    return {
      ok: false,
      status: 400,
      error:
        'សូមបញ្ចូលលេខទូរស័ព្ទ ឈ្មោះគណនី ឬ អ៊ីមែល (Phone, username, or email is required).',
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

  const record = await findRegistrationInternalByIdentifier(cleanIdentifier);
  if (!record) {
    return {
      ok: false,
      status: 404,
      error:
        'រកមិនឃើញគណនីចុះឈ្មោះសម្រាប់ព័ត៌មាននេះទេ (Registration record not found).',
    };
  }

  // Server-side enforcement: block pending, rejected, or already-password-configured accounts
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
  if (record.status !== 'approved') {
    return {
      ok: false,
      status: 403,
      error: 'គណនីមិនទាន់ត្រូវបានអនុម័តសម្រាប់កំណត់ពាក្យសម្ងាត់ទេ។',
    };
  }

  const cleanEmail = record.email.trim().toLowerCase();
  const supabase = createServerClient(true);
  let verifiedAuthUserId: string | undefined = record.authUserId;

  // Optionally sync user password in Supabase Auth when service role key is configured
  if (supabase && hasServiceRoleKey() && cleanEmail && cleanEmail.includes('@')) {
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
      console.error(
        '[completeSetPasswordOnServer] Supabase admin auth sync error:',
        err
      );
    }
  }

  const pwdHash = hashPassword(cleanPassword);

  if (supabase) {
    if (cleanEmail) {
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
        // Check if record only existed in technicians table (no user_registrations row)
        if (!rpcRes.error.message.includes('Registration record not found')) {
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
      }
    }

    // Fallback update on technicians & user_registrations tables
    const targetTechId =
      record.technicianId ||
      (!record.id.startsWith('reg-') ? record.id : undefined);
    if (targetTechId) {
      const techResult = await updateTechnicianRowResilient(
        supabase,
        targetTechId,
        {
          status: 'active',
          password_set: true,
          can_set_password: false,
          password_hash: pwdHash,
          auth_user_id: verifiedAuthUserId ?? null,
        }
      );
      if (!techResult.ok && techResult.error) {
        console.warn(
          '[completeSetPasswordOnServer] Fallback technicians update warning:',
          techResult.error
        );
      }
    }

    if (hasServiceRoleKey() && record.id) {
      await supabase
        .from('user_registrations')
        .update({
          status: 'active',
          password_set: true,
          can_set_password: false,
          password_hash: pwdHash,
          auth_user_id: verifiedAuthUserId ?? null,
        })
        .eq('id', record.id);
    }
  }

  const updatedRecord: RegistrationInternalRecord = {
    ...record,
    status: 'active',
    passwordSet: true,
    canSetPassword: false,
    authUserId: verifiedAuthUserId ?? record.authUserId,
    passwordHash: pwdHash,
  };
  getFallbackRegistrationMap().set(updatedRecord.id, updatedRecord);

  return {
    ok: true,
    record: toPublicRecord(updatedRecord),
    session: {
      role: 'technician',
      technicianId: updatedRecord.technicianId ?? updatedRecord.id,
      email: cleanEmail || undefined,
      displayName: updatedRecord.fullName,
    },
  };
}
