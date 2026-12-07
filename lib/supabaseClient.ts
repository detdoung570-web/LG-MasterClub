import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import {
  DEFAULT_TECHNICIAN_PROFILE,
  INITIAL_INSTALLATION_HISTORY,
  INITIAL_REDEMPTION_HISTORY,
  PODCAST_EPISODES,
} from '@/lib/clubData';
import type {
  InstallationRecord,
  PodcastEpisode,
  RedemptionRecord,
  TechnicianProfile,
} from '@/types/club';

const SUPABASE_URL =
  process.env.NEXT_PUBLIC_SUPABASE_URL ||
  process.env.VITE_SUPABASE_URL ||
  '';

const SUPABASE_ANON_KEY =
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
  process.env.VITE_SUPABASE_ANON_KEY ||
  '';

const hasValidSupabaseEnv =
  Boolean(SUPABASE_URL) &&
  Boolean(SUPABASE_ANON_KEY) &&
  SUPABASE_URL.startsWith('https://') &&
  !SUPABASE_URL.includes('your-project-ref');

export const isSupabaseConfigured = hasValidSupabaseEnv;

export const supabase: SupabaseClient | null = hasValidSupabaseEnv
  ? createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      auth: {
        persistSession: false,
      },
    })
  : null;

const LOCAL_STORAGE_KEY = 'lg_master_installation_club_state_v1';

interface LocalClubStore {
  profile: TechnicianProfile;
  installations: InstallationRecord[];
  redemptions: RedemptionRecord[];
  checkedChecklistIds: string[];
}

function getDefaultLocalStore(telegramUser?: {
  id?: number;
  first_name?: string;
  last_name?: string;
  username?: string;
  photo_url?: string;
}): LocalClubStore {
  const fullName = telegramUser?.first_name
    ? [telegramUser.first_name, telegramUser.last_name].filter(Boolean).join(' ')
    : DEFAULT_TECHNICIAN_PROFILE.displayName;

  return {
    profile: {
      ...DEFAULT_TECHNICIAN_PROFILE,
      telegramId: telegramUser?.id ?? DEFAULT_TECHNICIAN_PROFILE.telegramId,
      displayName: fullName,
      username: telegramUser?.username ?? DEFAULT_TECHNICIAN_PROFILE.username,
      photoUrl: telegramUser?.photo_url,
    },
    installations: [...INITIAL_INSTALLATION_HISTORY],
    redemptions: [...INITIAL_REDEMPTION_HISTORY],
    checkedChecklistIds: ['chk-vacuum'],
  };
}

function readLocalStore(telegramUser?: {
  id?: number;
  first_name?: string;
  last_name?: string;
  username?: string;
  photo_url?: string;
}): LocalClubStore {
  if (typeof window === 'undefined') {
    return getDefaultLocalStore(telegramUser);
  }
  try {
    const raw = window.localStorage.getItem(LOCAL_STORAGE_KEY);
    if (!raw) {
      const initial = getDefaultLocalStore(telegramUser);
      window.localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(initial));
      return initial;
    }
    const parsed = JSON.parse(raw) as LocalClubStore;
    if (!parsed?.profile || !Array.isArray(parsed?.installations)) {
      const fallback = getDefaultLocalStore(telegramUser);
      window.localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(fallback));
      return fallback;
    }
    if (telegramUser?.first_name) {
      parsed.profile.displayName = [telegramUser.first_name, telegramUser.last_name]
        .filter(Boolean)
        .join(' ');
      parsed.profile.telegramId = telegramUser.id ?? parsed.profile.telegramId;
      parsed.profile.photoUrl = telegramUser.photo_url ?? parsed.profile.photoUrl;
    }
    return parsed;
  } catch {
    return getDefaultLocalStore(telegramUser);
  }
}

function writeLocalStore(store: LocalClubStore): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(store));
  } catch {
    // Ignore storage quota restrictions in private webviews
  }
}

function formatDisplayDate(date: Date): string {
  const day = String(date.getDate()).padStart(2, '0');
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `${day} ${months[date.getMonth()]} ${date.getFullYear()}`;
}

export async function getTechnicianProfile(telegramUser?: {
  id?: number;
  first_name?: string;
  last_name?: string;
  username?: string;
  photo_url?: string;
}): Promise<{
  profile: TechnicianProfile;
  installations: InstallationRecord[];
  redemptions: RedemptionRecord[];
  checkedChecklistIds: string[];
}> {
  if (supabase && telegramUser?.id) {
    try {
      const { data: techRow, error } = await supabase
        .from('technicians')
        .select('*')
        .eq('telegram_id', telegramUser.id)
        .maybeSingle();

      if (!error && techRow) {
        const { data: installRows } = await supabase
          .from('installations')
          .select('*')
          .eq('technician_id', techRow.id)
          .order('created_at', { ascending: false })
          .limit(20);

        const { data: redemptionRows } = await supabase
          .from('redemptions')
          .select('*')
          .eq('technician_id', techRow.id)
          .order('created_at', { ascending: false })
          .limit(20);

        const profile: TechnicianProfile = {
          id: String(techRow.id),
          telegramId: Number(techRow.telegram_id),
          displayName: techRow.display_name || DEFAULT_TECHNICIAN_PROFILE.displayName,
          username: techRow.username ?? undefined,
          photoUrl: telegramUser.photo_url,
          roleBadgeKm: 'ជាង',
          tierLabelKm: techRow.tier_label_km || DEFAULT_TECHNICIAN_PROFILE.tierLabelKm,
          tierName: techRow.tier_name || 'Gold Tier',
          points: Number(techRow.points ?? 1250),
          totalInstallations: Number(techRow.total_installations ?? 18),
          totalRedeemed: Number(techRow.total_redeemed ?? 3),
        };

        const installations: InstallationRecord[] = (installRows ?? []).map((row) => ({
          id: String(row.id),
          modelCode: String(row.model_code),
          modelName: String(row.model_name),
          serialNumber: String(row.serial_number),
          installedAt: row.created_at
            ? formatDisplayDate(new Date(row.created_at))
            : formatDisplayDate(new Date()),
          basePoints: Number(row.base_points ?? 150),
          bonusPoints: Number(row.bonus_points ?? 0),
          totalPoints: Number(row.total_points ?? 150),
          status: row.status === 'pending' ? 'pending' : 'verified',
        }));

        const redemptions: RedemptionRecord[] = (redemptionRows ?? []).map((row) => ({
          id: String(row.id),
          rewardId: String(row.reward_id),
          rewardTitle: String(row.reward_title),
          pointsCost: Number(row.points_cost),
          redeemedAt: row.created_at
            ? formatDisplayDate(new Date(row.created_at))
            : formatDisplayDate(new Date()),
          referenceCode: String(row.reference_code),
          fulfillmentNote: row.fulfillment_note ?? undefined,
        }));

        const local = readLocalStore(telegramUser);
        return {
          profile,
          installations: installations.length > 0 ? installations : local.installations,
          redemptions: redemptions.length > 0 ? redemptions : local.redemptions,
          checkedChecklistIds: local.checkedChecklistIds,
        };
      }
    } catch {
      // Fall back cleanly to interactive local state
    }
  }

  return readLocalStore(telegramUser);
}

export interface ClaimSerialPayload {
  technicianId: string;
  modelCode: string;
  modelName: string;
  serialNumber: string;
  basePoints: number;
  bonusPoints: number;
}

export interface ClaimSerialResult {
  success: boolean;
  error?: string;
  record?: InstallationRecord;
  updatedProfile?: TechnicianProfile;
}

export async function claimSerialNumber(
  payload: ClaimSerialPayload
): Promise<ClaimSerialResult> {
  const normalizedSerial = payload.serialNumber.trim().toUpperCase();

  if (normalizedSerial.length < 6) {
    return {
      success: false,
      error: 'លេខស៊េរីមិនត្រឹមត្រូវទេ — សូមបញ្ចូលយ៉ាងតិច ៦ តួអក្សរ (Invalid serial format).',
    };
  }

  const totalEarned = payload.basePoints + payload.bonusPoints;

  if (supabase) {
    try {
      const { data: existing } = await supabase
        .from('installations')
        .select('id')
        .eq('serial_number', normalizedSerial)
        .maybeSingle();

      if (existing) {
        return {
          success: false,
          error: `លេខស៊េរី ${normalizedSerial} ត្រូវបានប្រើប្រាស់រួចហើយ (Duplicate serial number).`,
        };
      }

      const { data: inserted, error: insertError } = await supabase
        .from('installations')
        .insert({
          technician_id: payload.technicianId,
          model_code: payload.modelCode,
          model_name: payload.modelName,
          serial_number: normalizedSerial,
          base_points: payload.basePoints,
          bonus_points: payload.bonusPoints,
          total_points: totalEarned,
          status: 'verified',
        })
        .select()
        .single();

      if (!insertError && inserted) {
        const local = readLocalStore();
        const updatedProfile: TechnicianProfile = {
          ...local.profile,
          points: local.profile.points + totalEarned,
          totalInstallations: local.profile.totalInstallations + 1,
        };

        await supabase
          .from('technicians')
          .update({
            points: updatedProfile.points,
            total_installations: updatedProfile.totalInstallations,
          })
          .eq('id', payload.technicianId);

        const newRecord: InstallationRecord = {
          id: String(inserted.id),
          modelCode: payload.modelCode,
          modelName: payload.modelName,
          serialNumber: normalizedSerial,
          installedAt: formatDisplayDate(new Date()),
          basePoints: payload.basePoints,
          bonusPoints: payload.bonusPoints,
          totalPoints: totalEarned,
          status: 'verified',
        };

        writeLocalStore({
          ...local,
          profile: updatedProfile,
          installations: [newRecord, ...local.installations],
        });

        return {
          success: true,
          record: newRecord,
          updatedProfile,
        };
      }
    } catch {
      // Fallback to local state if remote table is not provisioned yet
    }
  }

  // Interactive local state fallback
  const store = readLocalStore();
  const isDuplicate = store.installations.some(
    (item) => item.serialNumber.toUpperCase() === normalizedSerial
  );

  if (isDuplicate) {
    return {
      success: false,
      error: `លេខស៊េរី ${normalizedSerial} ត្រូវបានស្កេនរួចហើយ! (Serial already claimed).`,
    };
  }

  const newRecord: InstallationRecord = {
    id: `inst-${Date.now()}`,
    modelCode: payload.modelCode,
    modelName: payload.modelName,
    serialNumber: normalizedSerial,
    installedAt: formatDisplayDate(new Date()),
    basePoints: payload.basePoints,
    bonusPoints: payload.bonusPoints,
    totalPoints: totalEarned,
    status: 'verified',
  };

  const updatedProfile: TechnicianProfile = {
    ...store.profile,
    points: store.profile.points + totalEarned,
    totalInstallations: store.profile.totalInstallations + 1,
  };

  writeLocalStore({
    ...store,
    profile: updatedProfile,
    installations: [newRecord, ...store.installations],
  });

  return {
    success: true,
    record: newRecord,
    updatedProfile,
  };
}

export interface RedeemRewardPayload {
  technicianId: string;
  rewardId: string;
  rewardTitle: string;
  pointsCost: number;
  fulfillmentNote?: string;
}

export interface RedeemRewardResult {
  success: boolean;
  error?: string;
  redemption?: RedemptionRecord;
  updatedProfile?: TechnicianProfile;
}

export async function redeemReward(
  payload: RedeemRewardPayload
): Promise<RedeemRewardResult> {
  const store = readLocalStore();

  if (store.profile.points < payload.pointsCost) {
    return {
      success: false,
      error: 'ពិន្ទុរបស់អ្នកមិនគ្រប់គ្រាន់សម្រាប់ដោះដូររង្វាន់នេះទេ (Insufficient points).',
    };
  }

  const referenceCode = `GGEAR-${Math.floor(10000 + Math.random() * 90000)}`;

  const newRedemption: RedemptionRecord = {
    id: `red-${Date.now()}`,
    rewardId: payload.rewardId,
    rewardTitle: payload.rewardTitle,
    pointsCost: payload.pointsCost,
    redeemedAt: formatDisplayDate(new Date()),
    referenceCode,
    fulfillmentNote: payload.fulfillmentNote?.trim() || undefined,
  };

  const updatedProfile: TechnicianProfile = {
    ...store.profile,
    points: store.profile.points - payload.pointsCost,
    totalRedeemed: store.profile.totalRedeemed + 1,
  };

  if (supabase) {
    try {
      await supabase.from('redemptions').insert({
        technician_id: payload.technicianId,
        reward_id: payload.rewardId,
        reward_title: payload.rewardTitle,
        points_cost: payload.pointsCost,
        reference_code: referenceCode,
        fulfillment_note: payload.fulfillmentNote ?? null,
      });

      await supabase
        .from('technicians')
        .update({
          points: updatedProfile.points,
          total_redeemed: updatedProfile.totalRedeemed,
        })
        .eq('id', payload.technicianId);
    } catch {
      // Proceed cleanly with local state persistence
    }
  }

  writeLocalStore({
    ...store,
    profile: updatedProfile,
    redemptions: [newRedemption, ...store.redemptions],
  });

  return {
    success: true,
    redemption: newRedemption,
    updatedProfile,
  };
}

export async function getPodcasts(): Promise<PodcastEpisode[]> {
  if (supabase) {
    try {
      const { data, error } = await supabase
        .from('podcasts')
        .select('*')
        .order('episode_number', { ascending: false });

      if (!error && data && data.length > 0) {
        return data.map((row, index) => ({
          id: String(row.id),
          season: Number(row.season ?? 1),
          episodeNumber: Number(row.episode_number ?? 5 - index),
          titleKm: String(row.title_km),
          durationLabel: String(row.duration_label ?? '22 Min'),
          durationSeconds: Number(row.duration_seconds ?? 1320),
          categoryLabel: String(row.category_label ?? 'Technical'),
          summaryKm: String(row.summary_km ?? ''),
          coverImage: PODCAST_EPISODES[0].coverImage,
        }));
      }
    } catch {
      // Fall back to curated Season 1 catalog
    }
  }

  return PODCAST_EPISODES;
}

export function saveChecklistState(checkedIds: string[]): void {
  const store = readLocalStore();
  writeLocalStore({
    ...store,
    checkedChecklistIds: checkedIds,
  });
}

/*
  ============================================================================
  Suggested Supabase SQL Schema for Production Deployment:
  ============================================================================
  create table public.technicians (
    id uuid primary key default gen_random_uuid(),
    telegram_id bigint unique not null,
    display_name text not null,
    username text,
    tier_name text default 'Gold Tier',
    tier_label_km text default 'អ្នកដំឡើងជំនាញ VIP (Gold Tier)',
    points integer not null default 1250,
    total_installations integer not null default 18,
    total_redeemed integer not null default 3,
    created_at timestamptz default now()
  );

  create table public.installations (
    id uuid primary key default gen_random_uuid(),
    technician_id uuid references public.technicians(id) on delete cascade,
    model_code text not null,
    model_name text not null,
    serial_number text unique not null,
    base_points integer not null,
    bonus_points integer not null default 0,
    total_points integer not null,
    status text not null default 'verified',
    created_at timestamptz default now()
  );

  create table public.redemptions (
    id uuid primary key default gen_random_uuid(),
    technician_id uuid references public.technicians(id) on delete cascade,
    reward_id text not null,
    reward_title text not null,
    points_cost integer not null,
    reference_code text not null,
    fulfillment_note text,
    created_at timestamptz default now()
  );
*/
