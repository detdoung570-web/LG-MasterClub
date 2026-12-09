import * as XLSX from "xlsx";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  createClient as createSupabaseBrowserClient,
  getSupabasePublicConfig,
} from "@/utils/supabase/client";
import {
  getTierLabelKm,
  REWARD_IMAGE_MAP,
  VIDEO_COVER_IMAGE,
} from "@/lib/clubData";
import type {
  AuthConfigStatus,
  AuthRole,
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
  TechnicianStatus,
  TechnicianTier,
  TrainingVideo,
} from "@/types/club";

const { isConfigured: hasValidSupabaseEnv } = getSupabasePublicConfig();

export const isSupabaseConfigured = hasValidSupabaseEnv;

export const MISSING_SUPABASE_KEYS_ERROR =
  "មិនទាន់បានកំណត់ Supabase Keys ទេ (Missing NEXT_PUBLIC_SUPABASE_URL or NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY).";

export const supabase: SupabaseClient | null = hasValidSupabaseEnv
  ? createSupabaseBrowserClient()
  : null;

export const REALTIME_TABLES = [
  "training_videos",
  "promo_banners",
  "rewards",
  "rac_models",
  "product_serials",
  "checklist_items",
  "technicians",
  "installations",
  "redemptions",
] as const;

export type RealtimeTableName = (typeof REALTIME_TABLES)[number];

export function createEmptyClubState(): ClubState {
  return {
    promoBanner: {
      badgeKm: "",
      titleKm: "",
      subtitleKm: "",
      dateRangeKm: "",
      multiplierBadgeKm: "",
    },
    racModels: [],
    installations: [],
    rewards: [],
    redemptions: [],
    checklistItems: [],
    checkedChecklistByTech: {},
    trainingVideos: [],
    technicians: [],
  };
}

export function formatDisplayDate(date: Date): string {
  const day = String(date.getDate()).padStart(2, "0");
  const months = [
    "Jan",
    "Feb",
    "Mar",
    "Apr",
    "May",
    "Jun",
    "Jul",
    "Aug",
    "Sep",
    "Oct",
    "Nov",
    "Dec",
  ];
  return `${day} ${months[date.getMonth()]} ${date.getFullYear()}`;
}

function formatRowDate(raw: unknown): string {
  if (typeof raw === "string" && raw.trim()) {
    const parsed = new Date(raw);
    if (!Number.isNaN(parsed.getTime())) {
      return formatDisplayDate(parsed);
    }
    return raw.trim();
  }
  return formatDisplayDate(new Date());
}

// ============================================================================
// Row Mappers (Supabase snake_case -> App TypeScript Models)
// ============================================================================

type DbRow = Record<string, unknown>;

function strVal(row: DbRow, ...keys: string[]): string {
  for (const key of keys) {
    const val = row[key];
    if (typeof val === "string" && val.trim().length > 0) {
      return val;
    }
  }
  return "";
}

function numVal(row: DbRow, fallback: number, ...keys: string[]): number {
  for (const key of keys) {
    const val = row[key];
    if (typeof val === "number" && Number.isFinite(val)) return val;
    if (typeof val === "string" && val.trim() !== "") {
      const parsed = Number(val);
      if (Number.isFinite(parsed)) return parsed;
    }
  }
  return fallback;
}

function mapTrainingVideoRow(row: DbRow): TrainingVideo {
  return {
    id: String(row.id ?? ""),
    season: numVal(row, 1, "season"),
    episodeNumber: numVal(row, 1, "episode", "episode_number"),
    titleKm: strVal(row, "title", "title_km"),
    durationLabel: strVal(row, "duration", "duration_label") || "15 Min",
    categoryLabel:
      strVal(row, "category", "category_label") || "Technical Video",
    summaryKm: strVal(row, "summary", "summary_km"),
    videoUrl: strVal(row, "youtube_url", "video_url"),
    coverImage: VIDEO_COVER_IMAGE,
  };
}

function mapPromoBannerRow(row: DbRow): PromoBannerConfig {
  return {
    id: row.id !== undefined && row.id !== null ? String(row.id) : undefined,
    badgeKm: strVal(row, "badge_km", "badge"),
    titleKm: strVal(row, "title_km", "title"),
    subtitleKm: strVal(row, "subtitle_km", "subtitle"),
    dateRangeKm: strVal(row, "date_range_km", "date_range"),
    multiplierBadgeKm: strVal(row, "multiplier_badge_km", "multiplier_badge"),
  };
}

function mapRacModelRow(row: DbRow): RacModel {
  const basePoints = numVal(row, 0, "base_points", "basePoints");
  const bonusPoints = numVal(row, 0, "bonus_points", "bonusPoints");
  const code = strVal(row, "code", "model_code");
  return {
    id: String(row.id ?? ""),
    code,
    name: strVal(row, "name", "model_name") || code,
    series: strVal(row, "series") || "VM Series",
    capacity: strVal(row, "capacity") || "1.0 HP",
    basePoints,
    bonusPoints,
    serialPrefix:
      strVal(row, "serial_prefix", "serialPrefix") || `LG-${code.slice(0, 6)}`,
    isDoublePromo:
      typeof row.is_double_promo === "boolean"
        ? row.is_double_promo
        : bonusPoints > 0,
  };
}

function mapRewardRow(row: DbRow): RewardItem {
  const rawCategory = strVal(row, "category").toLowerCase();
  const category: "apparel" | "voucher" | "gear" =
    rawCategory === "apparel" ||
    rawCategory === "voucher" ||
    rawCategory === "gear"
      ? rawCategory
      : "gear";

  const rawImageKey = strVal(row, "image_key");
  const imageKey: "polo" | "voucher" | "toolbag" =
    rawImageKey === "polo" ||
    rawImageKey === "voucher" ||
    rawImageKey === "toolbag"
      ? rawImageKey
      : category === "apparel"
        ? "polo"
        : category === "voucher"
          ? "voucher"
          : "toolbag";

  const rawRequires = strVal(row, "requires_detail");
  const requiresDetail =
    rawRequires === "phone" || rawRequires === "size" ? rawRequires : undefined;

  const customImageUrl = strVal(row, "image_url", "image");
  const titleKm = strVal(row, "title_km", "title");

  return {
    id: String(row.id ?? ""),
    titleKm,
    titleEn: strVal(row, "title_en") || titleKm,
    descriptionKm: strVal(row, "description_km", "description"),
    pointsCost: numVal(row, 100, "points_cost", "points"),
    stock: numVal(row, 0, "stock"),
    category,
    imageKey,
    image: customImageUrl || REWARD_IMAGE_MAP[imageKey],
    requiresDetail,
    detailLabelKm: strVal(row, "detail_label_km") || undefined,
    detailPlaceholder: strVal(row, "detail_placeholder") || undefined,
  };
}

function mapChecklistItemRow(row: DbRow): ChecklistItem {
  return {
    id: String(row.id ?? ""),
    textKm: strVal(row, "text_km", "text", "title"),
    specNote: strVal(row, "spec_note", "note", "description"),
  };
}

function mapTechnicianRow(row: DbRow): TechnicianProfile {
  const rawTier = strVal(row, "tier_name", "tier");
  const tierName: TechnicianTier =
    rawTier === "VIP" || rawTier === "Gold" || rawTier === "Silver"
      ? rawTier
      : "Silver";

  const rawStatus = strVal(row, "status").toLowerCase();
  const status: TechnicianStatus =
    rawStatus === "pending" ||
    rawStatus === "rejected" ||
    rawStatus === "approved"
      ? rawStatus
      : "approved";

  return {
    id: String(row.id ?? ""),
    telegramId: numVal(row, 0, "telegram_id"),
    phone: strVal(row, "phone"),
    displayName:
      strVal(row, "display_name", "name", "username") || "Technician",
    username: strVal(row, "username") || undefined,
    photoUrl: strVal(row, "photo_url") || undefined,
    roleBadgeKm: strVal(row, "role_badge_km") || "ជាង",
    tierName,
    tierLabelKm: strVal(row, "tier_label_km") || getTierLabelKm(tierName),
    points: numVal(row, 0, "points"),
    totalInstallations: numVal(row, 0, "total_installations"),
    totalRedeemed: numVal(row, 0, "total_redeemed"),
    status,
  };
}

function mapInstallationRow(
  row: DbRow,
  techNameMap: Map<string, string>,
): InstallationRecord {
  const technicianId = strVal(row, "technician_id");
  const rawStatus = strVal(row, "status").toLowerCase();
  const status: InstallationStatus =
    rawStatus === "verified" ||
    rawStatus === "pending" ||
    rawStatus === "rejected"
      ? rawStatus
      : "pending";

  const basePoints = numVal(row, 0, "base_points");
  const bonusPoints = numVal(row, 0, "bonus_points");

  return {
    id: String(row.id ?? ""),
    technicianId,
    technicianName:
      strVal(row, "technician_name") ||
      techNameMap.get(technicianId) ||
      "Technician",
    modelCode: strVal(row, "model_code"),
    modelName: strVal(row, "model_name") || strVal(row, "model_code"),
    serialNumber: strVal(row, "serial_number"),
    installedAt: formatRowDate(row.installed_at ?? row.created_at),
    basePoints,
    bonusPoints,
    totalPoints: numVal(row, basePoints + bonusPoints, "total_points"),
    status,
  };
}

function mapRedemptionRow(
  row: DbRow,
  techNameMap: Map<string, string>,
): RedemptionRecord {
  const technicianId = strVal(row, "technician_id");
  const rawStatus = strVal(row, "status").toLowerCase();
  const status: RedemptionStatus =
    rawStatus === "approved" ||
    rawStatus === "rejected" ||
    rawStatus === "pending"
      ? rawStatus
      : "pending";

  return {
    id: String(row.id ?? ""),
    technicianId,
    technicianName:
      strVal(row, "technician_name") ||
      techNameMap.get(technicianId) ||
      "Technician",
    rewardId: strVal(row, "reward_id"),
    rewardTitle: strVal(row, "reward_title"),
    pointsCost: numVal(row, 0, "points_cost"),
    redeemedAt: formatRowDate(row.redeemed_at ?? row.created_at),
    referenceCode: strVal(row, "reference_code"),
    fulfillmentNote: strVal(row, "fulfillment_note") || undefined,
    status,
  };
}

// ============================================================================
// Live Supabase Fetching & Realtime Subscriptions (Zero localStorage Cache)
// ============================================================================

export interface LiveFetchResult {
  state: ClubState;
  errors: string[];
  syncedAt: string;
}

export async function fetchLiveClubState(
  existingCheckedChecklist: Record<string, string[]> = {},
): Promise<LiveFetchResult> {
  const syncedAt = new Date().toISOString();

  if (!supabase) {
    return {
      state: {
        ...createEmptyClubState(),
        checkedChecklistByTech: existingCheckedChecklist,
      },
      errors: [MISSING_SUPABASE_KEYS_ERROR],
      syncedAt,
    };
  }

  const errors: string[] = [];

  const [
    videosRes,
    promoRes,
    rewardsRes,
    modelsRes,
    checklistRes,
    techniciansRes,
    installationsRes,
    redemptionsRes,
  ] = await Promise.all([
    supabase
      .from("training_videos")
      .select("*")
      .order("episode", { ascending: false }),
    supabase.from("promo_banners").select("*").limit(1),
    supabase.from("rewards").select("*"),
    supabase.from("rac_models").select("*"),
    supabase.from("checklist_items").select("*"),
    supabase.from("technicians").select("*"),
    supabase.from("installations").select("*"),
    supabase.from("redemptions").select("*"),
  ]);

  let videoRows: DbRow[] = [];
  if (videosRes.error) {
    const fallbackVideos = await supabase.from("training_videos").select("*");
    if (fallbackVideos.error) {
      errors.push(`training_videos: ${fallbackVideos.error.message}`);
    } else {
      videoRows = (fallbackVideos.data ?? []) as DbRow[];
    }
  } else {
    videoRows = (videosRes.data ?? []) as DbRow[];
  }

  if (promoRes.error) errors.push(`promo_banners: ${promoRes.error.message}`);
  if (rewardsRes.error) errors.push(`rewards: ${rewardsRes.error.message}`);
  if (modelsRes.error) errors.push(`rac_models: ${modelsRes.error.message}`);
  if (checklistRes.error) {
    errors.push(`checklist_items: ${checklistRes.error.message}`);
  }
  if (techniciansRes.error) {
    errors.push(`technicians: ${techniciansRes.error.message}`);
  }
  if (installationsRes.error) {
    errors.push(`installations: ${installationsRes.error.message}`);
  }
  if (redemptionsRes.error) {
    errors.push(`redemptions: ${redemptionsRes.error.message}`);
  }

  const technicians = ((techniciansRes.data ?? []) as DbRow[]).map(
    mapTechnicianRow,
  );
  const techNameMap = new Map(technicians.map((t) => [t.id, t.displayName]));

  const promoRows = (promoRes.data ?? []) as DbRow[];
  const promoBanner: PromoBannerConfig =
    promoRows.length > 0
      ? mapPromoBannerRow(promoRows[0])
      : createEmptyClubState().promoBanner;

  const trainingVideos = videoRows
    .map(mapTrainingVideoRow)
    .sort((a, b) => b.episodeNumber - a.episodeNumber);

  const racModels = ((modelsRes.data ?? []) as DbRow[]).map(mapRacModelRow);
  const rewards = ((rewardsRes.data ?? []) as DbRow[]).map(mapRewardRow);
  const checklistItems = ((checklistRes.data ?? []) as DbRow[]).map(
    mapChecklistItemRow,
  );
  const installations = ((installationsRes.data ?? []) as DbRow[]).map((row) =>
    mapInstallationRow(row, techNameMap),
  );
  const redemptions = ((redemptionsRes.data ?? []) as DbRow[]).map((row) =>
    mapRedemptionRow(row, techNameMap),
  );

  return {
    state: {
      promoBanner,
      racModels,
      installations,
      rewards,
      redemptions,
      checklistItems,
      checkedChecklistByTech: existingCheckedChecklist,
      trainingVideos,
      technicians,
    },
    errors,
    syncedAt,
  };
}

export function subscribeToClubRealtime(
  onTableChanged: (table: RealtimeTableName) => void,
): () => void {
  if (!supabase) {
    return () => {};
  }

  const client = supabase;
  let channel = client.channel("lg-master-club-live-sync");

  for (const table of REALTIME_TABLES) {
    channel = channel.on(
      "postgres_changes",
      { event: "*", schema: "public", table },
      () => {
        onTableChanged(table);
      },
    );
  }

  channel.subscribe();

  return () => {
    void client.removeChannel(channel);
  };
}

// ============================================================================
// Authentication (Server-Verified Credentials + Supabase Auth)
// ============================================================================

export interface SignInResult {
  success: boolean;
  session?: AuthSession;
  authProvider?: "supabase" | "configured";
  token?: string;
  error?: string;
  setupRequired?: boolean;
}

export async function fetchAuthSession(bearerToken?: string | null): Promise<{
  session: AuthSession | null;
  authStatus: AuthConfigStatus | null;
}> {
  let serverSession: AuthSession | null = null;
  let authStatus: AuthConfigStatus | null = null;

  try {
    const headers: Record<string, string> = {
      "X-Requested-With": "LGMasterClub",
    };
    if (bearerToken) {
      headers.Authorization = `Bearer ${bearerToken}`;
    }

    const res = await fetch("/api/auth/session", {
      method: "GET",
      credentials: "same-origin",
      cache: "no-store",
      headers,
    });
    if (res.ok) {
      const data = (await res.json()) as {
        session?: AuthSession | null;
        authStatus?: AuthConfigStatus | null;
      };
      serverSession = data.session ?? null;
      authStatus = data.authStatus ?? null;
    }
  } catch {
    // Stay unauthenticated on transient network error
  }

  if (serverSession) {
    return { session: serverSession, authStatus };
  }

  if (supabase) {
    try {
      const { data } = await supabase.auth.getSession();
      const supaUser = data.session?.user;
      if (supaUser) {
        const metaRole =
          supaUser.app_metadata?.role ?? supaUser.user_metadata?.role;
        const role: AuthRole = metaRole === "admin" ? "admin" : "technician";
        const displayName =
          (typeof supaUser.user_metadata?.display_name === "string"
            ? supaUser.user_metadata.display_name
            : null) ||
          supaUser.email?.split("@")[0] ||
          (role === "admin" ? "GGear Admin" : "Technician");

        return {
          session: {
            role,
            technicianId: role === "technician" ? supaUser.id : undefined,
            email: supaUser.email ?? undefined,
            displayName,
          },
          authStatus,
        };
      }
    } catch {
      // Stay unauthenticated
    }
  }

  return { session: null, authStatus };
}

export async function signInTechnician(params: {
  identifier: string;
  password: string;
  technicians: TechnicianProfile[];
}): Promise<SignInResult> {
  const cleanId = params.identifier.trim();
  const cleanPwd = params.password;

  if (!cleanId || !cleanPwd.trim()) {
    return {
      success: false,
      error:
        "សូមបញ្ចូលលេខទូរស័ព្ទ/លេខសម្គាល់ជាង និង ពាក្យសម្ងាត់ (Phone/Technician ID and password are required).",
    };
  }

  const matchedTech = params.technicians.find(
    (t) =>
      t.phone.replace(/\s+/g, "") === cleanId.replace(/\s+/g, "") ||
      t.id === cleanId ||
      (t.username &&
        t.username.toLowerCase() === cleanId.replace(/^@/, "").toLowerCase()),
  );

  if (matchedTech && matchedTech.status === "pending") {
    return {
      success: false,
      error:
        "គណនីរបស់អ្នកកំពុងរង់ចាំការអនុម័តពី Admin (Your account is pending Admin approval).",
    };
  }
  if (matchedTech && matchedTech.status === "rejected") {
    return {
      success: false,
      error:
        "សំណើចុះឈ្មោះគណនីរបស់អ្នកត្រូវបានបដិសេធ សូមទាក់ទងក្រុមការងារ LG Master Installation",
    };
  }

  try {
    const res = await fetch("/api/auth/login", {
      method: "POST",
      credentials: "same-origin",
      headers: {
        "Content-Type": "application/json",
        "X-Requested-With": "LGMasterClub",
      },
      body: JSON.stringify({
        role: "technician",
        identifier: cleanId,
        password: cleanPwd,
      }),
    });

    const data = (await res.json()) as SignInResult;

    if (!res.ok || !data.success || !data.session) {
      return {
        success: false,
        error:
          data.error ??
          "លេខទូរស័ព្ទ/លេខសម្គាល់ជាង ឬ ពាក្យសម្ងាត់មិនត្រឹមត្រូវទេ (Invalid phone/ID or password).",
        setupRequired: Boolean(data.setupRequired),
      };
    }

    if (supabase && data.authProvider === "supabase" && cleanId.includes("@")) {
      try {
        await supabase.auth.signInWithPassword({
          email: cleanId,
          password: cleanPwd,
        });
      } catch {
        // Server HttpOnly session cookie is already active
      }
    }

    return {
      success: true,
      session: data.session,
      token: data.token,
    };
  } catch {
    return {
      success: false,
      error:
        "មិនអាចភ្ជាប់ទៅម៉ាស៊ីនមេផ្ទៀងផ្ទាត់បានទេ (Unable to reach authentication server).",
    };
  }
}

export async function signInAdmin(params: {
  emailOrUsername: string;
  password: string;
}): Promise<SignInResult> {
  const cleanUser = params.emailOrUsername.trim();
  const cleanPwd = params.password;

  if (!cleanUser || !cleanPwd.trim()) {
    return {
      success: false,
      error:
        "សូមបញ្ចូលអ៊ីមែល/ឈ្មោះអ្នកគ្រប់គ្រង និង ពាក្យសម្ងាត់ (Email/username and password are required).",
    };
  }

  try {
    const res = await fetch("/api/auth/login", {
      method: "POST",
      credentials: "same-origin",
      headers: {
        "Content-Type": "application/json",
        "X-Requested-With": "LGMasterClub",
      },
      body: JSON.stringify({
        role: "admin",
        identifier: cleanUser,
        password: cleanPwd,
      }),
    });

    const data = (await res.json()) as SignInResult;

    if (!res.ok || !data.success || !data.session) {
      return {
        success: false,
        error:
          data.error ??
          "អ៊ីមែល/ឈ្មោះអ្នកគ្រប់គ្រង ឬ ពាក្យសម្ងាត់មិនត្រឹមត្រូវទេ (Invalid email/username or password).",
        setupRequired: Boolean(data.setupRequired),
      };
    }

    if (
      supabase &&
      data.authProvider === "supabase" &&
      cleanUser.includes("@")
    ) {
      try {
        await supabase.auth.signInWithPassword({
          email: cleanUser,
          password: cleanPwd,
        });
      } catch {
        // Server HttpOnly session cookie is already active
      }
    }

    return {
      success: true,
      session: data.session,
      token: data.token,
    };
  } catch {
    return {
      success: false,
      error:
        "មិនអាចភ្ជាប់ទៅម៉ាស៊ីនមេផ្ទៀងផ្ទាត់បានទេ (Unable to reach authentication server).",
    };
  }
}

export async function claimInitialRolePassword(params: {
  role: AuthRole;
  adminEmail?: string;
  password: string;
}): Promise<{
  success: boolean;
  error?: string;
  authStatus?: AuthConfigStatus;
}> {
  try {
    const res = await fetch("/api/auth/setup", {
      method: "POST",
      credentials: "same-origin",
      headers: {
        "Content-Type": "application/json",
        "X-Requested-With": "LGMasterClub",
      },
      body: JSON.stringify(params),
    });
    const data = (await res.json()) as {
      success?: boolean;
      error?: string;
      authStatus?: AuthConfigStatus;
    };
    if (!res.ok || !data.success) {
      return {
        success: false,
        error:
          data.error ??
          "មិនអាចកំណត់ពាក្យសម្ងាត់ដំបូងបានទេ (Unable to save initial password).",
      };
    }
    return { success: true, authStatus: data.authStatus };
  } catch {
    return {
      success: false,
      error: "មិនអាចភ្ជាប់ទៅម៉ាស៊ីនមេបានទេ (Network error).",
    };
  }
}

export async function signOutSession(): Promise<void> {
  try {
    await fetch("/api/auth/logout", {
      method: "POST",
      credentials: "same-origin",
      headers: {
        "X-Requested-With": "LGMasterClub",
      },
    });
  } catch {
    // Ignore logout network errors
  }

  if (supabase) {
    try {
      await supabase.auth.signOut();
    } catch {
      // Ignore signout network errors
    }
  }
}

// ============================================================================
// Direct Supabase CRUD: Technician Operations & Self-Registration
// ============================================================================

export interface MutationResult<T = undefined> {
  success: boolean;
  error?: string;
  data?: T;
}

export async function registerTechnicianInSupabase(payload: {
  displayName: string;
  phone: string;
  username?: string;
  telegramId?: number;
}): Promise<MutationResult<TechnicianProfile>> {
  if (!supabase) {
    return { success: false, error: MISSING_SUPABASE_KEYS_ERROR };
  }

  const cleanPhone = payload.phone.trim();
  const cleanName = payload.displayName.trim();

  if (!cleanName || cleanPhone.length < 8) {
    return {
      success: false,
      error:
        "សូមបញ្ចូលឈ្មោះពេញ និង លេខទូរស័ព្ទឱ្យបានត្រឹមត្រូវ (Full name and valid phone required).",
    };
  }

  const { data: existingRows, error: checkErr } = await supabase
    .from("technicians")
    .select("id, status")
    .eq("phone", cleanPhone)
    .limit(1);

  if (checkErr) {
    return { success: false, error: `Supabase error: ${checkErr.message}` };
  }

  if (existingRows && existingRows.length > 0) {
    const existingStatus = String(existingRows[0].status ?? "approved");
    return {
      success: false,
      error:
        existingStatus === "pending"
          ? "លេខទូរស័ព្ទនេះបានចុះឈ្មោះរួចហើយ និងកំពុងរង់ចាំការអនុម័តពី Admin។"
          : "លេខទូរស័ព្ទនេះមានគណនីរួចហើយ សូមចូលប្រើប្រាស់ (Sign In)។",
    };
  }

  const { data, error } = await supabase
    .from("technicians")
    .insert({
      display_name: cleanName,
      phone: cleanPhone,
      username: payload.username?.trim().replace(/^@/, "") || null,
      telegram_id:
        payload.telegramId || Math.floor(100000000 + Math.random() * 900000000),
      role_badge_km: "ជាង",
      tier: "Silver",
      tier_name: "Silver",
      tier_label_km: getTierLabelKm("Silver"),
      points: 0,
      total_installations: 0,
      total_redeemed: 0,
      status: "pending",
    })
    .select()
    .single();

  if (error) {
    return {
      success: false,
      error: `មិនអាចចុះឈ្មោះបានទេ៖ ${error.message}`,
    };
  }

  return {
    success: true,
    data: data ? mapTechnicianRow(data as DbRow) : undefined,
  };
}

export async function adminCreateTechnicianInSupabase(payload: {
  displayName: string;
  phone: string;
  username?: string;
  tierName: TechnicianTier;
  initialPoints?: number;
}): Promise<MutationResult<TechnicianProfile>> {
  if (!supabase) {
    return { success: false, error: MISSING_SUPABASE_KEYS_ERROR };
  }

  const cleanName = payload.displayName.trim();
  const cleanPhone = payload.phone.trim();

  if (!cleanName || cleanPhone.length < 8) {
    return {
      success: false,
      error:
        "សូមបញ្ចូលឈ្មោះពេញ និង លេខទូរស័ព្ទឱ្យបានត្រឹមត្រូវ (Full name and valid phone required).",
    };
  }

  const { data: existingRows, error: checkErr } = await supabase
    .from("technicians")
    .select("id")
    .eq("phone", cleanPhone)
    .limit(1);

  if (checkErr) {
    return { success: false, error: `Supabase error: ${checkErr.message}` };
  }

  if (existingRows && existingRows.length > 0) {
    return {
      success: false,
      error:
        "លេខទូរស័ព្ទនេះមានគណនីជាងរួចហើយនៅក្នុងប្រព័ន្ធ (Phone already exists).",
    };
  }

  const startPoints = Math.max(0, Math.round(payload.initialPoints ?? 0));

  const { data, error } = await supabase
    .from("technicians")
    .insert({
      display_name: cleanName,
      phone: cleanPhone,
      username: payload.username?.trim().replace(/^@/, "") || null,
      telegram_id: Math.floor(100000000 + Math.random() * 900000000),
      role_badge_km: "ជាង",
      tier: payload.tierName,
      tier_name: payload.tierName,
      tier_label_km: getTierLabelKm(payload.tierName),
      points: startPoints,
      total_installations: 0,
      total_redeemed: 0,
      status: "approved",
    })
    .select()
    .single();

  if (error) {
    return {
      success: false,
      error: `មិនអាចបង្កើតគណនីជាងបានទេ៖ ${error.message}`,
    };
  }

  return {
    success: true,
    data: data ? mapTechnicianRow(data as DbRow) : undefined,
  };
}

// Updates an existing technician's admin-editable fields (points / tier / status).
// Signature matches the call site in ClubApp.tsx:
//   updateTechnicianAccountInSupabase(clubState, technicianId, updates)
export async function updateTechnicianAccountInSupabase(
  state: ClubState,
  technicianId: string,
  updates: {
    points?: number;
    tierName?: TechnicianTier;
    status?: TechnicianStatus;
  },
): Promise<MutationResult<TechnicianProfile>> {
  if (!supabase) {
    return { success: false, error: MISSING_SUPABASE_KEYS_ERROR };
  }

  const existing = state.technicians.find((t) => t.id === technicianId);
  if (!existing) {
    return {
      success: false,
      error: "រកមិនឃើញគណនីជាងនេះទេ (Technician not found).",
    };
  }

  const patch: Record<string, unknown> = {};
  if (updates.points !== undefined) {
    patch.points = Math.max(0, Math.round(updates.points));
  }
  if (updates.tierName !== undefined) {
    patch.tier = updates.tierName;
    patch.tier_name = updates.tierName;
    patch.tier_label_km = getTierLabelKm(updates.tierName);
  }
  if (updates.status !== undefined) {
    patch.status = updates.status;
  }

  if (Object.keys(patch).length === 0) {
    return { success: true, data: existing };
  }

  const { data, error } = await supabase
    .from("technicians")
    .update(patch)
    .eq("id", technicianId)
    .select()
    .single();

  if (error) {
    return { success: false, error: `Supabase update error: ${error.message}` };
  }

  return {
    success: true,
    data: data ? mapTechnicianRow(data as DbRow) : undefined,
  };
}

// Resets the client-side checklist state for one technician.
// Signature matches the call site in ClubApp.tsx:
//   resetChecklistForTechnicianState(prev, activeTechnician.id)
export function resetChecklistForTechnicianState(
  state: ClubState,
  technicianId: string,
): ClubState {
  if (!technicianId) return state;
  const next = { ...state.checkedChecklistByTech };
  delete next[technicianId];
  return { ...state, checkedChecklistByTech: next };
}

// Toggles a single checklist item for a technician in client-side state.
// Signature matches the call site in ClubApp.tsx:
//   toggleChecklistForTechnicianState(prev, activeTechnician.id, itemId)
export function toggleChecklistForTechnicianState(
  state: ClubState,
  technicianId: string,
  itemId: string,
): ClubState {
  if (!technicianId || !itemId) return state;
  const current = state.checkedChecklistByTech[technicianId] ?? [];
  const nextForTech = current.includes(itemId)
    ? current.filter((id) => id !== itemId)
    : [...current, itemId];
  return {
    ...state,
    checkedChecklistByTech: {
      ...state.checkedChecklistByTech,
      [technicianId]: nextForTech,
    },
  };
}

export async function claimSerialNumber(
  state: ClubState,
  payload: {
    technicianId: string;
    modelCode?: string;
    modelName?: string;
    serialNumber: string;
    basePoints?: number;
    bonusPoints?: number;
  },
): Promise<{
  success: boolean;
  error?: string;
  record?: InstallationRecord;
  newBalance?: number;
}> {
  if (!supabase) {
    return { success: false, error: MISSING_SUPABASE_KEYS_ERROR };
  }

  const normalizedSerial = payload.serialNumber.trim().toUpperCase();
  if (normalizedSerial.length < 6) {
    return {
      success: false,
      error:
        "លេខស៊េរីមិនត្រឹមត្រូវទេ — សូមបញ្ចូលយ៉ាងតិច ៦ តួអក្សរ (Invalid serial format).",
    };
  }

  const tech = state.technicians.find((t) => t.id === payload.technicianId);
  if (!tech) {
    return {
      success: false,
      error: "រកមិនឃើញគណនីជាងក្នុង Supabase ទេ (Technician not found).",
    };
  }

  // ១. ផ្ទៀងផ្ទាត់ Serial Number ក្នុងតារាង product_serials
  const { data: stockSerial, error: stockErr } = await supabase
    .from("product_serials")
    .select("id, serial_number, model_code, is_claimed, rac_models(*)")
    .eq("serial_number", normalizedSerial)
    .maybeSingle();

  if (stockErr) {
    return { success: false, error: `Supabase error: ${stockErr.message}` };
  }

  if (!stockSerial) {
    return {
      success: false,
      error: `លេខស៊េរី ${normalizedSerial} មិនមានក្នុងប្រព័ន្ធក្រុមហ៊ុនទេ (Serial not found in database).`,
    };
  }

  if (stockSerial.is_claimed) {
    return {
      success: false,
      error: `លេខស៊េរី ${normalizedSerial} ត្រូវបានស្កេនយកពិន្ទុរួចហើយ មិនអាចស្កេនម្ដងទៀតបានទេ! (Already Claimed).`,
    };
  }

  // ២. ចាក់សោ Serial Number ភ្លាមៗ (Atomic Update ការពារកុំឱ្យស្កេន ២ ដងព្រមគ្នា)
  const { data: lockedSerial, error: lockErr } = await supabase
    .from("product_serials")
    .update({
      is_claimed: true,
      claimed_by: tech.id,
      claimed_at: new Date().toISOString(),
    })
    .eq("id", stockSerial.id)
    .eq("is_claimed", false)
    .select("id")
    .maybeSingle();

  if (lockErr || !lockedSerial) {
    return {
      success: false,
      error: `លេខស៊េរី ${normalizedSerial} ត្រូវបានស្កេនរួចហើយ! (Serial already claimed).`,
    };
  }

  const rawModel = Array.isArray(stockSerial.rac_models)
    ? stockSerial.rac_models[0]
    : stockSerial.rac_models;

  const resolvedModelCode = String(
    rawModel?.code ?? stockSerial.model_code ?? payload.modelCode ?? "",
  );
  const resolvedModelName = String(
    rawModel?.name ?? payload.modelName ?? resolvedModelCode,
  );
  const resolvedBasePoints = Number(
    rawModel?.base_points ?? payload.basePoints ?? 0,
  );
  const resolvedBonusPoints = Number(
    rawModel?.bonus_points ?? payload.bonusPoints ?? 0,
  );
  const totalEarned = resolvedBasePoints + resolvedBonusPoints;

  // ៣. កត់ត្រាប្រវត្តិដំឡើងទៅតារាង installations
  const { data: insertedRow, error: insertErr } = await supabase
    .from("installations")
    .insert({
      technician_id: tech.id,
      model_code: resolvedModelCode,
      model_name: resolvedModelName,
      serial_number: normalizedSerial,
      base_points: resolvedBasePoints,
      bonus_points: resolvedBonusPoints,
      total_points: totalEarned,
      status: "verified",
    })
    .select()
    .single();

  if (insertErr || !insertedRow) {
    return {
      success: false,
      error: `មិនអាចរក្សាទុកលេខស៊េរីទៅ Supabase បានទេ: ${insertErr?.message ?? "Unknown error"}`,
    };
  }

  // ៤. បូកពិន្ទុ និងចំនួនដំឡើងជូនជាង
  const nextPoints = tech.points + totalEarned;
  const nextInstallCount = tech.totalInstallations + 1;

  const { error: techErr } = await supabase
    .from("technicians")
    .update({
      points: nextPoints,
      total_installations: nextInstallCount,
    })
    .eq("id", tech.id);

  if (techErr) {
    return {
      success: false,
      error: `បានកត់ត្រាលេខស៊េរី ប៉ុន្តែមិនអាចបូកពិន្ទុបានទេ: ${techErr.message}`,
    };
  }

  const record = mapInstallationRow(
    insertedRow as DbRow,
    new Map([[tech.id, tech.displayName]]),
  );

  return { success: true, record, newBalance: nextPoints };
}

export async function redeemReward(
  state: ClubState,
  payload: {
    technicianId: string;
    rewardId: string;
    fulfillmentNote?: string;
  },
): Promise<{
  success: boolean;
  error?: string;
  redemption?: RedemptionRecord;
}> {
  if (!supabase) {
    return { success: false, error: MISSING_SUPABASE_KEYS_ERROR };
  }

  const tech = state.technicians.find((t) => t.id === payload.technicianId);
  const reward = state.rewards.find((r) => r.id === payload.rewardId);

  if (!tech || !reward) {
    return {
      success: false,
      error:
        "រកមិនឃើញព័ត៌មានរង្វាន់ ឬ គណនីជាងទេ (Reward or technician not found).",
    };
  }
  if (reward.stock <= 0) {
    return { success: false, error: "រង្វាន់នេះអស់ស្តុកហើយ (Out of stock)." };
  }
  if (tech.points < reward.pointsCost) {
    return {
      success: false,
      error:
        "ពិន្ទុរបស់អ្នកមិនគ្រប់គ្រាន់សម្រាប់ដោះដូររង្វាន់នេះទេ (Insufficient points).",
    };
  }

  const referenceCode = `GGEAR-${Math.floor(10000 + Math.random() * 90000)}`;

  const { data: insertedRow, error: insertErr } = await supabase
    .from("redemptions")
    .insert({
      technician_id: tech.id,
      reward_id: reward.id,
      reward_title: reward.titleKm,
      points_cost: reward.pointsCost,
      reference_code: referenceCode,
      fulfillment_note: payload.fulfillmentNote?.trim() || null,
      status: "pending",
    })
    .select()
    .single();

  if (insertErr || !insertedRow) {
    return {
      success: false,
      error: `មិនអាចផ្ញើសំណើដោះដូរទៅ Supabase បានទេ: ${insertErr?.message ?? "Unknown error"}`,
    };
  }

  const [rewardUpdateRes, techUpdateRes] = await Promise.all([
    supabase
      .from("rewards")
      .update({ stock: Math.max(0, reward.stock - 1) })
      .eq("id", reward.id),
    supabase
      .from("technicians")
      .update({
        points: Math.max(0, tech.points - reward.pointsCost),
        total_redeemed: tech.totalRedeemed + 1,
      })
      .eq("id", tech.id),
  ]);

  if (rewardUpdateRes.error || techUpdateRes.error) {
    return {
      success: false,
      error: `Supabase update error: ${rewardUpdateRes.error?.message || techUpdateRes.error?.message}`,
    };
  }

  const redemption = mapRedemptionRow(
    insertedRow as DbRow,
    new Map([[tech.id, tech.displayName]]),
  );

  return { success: true, redemption };
}

// ============================================================================
// Direct Supabase CRUD: Admin CMS Operations (Zero localStorage)
// ============================================================================

export async function saveTrainingVideoToSupabase(payload: {
  id?: string | null;
  episode: number;
  title: string;
  duration: string;
  youtubeUrl: string;
  summary: string;
}): Promise<MutationResult<TrainingVideo>> {
  if (!supabase) {
    return { success: false, error: MISSING_SUPABASE_KEYS_ERROR };
  }

  const recordPayload = {
    episode: Math.max(1, Math.round(payload.episode)),
    title: payload.title.trim(),
    duration: payload.duration.trim() || "15 Min",
    youtube_url: payload.youtubeUrl.trim(),
    summary: payload.summary.trim(),
  };

  if (payload.id) {
    const { data, error } = await supabase
      .from("training_videos")
      .update(recordPayload)
      .eq("id", payload.id)
      .select()
      .single();

    if (error) {
      return {
        success: false,
        error: `Supabase update error: ${error.message}`,
      };
    }
    return {
      success: true,
      data: data ? mapTrainingVideoRow(data as DbRow) : undefined,
    };
  }

  const { data, error } = await supabase
    .from("training_videos")
    .insert(recordPayload)
    .select()
    .single();

  if (error) {
    return { success: false, error: `Supabase insert error: ${error.message}` };
  }
  return {
    success: true,
    data: data ? mapTrainingVideoRow(data as DbRow) : undefined,
  };
}

export async function deleteTrainingVideoFromSupabase(
  videoId: string,
): Promise<MutationResult> {
  if (!supabase) {
    return { success: false, error: MISSING_SUPABASE_KEYS_ERROR };
  }

  const { error } = await supabase
    .from("training_videos")
    .delete()
    .eq("id", videoId);

  if (error) {
    return { success: false, error: `Supabase delete error: ${error.message}` };
  }
  return { success: true };
}

export async function savePromoBannerToSupabase(
  banner: PromoBannerConfig,
): Promise<MutationResult<PromoBannerConfig>> {
  if (!supabase) {
    return { success: false, error: MISSING_SUPABASE_KEYS_ERROR };
  }

  const payload = {
    badge_km: banner.badgeKm.trim(),
    title_km: banner.titleKm.trim(),
    subtitle_km: banner.subtitleKm.trim(),
    date_range_km: banner.dateRangeKm.trim(),
    multiplier_badge_km: banner.multiplierBadgeKm.trim(),
  };

  if (banner.id) {
    const { data, error } = await supabase
      .from("promo_banners")
      .update(payload)
      .eq("id", banner.id)
      .select()
      .single();

    if (error) {
      return {
        success: false,
        error: `Supabase update error: ${error.message}`,
      };
    }
    return {
      success: true,
      data: data ? mapPromoBannerRow(data as DbRow) : undefined,
    };
  }

  const { data, error } = await supabase
    .from("promo_banners")
    .insert(payload)
    .select()
    .single();

  if (error) {
    return { success: false, error: `Supabase insert error: ${error.message}` };
  }
  return {
    success: true,
    data: data ? mapPromoBannerRow(data as DbRow) : undefined,
  };
}

export async function saveRacModelToSupabase(payload: {
  id?: string | null;
  code: string;
  name: string;
  series: string;
  capacity: string;
  basePoints: number;
  bonusPoints: number;
  serialPrefix: string;
  isDoublePromo: boolean;
}): Promise<MutationResult<RacModel>> {
  if (!supabase) {
    return { success: false, error: MISSING_SUPABASE_KEYS_ERROR };
  }

  const cleanCode = payload.code.trim().toUpperCase();
  const recordPayload = {
    code: cleanCode,
    name: payload.name.trim() || cleanCode,
    series: payload.series.trim() || "RAC",
    capacity: payload.capacity.trim() || "1.5 HP",
    base_points: Math.max(0, Math.round(payload.basePoints)),
    bonus_points: Math.max(0, Math.round(payload.bonusPoints)),
    serial_prefix: payload.serialPrefix.trim() || `LG-${cleanCode.slice(0, 6)}`,
    is_double_promo: payload.isDoublePromo,
  };

  if (payload.id) {
    const { data, error } = await supabase
      .from("rac_models")
      .update(recordPayload)
      .eq("id", payload.id)
      .select()
      .single();

    if (error) {
      return {
        success: false,
        error: `Supabase update error: ${error.message}`,
      };
    }
    return {
      success: true,
      data: data ? mapRacModelRow(data as DbRow) : undefined,
    };
  }

  const { data, error } = await supabase
    .from("rac_models")
    .upsert(recordPayload, { onConflict: "code" })
    .select()
    .single();

  if (error) {
    return { success: false, error: `Supabase insert error: ${error.message}` };
  }
  return {
    success: true,
    data: data ? mapRacModelRow(data as DbRow) : undefined,
  };
}

export async function deleteRacModelFromSupabase(
  modelId: string,
): Promise<MutationResult> {
  if (!supabase) {
    return { success: false, error: MISSING_SUPABASE_KEYS_ERROR };
  }

  const { error } = await supabase
    .from("rac_models")
    .delete()
    .eq("id", modelId);

  if (error) {
    return { success: false, error: `Supabase delete error: ${error.message}` };
  }
  return { success: true };
}

export async function saveRewardToSupabase(payload: {
  id?: string | null;
  titleKm: string;
  titleEn?: string;
  descriptionKm: string;
  pointsCost: number;
  stock: number;
  category: "apparel" | "voucher" | "gear";
  imageKey?: "polo" | "voucher" | "toolbag";
  imageUrl?: string;
  requiresDetail?: "phone" | "size";
  detailLabelKm?: string;
  detailPlaceholder?: string;
}): Promise<MutationResult<RewardItem>> {
  if (!supabase) {
    return { success: false, error: MISSING_SUPABASE_KEYS_ERROR };
  }

  const imageKey =
    payload.imageKey ??
    (payload.category === "apparel"
      ? "polo"
      : payload.category === "voucher"
        ? "voucher"
        : "toolbag");

  const recordPayload: Record<string, unknown> = {
    title_km: payload.titleKm.trim(),
    title_en: (payload.titleEn ?? payload.titleKm).trim(),
    description_km: payload.descriptionKm.trim(),
    points_cost: Math.max(1, Math.round(payload.pointsCost)),
    stock: Math.max(0, Math.round(payload.stock)),
    category: payload.category,
    image_key: imageKey,
    requires_detail: payload.requiresDetail ?? null,
    detail_label_km: payload.detailLabelKm?.trim() || null,
    detail_placeholder: payload.detailPlaceholder?.trim() || null,
  };

  if (payload.imageUrl && payload.imageUrl.trim()) {
    recordPayload.image_url = payload.imageUrl.trim();
  }

  if (payload.id) {
    const { data, error } = await supabase
      .from("rewards")
      .update(recordPayload)
      .eq("id", payload.id)
      .select()
      .single();

    if (error) {
      return {
        success: false,
        error: `Supabase update error: ${error.message}`,
      };
    }
    return {
      success: true,
      data: data ? mapRewardRow(data as DbRow) : undefined,
    };
  }

  const { data, error } = await supabase
    .from("rewards")
    .insert(recordPayload)
    .select()
    .single();

  if (error) {
    return { success: false, error: `Supabase insert error: ${error.message}` };
  }
  return {
    success: true,
    data: data ? mapRewardRow(data as DbRow) : undefined,
  };
}

export async function deleteRewardFromSupabase(
  rewardId: string,
): Promise<MutationResult> {
  if (!supabase) {
    return { success: false, error: MISSING_SUPABASE_KEYS_ERROR };
  }

  const { error } = await supabase.from("rewards").delete().eq("id", rewardId);

  if (error) {
    return { success: false, error: `Supabase delete error: ${error.message}` };
  }
  return { success: true };
}

export async function saveChecklistItemToSupabase(payload: {
  id?: string | null;
  textKm: string;
  specNote: string;
}): Promise<MutationResult<ChecklistItem>> {
  if (!supabase) {
    return { success: false, error: MISSING_SUPABASE_KEYS_ERROR };
  }

  const recordPayload = {
    text_km: payload.textKm.trim(),
    spec_note: payload.specNote.trim(),
  };

  if (payload.id) {
    const { data, error } = await supabase
      .from("checklist_items")
      .update(recordPayload)
      .eq("id", payload.id)
      .select()
      .single();

    if (error) {
      return {
        success: false,
        error: `Supabase update error: ${error.message}`,
      };
    }
    return {
      success: true,
      data: data ? mapChecklistItemRow(data as DbRow) : undefined,
    };
  }

  const { data, error } = await supabase
    .from("checklist_items")
    .insert(recordPayload)
    .select()
    .single();

  if (error) {
    return { success: false, error: `Supabase insert error: ${error.message}` };
  }
  return {
    success: true,
    data: data ? mapChecklistItemRow(data as DbRow) : undefined,
  };
}

export async function deleteChecklistItemFromSupabase(
  itemId: string,
): Promise<MutationResult> {
  if (!supabase) {
    return { success: false, error: MISSING_SUPABASE_KEYS_ERROR };
  }

  const { error } = await supabase
    .from("checklist_items")
    .delete()
    .eq("id", itemId);

  if (error) {
    return { success: false, error: `Supabase delete error: ${error.message}` };
  }
  return { success: true };
}

// ============================================================================
// Status Updates: Technician Approval / Installation / Redemption
// ============================================================================

export async function updateTechnicianStatusInSupabase(
  technicianId: string,
  status: TechnicianStatus,
): Promise<MutationResult<TechnicianProfile>> {
  if (!supabase) {
    return { success: false, error: MISSING_SUPABASE_KEYS_ERROR };
  }

  const { data, error } = await supabase
    .from("technicians")
    .update({ status })
    .eq("id", technicianId)
    .select()
    .single();

  if (error) {
    return { success: false, error: `Supabase update error: ${error.message}` };
  }

  return {
    success: true,
    data: data ? mapTechnicianRow(data as DbRow) : undefined,
  };
}

// Alias used by ClubApp.tsx for the admin approval flow.
export async function updateTechnicianApprovalStatusInSupabase(
  technicianId: string,
  status: TechnicianStatus,
): Promise<MutationResult<TechnicianProfile>> {
  return updateTechnicianStatusInSupabase(technicianId, status);
}

// Updates an installation record's status.
// Signature matches the call site in ClubApp.tsx:
//   updateInstallationStatusInSupabase(clubState, installationId, status)
export async function updateInstallationStatusInSupabase(
  state: ClubState,
  installationId: string,
  status: InstallationStatus,
): Promise<MutationResult<InstallationRecord>> {
  if (!supabase) {
    return { success: false, error: MISSING_SUPABASE_KEYS_ERROR };
  }

  const existing = state.installations.find((i) => i.id === installationId);

  const { data, error } = await supabase
    .from("installations")
    .update({ status })
    .eq("id", installationId)
    .select()
    .single();

  if (error) {
    return { success: false, error: `Supabase update error: ${error.message}` };
  }

  const techNameMap = existing
    ? new Map([[existing.technicianId, existing.technicianName]])
    : new Map<string, string>();

  return {
    success: true,
    data: data ? mapInstallationRow(data as DbRow, techNameMap) : undefined,
  };
}

// Updates a redemption request's status.
// On transition pending -> rejected, refunds the technician's points and
// restocks the reward (matches the "rejected and refunded" toast in ClubApp).
// Signature matches the call site in ClubApp.tsx:
//   updateRedemptionStatusInSupabase(clubState, redemptionId, status)
export async function updateRedemptionStatusInSupabase(
  state: ClubState,
  redemptionId: string,
  status: RedemptionStatus,
): Promise<MutationResult<RedemptionRecord>> {
  if (!supabase) {
    return { success: false, error: MISSING_SUPABASE_KEYS_ERROR };
  }

  const existing = state.redemptions.find((r) => r.id === redemptionId);
  if (!existing) {
    return {
      success: false,
      error: "រកមិនឃើញសំណើដោះដូរនេះទេ (Redemption not found).",
    };
  }

  const wasAlreadyRejected = existing.status === "rejected";
  const isNowRejected = status === "rejected";
  const shouldRefund = isNowRejected && !wasAlreadyRejected;

  const { data, error } = await supabase
    .from("redemptions")
    .update({ status })
    .eq("id", redemptionId)
    .select()
    .single();

  if (error) {
    return { success: false, error: `Supabase update error: ${error.message}` };
  }

  if (shouldRefund) {
    const tech = state.technicians.find(
      (t) => t.id === existing.technicianId,
    );
    const reward = state.rewards.find((r) => r.id === existing.rewardId);

    if (tech) {
      const { error: techErr } = await supabase
        .from("technicians")
        .update({
          points: tech.points + existing.pointsCost,
          total_redeemed: Math.max(0, tech.totalRedeemed - 1),
        })
        .eq("id", tech.id);

      if (techErr) {
        return {
          success: false,
          error: `បានបដិសេធ ប៉ុន្តែមិនអាចសងពិន្ទុវិញបានទេ: ${techErr.message}`,
        };
      }
    }

    if (reward) {
      await supabase
        .from("rewards")
        .update({ stock: reward.stock + 1 })
        .eq("id", reward.id);
    }
  }

  const techNameMap = new Map([
    [existing.technicianId, existing.technicianName],
  ]);

  return {
    success: true,
    data: data ? mapRedemptionRow(data as DbRow, techNameMap) : undefined,
  };
}

// ============================================================================
// Excel Bulk Import: 1 Product (rac_models) -> Multiple Serials (product_serials)
// ============================================================================

export interface ExcelSerialRow {
  model_code?: string;
  model_name?: string;
  series?: string;
  capacity?: string;
  serial_number?: string;
  base_points?: number | string;
  bonus_points?: number | string;
}

export interface ExcelImportResult {
  success: boolean;
  importedModels?: number;
  importedSerials?: number;
  error?: string;
}

export async function importSerialsFromExcelFile(
  file: File,
): Promise<ExcelImportResult> {
  if (!supabase) {
    return { success: false, error: MISSING_SUPABASE_KEYS_ERROR };
  }

  try {
    const buffer = await file.arrayBuffer();
    const workbook = XLSX.read(buffer, { type: "array" });
    const firstSheetName = workbook.SheetNames[0];
    if (!firstSheetName) {
      return {
        success: false,
        error: "មិនមាន Sheet ទិន្នន័យក្នុងឯកសារ Excel នេះទេ!",
      };
    }

    const worksheet = workbook.Sheets[firstSheetName];
    const rawRows = XLSX.utils.sheet_to_json<ExcelSerialRow>(worksheet, {
      defval: "",
    });

    if (!rawRows.length) {
      return {
        success: false,
        error: "ឯកសារ Excel ទទេ មិនមានទិន្នន័យទេ!",
      };
    }

    const modelMap = new Map<
      string,
      {
        code: string;
        name: string;
        series: string;
        capacity: string;
        base_points: number;
        bonus_points: number;
        serial_prefix: string;
        is_double_promo: boolean;
      }
    >();

    const serialMap = new Map<
      string,
      {
        serial_number: string;
        model_code: string;
      }
    >();

    for (const row of rawRows) {
      const code = String(row.model_code ?? "")
        .trim()
        .toUpperCase();
      const serial = String(row.serial_number ?? "")
        .trim()
        .toUpperCase();

      if (!code || !serial) continue;

      const name = String(row.model_name ?? "").trim() || code;
      const series = String(row.series ?? "").trim() || "RAC";
      const capacity = String(row.capacity ?? "").trim() || "1.5 HP";
      const basePoints = Number(row.base_points) || 0;
      const bonusPoints = Number(row.bonus_points) || 0;

      if (!modelMap.has(code)) {
        modelMap.set(code, {
          code,
          name,
          series,
          capacity,
          base_points: basePoints,
          bonus_points: bonusPoints,
          serial_prefix: `LG-${code.slice(0, 6)}`,
          is_double_promo: bonusPoints > 0,
        });
      }

      if (!serialMap.has(serial)) {
        serialMap.set(serial, {
          serial_number: serial,
          model_code: code,
        });
      }
    }

    const modelsPayload = Array.from(modelMap.values());
    const serialsPayload = Array.from(serialMap.values());

    if (modelsPayload.length === 0 || serialsPayload.length === 0) {
      return {
        success: false,
        error:
          'រកមិនឃើញ Column "model_code" និង "serial_number" ក្នុងឯកសារ Excel ទេ!',
      };
    }

    const { error: modelErr } = await supabase
      .from("rac_models")
      .upsert(modelsPayload, { onConflict: "code" });

    if (modelErr) {
      return {
        success: false,
        error: `មិនអាចបញ្ចូល Product Models បានទេ៖ ${modelErr.message}`,
      };
    }

    const CHUNK_SIZE = 500;
    for (let i = 0; i < serialsPayload.length; i += CHUNK_SIZE) {
      const chunk = serialsPayload.slice(i, i + CHUNK_SIZE);
      const { error: serialErr } = await supabase
        .from("product_serials")
        .upsert(chunk, {
          onConflict: "serial_number",
          ignoreDuplicates: true,
        });

      if (serialErr) {
        return {
          success: false,
          error: `មិនអាចបញ្ចូល Serial Numbers បានទេ៖ ${serialErr.message}`,
        };
      }
    }

    return {
      success: true,
      importedModels: modelsPayload.length,
      importedSerials: serialsPayload.length,
    };
  } catch (err) {
    return {
      success: false,
      error:
        err instanceof Error
          ? `កំហុសអានឯកសារ Excel៖ ${err.message}`
          : "មិនអាចអានឯកសារ Excel បានទេ",
    };
  }
}