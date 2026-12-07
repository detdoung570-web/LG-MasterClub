import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import {
  createInitialClubState,
  getTierLabelKm,
  REWARD_IMAGE_MAP,
  VIDEO_COVER_IMAGE,
} from '@/lib/clubData';
import type {
  AuthSession,
  ChecklistItem,
  ClubState,
  InstallationRecord,
  InstallationStatus,
  PromoBannerConfig,
  RacModel,
  RedemptionRecord,
  RedemptionStatus,
  RewardItem,
  TechnicianProfile,
  TechnicianTier,
  TrainingVideo,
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

const CLUB_STORAGE_KEY = 'lg_master_club_unified_cms_v2';

function hydrateAssets(state: ClubState): ClubState {
  return {
    ...state,
    rewards: state.rewards.map((reward) => ({
      ...reward,
      image: reward.imageKey ? REWARD_IMAGE_MAP[reward.imageKey] : reward.image,
    })),
    trainingVideos: state.trainingVideos.map((video) => ({
      ...video,
      coverImage: VIDEO_COVER_IMAGE,
    })),
  };
}

export function loadClubState(): ClubState {
  if (typeof window === 'undefined') {
    return createInitialClubState();
  }
  try {
    const raw = window.localStorage.getItem(CLUB_STORAGE_KEY);
    if (!raw) {
      const initial = createInitialClubState();
      saveClubState(initial);
      return initial;
    }
    const parsed = JSON.parse(raw) as Partial<ClubState>;
    const fallback = createInitialClubState();
    const merged: ClubState = {
      promoBanner: parsed.promoBanner ?? fallback.promoBanner,
      racModels:
        Array.isArray(parsed.racModels) && parsed.racModels.length > 0
          ? parsed.racModels
          : fallback.racModels,
      installations: Array.isArray(parsed.installations)
        ? parsed.installations
        : fallback.installations,
      rewards: Array.isArray(parsed.rewards) ? parsed.rewards : fallback.rewards,
      redemptions: Array.isArray(parsed.redemptions)
        ? parsed.redemptions
        : fallback.redemptions,
      checklistItems: Array.isArray(parsed.checklistItems)
        ? parsed.checklistItems
        : fallback.checklistItems,
      checkedChecklistByTech:
        parsed.checkedChecklistByTech ?? fallback.checkedChecklistByTech,
      trainingVideos: Array.isArray(parsed.trainingVideos)
        ? parsed.trainingVideos
        : fallback.trainingVideos,
      technicians:
        Array.isArray(parsed.technicians) && parsed.technicians.length > 0
          ? parsed.technicians
          : fallback.technicians,
    };
    return hydrateAssets(merged);
  } catch {
    return createInitialClubState();
  }
}

export function saveClubState(state: ClubState): void {
  if (typeof window === 'undefined') return;
  try {
    // Strip StaticImageData objects before serializing to localStorage
    const serializable: ClubState = {
      ...state,
      rewards: state.rewards.map(({ image: _img, ...rest }) => {
        void _img;
        return rest;
      }),
      trainingVideos: state.trainingVideos.map(({ coverImage: _cov, ...rest }) => {
        void _cov;
        return rest;
      }),
    };
    window.localStorage.setItem(CLUB_STORAGE_KEY, JSON.stringify(serializable));
  } catch {
    // Ignore storage quota errors in restricted WebViews
  }
}

export function formatDisplayDate(date: Date): string {
  const day = String(date.getDate()).padStart(2, '0');
  const months = [
    'Jan',
    'Feb',
    'Mar',
    'Apr',
    'May',
    'Jun',
    'Jul',
    'Aug',
    'Sep',
    'Oct',
    'Nov',
    'Dec',
  ];
  return `${day} ${months[date.getMonth()]} ${date.getFullYear()}`;
}

// ============================================================================
// Authentication (Supabase Auth + Seamless Local Demo Fallback)
// ============================================================================

export async function signInTechnician(params: {
  identifier: string;
  password: string;
  technicians: TechnicianProfile[];
}): Promise<{ success: boolean; session?: AuthSession; error?: string }> {
  const cleanId = params.identifier.trim();
  const cleanPwd = params.password.trim();

  if (!cleanId || !cleanPwd) {
    return {
      success: false,
      error:
        'សូមបញ្ចូលលេខទូរស័ព្ទ/លេខសម្គាល់ជាង និង ពាក្យសម្ងាត់ (Phone/ID and password required).',
    };
  }

  // Try live Supabase Auth when configured and identifier is email-formatted
  if (supabase && cleanId.includes('@')) {
    try {
      const { data, error } = await supabase.auth.signInWithPassword({
        email: cleanId,
        password: cleanPwd,
      });
      if (!error && data.user) {
        const matched =
          params.technicians.find(
            (t) =>
              t.username?.toLowerCase() === cleanId.split('@')[0]?.toLowerCase()
          ) ?? params.technicians[0];
        return {
          success: true,
          session: {
            role: 'technician',
            technicianId: matched.id,
            email: data.user.email ?? cleanId,
            displayName: matched.displayName,
          },
        };
      }
    } catch {
      // Fall through to local directory lookup
    }
  }

  // Local directory match (Phone, Technician ID, or Username)
  const normalized = cleanId.toLowerCase().replace(/\s+/g, '');
  const matched =
    params.technicians.find(
      (t) =>
        t.phone.replace(/\s+/g, '') === normalized ||
        t.id.toLowerCase() === normalized ||
        (t.username && t.username.toLowerCase() === normalized) ||
        t.displayName.toLowerCase() === cleanId.toLowerCase()
    ) ?? params.technicians[0];

  if (cleanPwd.length < 4) {
    return {
      success: false,
      error: 'ពាក្យសម្ងាត់ត្រូវមានយ៉ាងតិច ៤ តួអក្សរ (Password must be at least 4 characters).',
    };
  }

  return {
    success: true,
    session: {
      role: 'technician',
      technicianId: matched.id,
      displayName: matched.displayName,
    },
  };
}

export async function signInAdmin(params: {
  emailOrUsername: string;
  password: string;
}): Promise<{ success: boolean; session?: AuthSession; error?: string }> {
  const cleanUser = params.emailOrUsername.trim();
  const cleanPwd = params.password.trim();

  if (!cleanUser || !cleanPwd) {
    return {
      success: false,
      error:
        'សូមបញ្ចូលអ៊ីមែល/ឈ្មោះអ្នកគ្រប់គ្រង និង ពាក្យសម្ងាត់ (Email/username and password required).',
    };
  }

  if (supabase && cleanUser.includes('@')) {
    try {
      const { data, error } = await supabase.auth.signInWithPassword({
        email: cleanUser,
        password: cleanPwd,
      });
      if (!error && data.user) {
        return {
          success: true,
          session: {
            role: 'admin',
            email: data.user.email ?? cleanUser,
            displayName: 'GGear Admin',
          },
        };
      }
    } catch {
      // Fall through to local demo fallback
    }
  }

  if (cleanPwd.length < 4) {
    return {
      success: false,
      error: 'ពាក្យសម្ងាត់ត្រូវមានយ៉ាងតិច ៤ តួអក្សរ (Password must be at least 4 characters).',
    };
  }

  return {
    success: true,
    session: {
      role: 'admin',
      email: cleanUser,
      displayName: cleanUser.includes('@') ? cleanUser.split('@')[0] : cleanUser,
    },
  };
}

export async function signOutSession(): Promise<void> {
  if (supabase) {
    try {
      await supabase.auth.signOut();
    } catch {
      // Ignore signout network errors in local preview
    }
  }
}

// ============================================================================
// Technician Operations (Synced with Shared State + Best-Effort Supabase Sync)
// ============================================================================

export async function claimSerialNumber(
  state: ClubState,
  payload: {
    technicianId: string;
    modelCode: string;
    modelName: string;
    serialNumber: string;
    basePoints: number;
    bonusPoints: number;
  }
): Promise<{
  success: boolean;
  error?: string;
  record?: InstallationRecord;
  nextState?: ClubState;
}> {
  const normalizedSerial = payload.serialNumber.trim().toUpperCase();

  if (normalizedSerial.length < 6) {
    return {
      success: false,
      error:
        'លេខស៊េរីមិនត្រឹមត្រូវទេ — សូមបញ្ចូលយ៉ាងតិច ៦ តួអក្សរ (Invalid serial format).',
    };
  }

  const isDuplicate = state.installations.some(
    (item) => item.serialNumber.toUpperCase() === normalizedSerial
  );
  if (isDuplicate) {
    return {
      success: false,
      error: `លេខស៊េរី ${normalizedSerial} ត្រូវបានស្កេនរួចហើយ! (Serial already claimed).`,
    };
  }

  const tech = state.technicians.find((t) => t.id === payload.technicianId);
  if (!tech) {
    return { success: false, error: 'រកមិនឃើញគណនីជាងទេ (Technician not found).' };
  }

  const totalEarned = payload.basePoints + payload.bonusPoints;

  const newRecord: InstallationRecord = {
    id: `inst-${Date.now()}`,
    technicianId: tech.id,
    technicianName: tech.displayName,
    modelCode: payload.modelCode,
    modelName: payload.modelName,
    serialNumber: normalizedSerial,
    installedAt: formatDisplayDate(new Date()),
    basePoints: payload.basePoints,
    bonusPoints: payload.bonusPoints,
    totalPoints: totalEarned,
    status: 'verified',
  };

  if (supabase) {
    try {
      await supabase.from('installations').insert({
        technician_id: tech.id,
        model_code: payload.modelCode,
        model_name: payload.modelName,
        serial_number: normalizedSerial,
        base_points: payload.basePoints,
        bonus_points: payload.bonusPoints,
        total_points: totalEarned,
        status: 'verified',
      });
    } catch {
      // Continue cleanly with local persistence if remote tables are not yet provisioned
    }
  }

  const nextState: ClubState = {
    ...state,
    installations: [newRecord, ...state.installations],
    technicians: state.technicians.map((t) =>
      t.id === tech.id
        ? {
            ...t,
            points: t.points + totalEarned,
            totalInstallations: t.totalInstallations + 1,
          }
        : t
    ),
  };

  saveClubState(nextState);
  return { success: true, record: newRecord, nextState };
}

export async function redeemReward(
  state: ClubState,
  payload: {
    technicianId: string;
    rewardId: string;
    fulfillmentNote?: string;
  }
): Promise<{
  success: boolean;
  error?: string;
  redemption?: RedemptionRecord;
  nextState?: ClubState;
}> {
  const tech = state.technicians.find((t) => t.id === payload.technicianId);
  const reward = state.rewards.find((r) => r.id === payload.rewardId);

  if (!tech || !reward) {
    return { success: false, error: 'រកមិនឃើញព័ត៌មានរង្វាន់ទេ (Reward not found).' };
  }
  if (reward.stock <= 0) {
    return { success: false, error: 'រង្វាន់នេះអស់ស្តុកហើយ (Out of stock).' };
  }
  if (tech.points < reward.pointsCost) {
    return {
      success: false,
      error:
        'ពិន្ទុរបស់អ្នកមិនគ្រប់គ្រាន់សម្រាប់ដោះដូររង្វាន់នេះទេ (Insufficient points).',
    };
  }

  const referenceCode = `GGEAR-${Math.floor(10000 + Math.random() * 90000)}`;
  const newRedemption: RedemptionRecord = {
    id: `red-${Date.now()}`,
    technicianId: tech.id,
    technicianName: tech.displayName,
    rewardId: reward.id,
    rewardTitle: reward.titleKm,
    pointsCost: reward.pointsCost,
    redeemedAt: formatDisplayDate(new Date()),
    referenceCode,
    fulfillmentNote: payload.fulfillmentNote?.trim() || undefined,
    status: 'pending',
  };

  if (supabase) {
    try {
      await supabase.from('redemptions').insert({
        technician_id: tech.id,
        reward_id: reward.id,
        reward_title: reward.titleKm,
        points_cost: reward.pointsCost,
        reference_code: referenceCode,
        fulfillment_note: payload.fulfillmentNote ?? null,
        status: 'pending',
      });
    } catch {
      // Local state fallback
    }
  }

  const nextState: ClubState = {
    ...state,
    redemptions: [newRedemption, ...state.redemptions],
    rewards: state.rewards.map((r) =>
      r.id === reward.id ? { ...r, stock: Math.max(0, r.stock - 1) } : r
    ),
    technicians: state.technicians.map((t) =>
      t.id === tech.id
        ? {
            ...t,
            points: t.points - reward.pointsCost,
            totalRedeemed: t.totalRedeemed + 1,
          }
        : t
    ),
  };

  saveClubState(nextState);
  return { success: true, redemption: newRedemption, nextState };
}

// ============================================================================
// Admin CMS Mutations (Immediate Live Sync to Shared State)
// ============================================================================

export function updatePromoBannerState(
  state: ClubState,
  promoBanner: PromoBannerConfig
): ClubState {
  const nextState: ClubState = { ...state, promoBanner };
  saveClubState(nextState);
  return nextState;
}

export function upsertRacModelState(state: ClubState, model: RacModel): ClubState {
  const exists = state.racModels.some((m) => m.id === model.id);
  const racModels = exists
    ? state.racModels.map((m) => (m.id === model.id ? model : m))
    : [model, ...state.racModels];
  const nextState: ClubState = { ...state, racModels };
  saveClubState(nextState);
  return nextState;
}

export function deleteRacModelState(state: ClubState, modelId: string): ClubState {
  const nextState: ClubState = {
    ...state,
    racModels: state.racModels.filter((m) => m.id !== modelId),
  };
  saveClubState(nextState);
  return nextState;
}

export function updateInstallationStatusState(
  state: ClubState,
  installationId: string,
  nextStatus: InstallationStatus
): ClubState {
  const target = state.installations.find((i) => i.id === installationId);
  if (!target || target.status === nextStatus) return state;

  // Adjust technician points if transitioning between verified and non-verified
  let pointsDelta = 0;
  let countDelta = 0;
  if (target.status !== 'verified' && nextStatus === 'verified') {
    pointsDelta = target.totalPoints;
    countDelta = 1;
  } else if (target.status === 'verified' && nextStatus !== 'verified') {
    pointsDelta = -target.totalPoints;
    countDelta = -1;
  }

  const nextState: ClubState = {
    ...state,
    installations: state.installations.map((i) =>
      i.id === installationId ? { ...i, status: nextStatus } : i
    ),
    technicians:
      pointsDelta === 0
        ? state.technicians
        : state.technicians.map((t) =>
            t.id === target.technicianId
              ? {
                  ...t,
                  points: Math.max(0, t.points + pointsDelta),
                  totalInstallations: Math.max(0, t.totalInstallations + countDelta),
                }
              : t
          ),
  };
  saveClubState(nextState);
  return nextState;
}

export function upsertRewardState(state: ClubState, reward: RewardItem): ClubState {
  const hydratedReward: RewardItem = {
    ...reward,
    image: reward.imageKey ? REWARD_IMAGE_MAP[reward.imageKey] : reward.image,
  };
  const exists = state.rewards.some((r) => r.id === reward.id);
  const rewards = exists
    ? state.rewards.map((r) => (r.id === reward.id ? hydratedReward : r))
    : [hydratedReward, ...state.rewards];
  const nextState: ClubState = { ...state, rewards };
  saveClubState(nextState);
  return nextState;
}

export function deleteRewardState(state: ClubState, rewardId: string): ClubState {
  const nextState: ClubState = {
    ...state,
    rewards: state.rewards.filter((r) => r.id !== rewardId),
  };
  saveClubState(nextState);
  return nextState;
}

export function updateRedemptionStatusState(
  state: ClubState,
  redemptionId: string,
  nextStatus: RedemptionStatus
): ClubState {
  const target = state.redemptions.find((r) => r.id === redemptionId);
  if (!target || target.status === nextStatus) return state;

  // Refund points & restore stock if transitioning into rejected
  let pointsRefund = 0;
  let stockDelta = 0;
  if (target.status !== 'rejected' && nextStatus === 'rejected') {
    pointsRefund = target.pointsCost;
    stockDelta = 1;
  } else if (target.status === 'rejected' && nextStatus !== 'rejected') {
    pointsRefund = -target.pointsCost;
    stockDelta = -1;
  }

  const nextState: ClubState = {
    ...state,
    redemptions: state.redemptions.map((r) =>
      r.id === redemptionId ? { ...r, status: nextStatus } : r
    ),
    rewards:
      stockDelta === 0
        ? state.rewards
        : state.rewards.map((rew) =>
            rew.id === target.rewardId
              ? { ...rew, stock: Math.max(0, rew.stock + stockDelta) }
              : rew
          ),
    technicians:
      pointsRefund === 0
        ? state.technicians
        : state.technicians.map((t) =>
            t.id === target.technicianId
              ? { ...t, points: Math.max(0, t.points + pointsRefund) }
              : t
          ),
  };

  saveClubState(nextState);
  return nextState;
}

export function upsertChecklistItemState(
  state: ClubState,
  item: ChecklistItem
): ClubState {
  const exists = state.checklistItems.some((c) => c.id === item.id);
  const checklistItems = exists
    ? state.checklistItems.map((c) => (c.id === item.id ? item : c))
    : [...state.checklistItems, item];
  const nextState: ClubState = { ...state, checklistItems };
  saveClubState(nextState);
  return nextState;
}

export function deleteChecklistItemState(
  state: ClubState,
  itemId: string
): ClubState {
  const nextState: ClubState = {
    ...state,
    checklistItems: state.checklistItems.filter((c) => c.id !== itemId),
  };
  saveClubState(nextState);
  return nextState;
}

export function upsertTrainingVideoState(
  state: ClubState,
  video: TrainingVideo
): ClubState {
  const hydratedVideo: TrainingVideo = {
    ...video,
    coverImage: VIDEO_COVER_IMAGE,
  };
  const exists = state.trainingVideos.some((v) => v.id === video.id);
  const trainingVideos = exists
    ? state.trainingVideos.map((v) => (v.id === video.id ? hydratedVideo : v))
    : [hydratedVideo, ...state.trainingVideos];
  const nextState: ClubState = { ...state, trainingVideos };
  saveClubState(nextState);
  return nextState;
}

export function deleteTrainingVideoState(
  state: ClubState,
  videoId: string
): ClubState {
  const nextState: ClubState = {
    ...state,
    trainingVideos: state.trainingVideos.filter((v) => v.id !== videoId),
  };
  saveClubState(nextState);
  return nextState;
}

export function updateTechnicianAccountState(
  state: ClubState,
  technicianId: string,
  updates: { points?: number; tierName?: TechnicianTier }
): ClubState {
  const nextState: ClubState = {
    ...state,
    technicians: state.technicians.map((tech) => {
      if (tech.id !== technicianId) return tech;
      const nextTier = updates.tierName ?? tech.tierName;
      const nextPoints =
        typeof updates.points === 'number'
          ? Math.max(0, Math.min(1000000, Math.round(updates.points)))
          : tech.points;
      return {
        ...tech,
        points: nextPoints,
        tierName: nextTier,
        tierLabelKm: getTierLabelKm(nextTier),
      };
    }),
  };
  saveClubState(nextState);
  return nextState;
}

export function toggleChecklistForTechnicianState(
  state: ClubState,
  technicianId: string,
  itemId: string
): ClubState {
  const existing = state.checkedChecklistByTech[technicianId] ?? [];
  const updated = existing.includes(itemId)
    ? existing.filter((id) => id !== itemId)
    : [...existing, itemId];
  const nextState: ClubState = {
    ...state,
    checkedChecklistByTech: {
      ...state.checkedChecklistByTech,
      [technicianId]: updated,
    },
  };
  saveClubState(nextState);
  return nextState;
}

export function resetChecklistForTechnicianState(
  state: ClubState,
  technicianId: string
): ClubState {
  const nextState: ClubState = {
    ...state,
    checkedChecklistByTech: {
      ...state.checkedChecklistByTech,
      [technicianId]: [],
    },
  };
  saveClubState(nextState);
  return nextState;
}
