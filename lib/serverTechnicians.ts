import type { SupabaseClient } from '@supabase/supabase-js';
import { getTierLabelKm } from '@/lib/clubData';
import { parsePointsValue } from '@/lib/pointsUtils';
import {
  getRecordedPasswordUpdatedAt,
  getSupabaseServerConfig,
  hashPassword,
  recordPasswordUpdatedAt,
} from '@/lib/serverSupabase';
import type {
  TechnicianProfile,
  TechnicianStatus,
  TechnicianTier,
} from '@/types/club';

type DbRow = Record<string, unknown>;

const TECHNICIAN_SAFE_COLUMNS = '*';

function strVal(row: DbRow, ...keys: string[]): string {
  for (const key of keys) {
    const val = row[key];
    if (typeof val === 'string' && val.trim().length > 0) {
      return val.trim();
    }
  }
  return '';
}

function numVal(row: DbRow, fallback: number, ...keys: string[]): number {
  for (const key of keys) {
    const val = row[key];
    if (typeof val === 'number' && Number.isFinite(val)) return val;
    if (typeof val === 'string' && val.trim() !== '') {
      const parsed = Number(val);
      if (Number.isFinite(parsed)) return parsed;
    }
  }
  return fallback;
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

function isRlsBlockedError(message: string): boolean {
  const lower = message.toLowerCase();
  return (
    lower.includes('row-level security') ||
    lower.includes('permission denied') ||
    lower.includes('violates row-level')
  );
}

export function mapTechnicianRowForAdmin(row: DbRow): TechnicianProfile {
  const id = String(row.id ?? '');
  const rawTier = strVal(row, 'tier_name', 'tier');
  const tierName: TechnicianTier =
    rawTier === 'VIP' || rawTier === 'Gold' || rawTier === 'Silver'
      ? rawTier
      : 'Silver';

  const rawStatus = strVal(row, 'status').toLowerCase();
  const status: TechnicianStatus =
    rawStatus === 'pending' ||
    rawStatus === 'rejected' ||
    rawStatus === 'approved' ||
    rawStatus === 'active' ||
    rawStatus === 'suspended'
      ? rawStatus
      : 'approved';

  const dbPasswordUpdatedAt = strVal(row, 'password_updated_at') || undefined;
  const fallbackPasswordUpdatedAt = getRecordedPasswordUpdatedAt(id);

  return {
    id,
    authUserId: strVal(row, 'auth_user_id') || undefined,
    email: strVal(row, 'email').toLowerCase() || undefined,
    telegramId: numVal(row, 0, 'telegram_id'),
    phone: strVal(row, 'phone'),
    displayName: strVal(row, 'display_name', 'name', 'username') || 'Technician',
    username: strVal(row, 'username') || undefined,
    department:
      strVal(row, 'department', 'shop_location', 'location') || undefined,
    photoUrl: strVal(row, 'photo_url', 'avatar_url') || undefined,
    roleBadgeKm: strVal(row, 'role_badge_km') || 'ជាង',
    tierName,
    tierLabelKm: strVal(row, 'tier_label_km') || getTierLabelKm(tierName),
    points: numVal(row, 0, 'points'),
    totalInstallations: numVal(
      row,
      0,
      'total_installations',
      'total_installs'
    ),
    totalRedeemed: numVal(row, 0, 'total_redeemed', 'total_redemptions'),
    status,
    passwordUpdatedAt: dbPasswordUpdatedAt || fallbackPasswordUpdatedAt,
    createdAt: strVal(row, 'created_at') || undefined,
  };
}

async function updateTechnicianMaybeSingleResilient(
  supabase: SupabaseClient,
  technicianId: string,
  initialPatch: Record<string, unknown>
): Promise<{
  ok: boolean;
  row?: DbRow | null;
  error?: string;
  status?: number;
}> {
  const patch: Record<string, unknown> = { ...initialPatch };

  for (let attempt = 0; attempt < 12; attempt += 1) {
    if (Object.keys(patch).length === 0) {
      const { data, error } = await supabase
        .from('technicians')
        .select(TECHNICIAN_SAFE_COLUMNS)
        .eq('id', technicianId)
        .maybeSingle();
      if (error) {
        return { ok: false, error: error.message, status: 400 };
      }
      return { ok: Boolean(data), row: data as DbRow | null };
    }

    const { data, error } = await supabase
      .from('technicians')
      .update(patch)
      .eq('id', technicianId)
      .select(TECHNICIAN_SAFE_COLUMNS)
      .maybeSingle();

    if (!error) {
      if (!data) {
        return {
          ok: false,
          status: 404,
          error:
            'Technician record not found or blocked by Supabase RLS policy.',
        };
      }
      return { ok: true, row: data as DbRow };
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
        status: 409,
        error:
          'ឈ្មោះគណនេយ្យនេះត្រូវបានប្រើប្រាស់រួចហើយ (Username already in use).',
      };
    }

    if (
      error.message.toLowerCase().includes('duplicate key') &&
      error.message.toLowerCase().includes('phone') &&
      'phone' in patch
    ) {
      return {
        ok: false,
        status: 409,
        error:
          'លេខទូរស័ព្ទនេះត្រូវបានចុះឈ្មោះរួចហើយ (Phone number already exists).',
      };
    }

    if (
      error.message.toLowerCase().includes('check') &&
      patch.status === 'suspended'
    ) {
      return {
        ok: false,
        status: 400,
        error:
          'Supabase status constraint blocks "suspended". Please apply migration 20261215_technician_admin_management.sql in Supabase SQL Editor.',
      };
    }

    return {
      ok: false,
      status: isRlsBlockedError(error.message) ? 403 : 400,
      error: error.message,
    };
  }

  return { ok: false, status: 400, error: 'Unable to update technician record.' };
}

async function syncLinkedRegistrationBestEffort(
  supabase: SupabaseClient,
  technicianId: string,
  patch: Record<string, unknown>
): Promise<void> {
  try {
    const regRes = await supabase
      .from('user_registrations')
      .select('id')
      .eq('technician_id', technicianId)
      .maybeSingle();

    if (regRes.error || !regRes.data) return;

    const regPatch: Record<string, unknown> = { ...patch };
    for (let attempt = 0; attempt < 8; attempt += 1) {
      if (Object.keys(regPatch).length === 0) break;
      const { error } = await supabase
        .from('user_registrations')
        .update(regPatch)
        .eq('id', String((regRes.data as { id: string }).id))
        .select('id')
        .maybeSingle();

      if (!error) break;
      const missingCol = extractMissingColumnName(error.message);
      if (missingCol && missingCol in regPatch) {
        delete regPatch[missingCol];
        continue;
      }
      break;
    }
  } catch {
    // Non-fatal sync
  }
}

export async function listTechniciansForAdmin(
  supabase: SupabaseClient
): Promise<{
  ok: boolean;
  technicians?: TechnicianProfile[];
  error?: string;
}> {
  const { data, error } = await supabase
    .from('technicians')
    .select(TECHNICIAN_SAFE_COLUMNS)
    .order('created_at', { ascending: false });

  if (error) {
    return {
      ok: false,
      error: `Failed to fetch technicians: ${error.message}`,
    };
  }

  const technicians = ((data ?? []) as DbRow[]).map(mapTechnicianRowForAdmin);
  return { ok: true, technicians };
}

export interface AdminCreateTechnicianInput {
  displayName: string;
  phone: string;
  department?: string;
  username?: string;
  email?: string;
  tierName?: TechnicianTier;
  initialPoints?: number;
  status?: TechnicianStatus;
  newPassword?: string;
}

export async function createTechnicianOnServer(
  supabase: SupabaseClient,
  input: AdminCreateTechnicianInput
): Promise<{
  ok: boolean;
  technician?: TechnicianProfile;
  error?: string;
  status?: number;
}> {
  const cleanName = input.displayName.trim();
  const cleanPhone = input.phone.trim();
  const cleanLocation = (input.department ?? '').trim();
  const cleanUsername = (input.username ?? '').trim().replace(/^@+/, '');
  const cleanEmail = (input.email ?? '').trim().toLowerCase();
  const tierName: TechnicianTier = input.tierName ?? 'Silver';
  const status: TechnicianStatus = input.status ?? 'active';
  const initialPoints = parsePointsValue(input.initialPoints, 0);
  const rawPassword = input.newPassword ?? '';

  if (cleanName.length < 2 || cleanName.length > 120) {
    return {
      ok: false,
      status: 400,
      error: 'សូមបញ្ចូលឈ្មោះពេញឱ្យបានត្រឹមត្រូវ (Full name is required).',
    };
  }

  if (cleanPhone.replace(/\D/g, '').length < 8 || cleanPhone.length > 30) {
    return {
      ok: false,
      status: 400,
      error: 'សូមបញ្ចូលលេខទូរស័ព្ទឱ្យបានត្រឹមត្រូវ (Valid phone number required).',
    };
  }

  if (
    cleanEmail &&
    (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail) || cleanEmail.length > 160)
  ) {
    return {
      ok: false,
      status: 400,
      error: 'ទម្រង់អ៊ីមែលមិនត្រឹមត្រូវទេ (Invalid email address).',
    };
  }

  if (rawPassword && (rawPassword.length < 8 || rawPassword.length > 128)) {
    return {
      ok: false,
      status: 400,
      error:
        'លេខសម្ងាត់ថ្មីត្រូវមានយ៉ាងតិច ៨ តួអក្សរ (Password must be at least 8 characters).',
    };
  }

  const existingCheck = await supabase
    .from('technicians')
    .select('id')
    .eq('phone', cleanPhone)
    .maybeSingle();

  if (existingCheck.error) {
    return {
      ok: false,
      status: 400,
      error: `Supabase check error: ${existingCheck.error.message}`,
    };
  }

  if (existingCheck.data) {
    return {
      ok: false,
      status: 409,
      error:
        'លេខទូរស័ព្ទនេះត្រូវបានចុះឈ្មោះរួចហើយ (Phone number already registered).',
    };
  }

  const nowIso = new Date().toISOString();
  const baseRecord: Record<string, unknown> = {
    display_name: cleanName,
    phone: cleanPhone,
    department: cleanLocation || null,
    username: cleanUsername || null,
    email: cleanEmail || null,
    role_badge_km: 'ជាង',
    tier_name: tierName,
    tier_label_km: getTierLabelKm(tierName),
    points: initialPoints,
    total_installations: 0,
    total_redeemed: 0,
    status,
    updated_at: nowIso,
  };

  if (rawPassword) {
    baseRecord.password_hash = hashPassword(rawPassword);
    baseRecord.password_set = true;
    baseRecord.can_set_password = false;
    baseRecord.password_updated_at = nowIso;
  }

  const candidate: Record<string, unknown> = { ...baseRecord };
  for (let attempt = 0; attempt < 10; attempt += 1) {
    const { data, error } = await supabase
      .from('technicians')
      .insert(candidate)
      .select(TECHNICIAN_SAFE_COLUMNS)
      .maybeSingle();

    if (!error && data) {
      const mapped = mapTechnicianRowForAdmin(data as DbRow);
      if (rawPassword) {
        recordPasswordUpdatedAt(mapped.id, nowIso);
        mapped.passwordUpdatedAt = mapped.passwordUpdatedAt || nowIso;
      }
      return { ok: true, technician: mapped };
    }

    if (!error) {
      return {
        ok: false,
        status: 400,
        error: 'Unable to create technician record.',
      };
    }

    const missingCol = extractMissingColumnName(error.message);
    if (missingCol && missingCol in candidate) {
      delete candidate[missingCol];
      continue;
    }

    if (
      error.message.toLowerCase().includes('telegram_id') &&
      (error.message.toLowerCase().includes('null') ||
        error.message.toLowerCase().includes('duplicate'))
    ) {
      candidate.telegram_id = `-${Date.now().toString().slice(-8)}${Math.floor(10 + Math.random() * 89)}`;
      continue;
    }

    if (
      error.message.toLowerCase().includes('check') &&
      candidate.status === 'active'
    ) {
      candidate.status = 'approved';
      continue;
    }

    return {
      ok: false,
      status: isRlsBlockedError(error.message) ? 403 : 400,
      error: error.message,
    };
  }

  return { ok: false, status: 400, error: 'Unable to create technician.' };
}

export interface AdminUpdateTechnicianInput {
  technicianId: string;
  displayName?: string;
  phone?: string;
  department?: string;
  username?: string;
  email?: string;
  points?: number;
  tierName?: TechnicianTier;
  status?: TechnicianStatus;
  newPassword?: string;
}

export async function updateTechnicianOnServer(
  supabase: SupabaseClient,
  input: AdminUpdateTechnicianInput
): Promise<{
  ok: boolean;
  technician?: TechnicianProfile;
  passwordUpdatedAt?: string;
  error?: string;
  status?: number;
}> {
  const technicianId = input.technicianId.trim();
  if (!technicianId) {
    return {
      ok: false,
      status: 400,
      error: 'Technician ID is required before updating.',
    };
  }

  const existingRes = await supabase
    .from('technicians')
    .select(TECHNICIAN_SAFE_COLUMNS)
    .eq('id', technicianId)
    .maybeSingle();

  if (existingRes.error) {
    return {
      ok: false,
      status: 400,
      error: `Failed to locate technician: ${existingRes.error.message}`,
    };
  }

  if (!existingRes.data) {
    return {
      ok: false,
      status: 404,
      error: 'Technician record not found or blocked by Supabase RLS policy.',
    };
  }

  const existingRow = existingRes.data as DbRow;
  const nowIso = new Date().toISOString();
  const techPatch: Record<string, unknown> = {
    updated_at: nowIso,
  };
  const regPatch: Record<string, unknown> = {};

  if (typeof input.displayName === 'string') {
    const cleanName = input.displayName.trim();
    if (cleanName.length < 2 || cleanName.length > 120) {
      return {
        ok: false,
        status: 400,
        error: 'សូមបញ្ចូលឈ្មោះពេញឱ្យបានត្រឹមត្រូវ (Full name is required).',
      };
    }
    techPatch.display_name = cleanName;
    regPatch.full_name = cleanName;
  }

  if (typeof input.phone === 'string') {
    const cleanPhone = input.phone.trim();
    if (cleanPhone.replace(/\D/g, '').length < 8 || cleanPhone.length > 30) {
      return {
        ok: false,
        status: 400,
        error:
          'សូមបញ្ចូលលេខទូរស័ព្ទឱ្យបានត្រឹមត្រូវ (Valid phone number required).',
      };
    }
    techPatch.phone = cleanPhone;
    regPatch.phone = cleanPhone;
  }

  if (typeof input.department === 'string') {
    const cleanDept = input.department.trim();
    if (cleanDept.length > 160) {
      return {
        ok: false,
        status: 400,
        error: 'ទីតាំងហាងវែងពេក (Location is too long).',
      };
    }
    techPatch.department = cleanDept || null;
    regPatch.department = cleanDept || null;
  }

  if (typeof input.username === 'string') {
    const cleanUsername = input.username.trim().replace(/^@+/, '');
    if (cleanUsername.length > 80) {
      return {
        ok: false,
        status: 400,
        error: 'ឈ្មោះគណនេយ្យវែងពេក (Username is too long).',
      };
    }
    techPatch.username = cleanUsername || null;
    regPatch.telegram_username = cleanUsername || null;
  }

  if (typeof input.email === 'string') {
    const cleanEmail = input.email.trim().toLowerCase();
    if (
      cleanEmail &&
      (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail) ||
        cleanEmail.length > 160)
    ) {
      return {
        ok: false,
        status: 400,
        error: 'ទម្រង់អ៊ីមែលមិនត្រឹមត្រូវទេ (Invalid email address).',
      };
    }
    techPatch.email = cleanEmail || null;
    if (cleanEmail) {
      regPatch.email = cleanEmail;
    }
  }

  if (typeof input.points === 'number' && Number.isFinite(input.points)) {
    const normalizedPoints = parsePointsValue(input.points, 0);
    if (normalizedPoints < 0) {
      return {
        ok: false,
        status: 400,
        error: 'ពិន្ទុមិនអាចតិចជាង 0 បានទេ (Points cannot be negative).',
      };
    }
    techPatch.points = normalizedPoints;
  }

  if (
    input.tierName === 'Silver' ||
    input.tierName === 'Gold' ||
    input.tierName === 'VIP'
  ) {
    techPatch.tier_name = input.tierName;
    techPatch.tier_label_km = getTierLabelKm(input.tierName);
  }

  if (
    input.status === 'active' ||
    input.status === 'approved' ||
    input.status === 'suspended' ||
    input.status === 'pending' ||
    input.status === 'rejected'
  ) {
    techPatch.status = input.status;
    regPatch.status = input.status;
  }

  let updatedPasswordTimestamp: string | undefined;
  if (typeof input.newPassword === 'string' && input.newPassword.length > 0) {
    const cleanNewPwd = input.newPassword;
    if (cleanNewPwd.length < 8 || cleanNewPwd.length > 128) {
      return {
        ok: false,
        status: 400,
        error:
          'លេខសម្ងាត់ថ្មីត្រូវមានយ៉ាងតិច ៨ តួអក្សរ (New password must be at least 8 characters).',
      };
    }

    const hashed = hashPassword(cleanNewPwd);
    techPatch.password_hash = hashed;
    techPatch.password_set = true;
    techPatch.can_set_password = false;
    techPatch.password_updated_at = nowIso;

    regPatch.password_hash = hashed;
    regPatch.password_set = true;
    regPatch.can_set_password = false;
    regPatch.password_updated_at = nowIso;
    updatedPasswordTimestamp = nowIso;

    const authUserId = strVal(existingRow, 'auth_user_id');
    const { hasServiceRole } = getSupabaseServerConfig();
    if (authUserId && hasServiceRole) {
      try {
        await supabase.auth.admin.updateUserById(authUserId, {
          password: cleanNewPwd,
        });
      } catch {
        // Non-fatal: scrypt password_hash in DB remains authoritative for Mini App login
      }
    }
  }

  const updateRes = await updateTechnicianMaybeSingleResilient(
    supabase,
    technicianId,
    techPatch
  );

  if (!updateRes.ok || !updateRes.row) {
    return {
      ok: false,
      status: updateRes.status ?? 400,
      error: updateRes.error ?? 'Unable to update technician.',
    };
  }

  if (updatedPasswordTimestamp) {
    recordPasswordUpdatedAt(technicianId, updatedPasswordTimestamp);
  }

  if (Object.keys(regPatch).length > 0) {
    await syncLinkedRegistrationBestEffort(supabase, technicianId, regPatch);
  }

  const mapped = mapTechnicianRowForAdmin(updateRes.row);
  if (updatedPasswordTimestamp && !mapped.passwordUpdatedAt) {
    mapped.passwordUpdatedAt = updatedPasswordTimestamp;
  }

  return {
    ok: true,
    technician: mapped,
    passwordUpdatedAt: mapped.passwordUpdatedAt,
  };
}

export async function deleteTechnicianOnServer(
  supabase: SupabaseClient,
  technicianId: string,
  mode: 'delete' | 'deactivate' = 'delete'
): Promise<{
  ok: boolean;
  action?: 'deleted' | 'deactivated';
  technician?: TechnicianProfile;
  error?: string;
  status?: number;
}> {
  const cleanId = technicianId.trim();
  if (!cleanId) {
    return {
      ok: false,
      status: 400,
      error: 'Technician ID is required.',
    };
  }

  const existingRes = await supabase
    .from('technicians')
    .select(TECHNICIAN_SAFE_COLUMNS)
    .eq('id', cleanId)
    .maybeSingle();

  if (existingRes.error) {
    return {
      ok: false,
      status: 400,
      error: `Failed to locate technician: ${existingRes.error.message}`,
    };
  }

  if (!existingRes.data) {
    return {
      ok: false,
      status: 404,
      error: 'Technician record not found or blocked by Supabase RLS policy.',
    };
  }

  if (mode === 'deactivate') {
    const res = await updateTechnicianOnServer(supabase, {
      technicianId: cleanId,
      status: 'suspended',
    });
    if (!res.ok) {
      return {
        ok: false,
        status: res.status ?? 400,
        error: res.error,
      };
    }
    return {
      ok: true,
      action: 'deactivated',
      technician: res.technician,
    };
  }

  // Unlink user_registrations before deleting technician row
  try {
    await supabase
      .from('user_registrations')
      .update({ technician_id: null })
      .eq('technician_id', cleanId);
  } catch {
    // Non-fatal if table or row doesn't exist
  }

  const deleteRes = await supabase
    .from('technicians')
    .delete()
    .eq('id', cleanId)
    .select('id')
    .maybeSingle();

  if (deleteRes.error) {
    const msg = deleteRes.error.message;
    if (msg.toLowerCase().includes('foreign key')) {
      return {
        ok: false,
        status: 409,
        error:
          'គណនីនេះមានប្រវត្តិស្កេន ឬ ដោះដូររង្វាន់រួចហើយ — សូមប្រើ «ផ្អាកគណនី (Suspend)» ជំនួសការលុប។',
      };
    }
    return {
      ok: false,
      status: isRlsBlockedError(msg) ? 403 : 400,
      error: msg,
    };
  }

  if (!deleteRes.data) {
    return {
      ok: false,
      status: 404,
      error: 'Technician record not found or blocked by Supabase RLS policy.',
    };
  }

  return { ok: true, action: 'deleted' };
}
