import crypto from 'crypto';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

export function getSupabaseServiceRoleKey(): string {
  return (
    process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ||
    process.env.SUPABASE_SECRET_KEY?.trim() ||
    process.env.SUPABASE_SERVICE_KEY?.trim() ||
    ''
  );
}

export function getSupabaseServerConfig(): {
  url: string;
  key: string;
  isConfigured: boolean;
  hasServiceRole: boolean;
} {
  const url =
    process.env.VITE_SUPABASE_URL?.trim() ||
    process.env.SUPABASE_URL?.trim() ||
    process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() ||
    '';
  const serviceKey = getSupabaseServiceRoleKey();
  const key =
    serviceKey ||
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

  return { url, key, isConfigured, hasServiceRole: Boolean(serviceKey) };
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

const globalForPasswordTimestamps = globalThis as typeof globalThis & {
  __lgMasterClubPasswordUpdatedAt?: Map<string, string>;
};

function getPasswordTimestampStore(): Map<string, string> {
  if (!globalForPasswordTimestamps.__lgMasterClubPasswordUpdatedAt) {
    globalForPasswordTimestamps.__lgMasterClubPasswordUpdatedAt = new Map();
  }
  return globalForPasswordTimestamps.__lgMasterClubPasswordUpdatedAt;
}

export function recordPasswordUpdatedAt(
  technicianId: string,
  isoTimestamp?: string
): string {
  const ts = isoTimestamp || new Date().toISOString();
  if (technicianId.trim()) {
    getPasswordTimestampStore().set(technicianId.trim(), ts);
  }
  return ts;
}

export function getRecordedPasswordUpdatedAt(
  technicianId: string
): string | undefined {
  if (!technicianId.trim()) return undefined;
  return getPasswordTimestampStore().get(technicianId.trim());
}
