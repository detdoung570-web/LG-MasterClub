import type { SupabaseClient } from '@supabase/supabase-js';
import {
  createClient as createSupabaseBrowserClient,
  getSupabasePublicConfig,
} from '@/utils/supabase/client';
import {
  getTierLabelKm,
  REWARD_IMAGE_MAP,
  VIDEO_COVER_IMAGE,
} from '@/lib/clubData';
import type {
  AuthConfigStatus,
  AuthRole,
  AuthSession,
  ChecklistItem,
  ClubState,
  InstallationRecord,
  InstallationStatus,
  PointsTableModelRecord,
  ProductSerialRecord,
  PromoBannerConfig,
  PromotionRecord,
  PromotionStatus,
  RacModel,
  RedemptionRecord,
  RedemptionStatus,
  RewardItem,
  TechnicianProfile,
  TechnicianStatus,
  TechnicianTier,
  TrainingVideo,
} from '@/types/club';
import {
  parsePointsValue,
  parsePositiveOptionPrice,
  sumPointsValue,
} from '@/lib/pointsUtils';
import {
  buildPromotionSummaryKm,
  computeEffectivePromotionStatus,
} from '@/lib/promoUtils';
import {
  parseRacSerialSpreadsheet,
  type ParsedSpreadsheetResult,
  type SerialImportSyncResult,
  type SerialSyncProgress,
} from '@/lib/racSerialImport';

const { isConfigured: hasValidSupabaseEnv } = getSupabasePublicConfig();

export const isSupabaseConfigured = hasValidSupabaseEnv;

export const MISSING_SUPABASE_KEYS_ERROR =
  'មិនទាន់បានកំណត់ Supabase Keys ទេ (Missing NEXT_PUBLIC_SUPABASE_URL or NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY).';

export const supabase: SupabaseClient | null = hasValidSupabaseEnv
  ? createSupabaseBrowserClient()
  : null;

export const REALTIME_TABLES = [
  'training_videos',
  'promo_banners',
  'promotions',
  'rewards',
  'rac_models',
  'points_table_models',
  'product_serials',
  'checklist_items',
  'technicians',
  'installations',
  'redemptions',
] as const;

export type RealtimeTableName = (typeof REALTIME_TABLES)[number];

export function createEmptyClubState(): ClubState {
  return {
    promoBanner: {
      badgeKm: '',
      titleKm: '',
      subtitleKm: '',
      dateRangeKm: '',
      multiplierBadgeKm: '',
    },
    promotions: [],
    racModels: [],
    pointsTableModels: [],
    productSerials: [],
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

function formatRowDate(raw: unknown): string {
  if (typeof raw === 'string' && raw.trim()) {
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
    if (typeof val === 'string' && val.trim().length > 0) {
      return val;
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

function mapTrainingVideoRow(row: DbRow): TrainingVideo {
  return {
    id: String(row.id ?? ''),
    season: numVal(row, 1, 'season'),
    episodeNumber: numVal(row, 1, 'episode', 'episode_number'),
    titleKm: strVal(row, 'title', 'title_km'),
    durationLabel: strVal(row, 'duration', 'duration_label') || '15 Min',
    categoryLabel:
      strVal(row, 'category', 'category_label') || 'Technical Video',
    summaryKm: strVal(row, 'summary', 'summary_km'),
    videoUrl: strVal(row, 'youtube_url', 'video_url'),
    coverImage: VIDEO_COVER_IMAGE,
  };
}

function mapPromoBannerRow(row: DbRow): PromoBannerConfig {
  return {
    id: row.id !== undefined && row.id !== null ? String(row.id) : undefined,
    badgeKm: strVal(row, 'badge_km', 'badge'),
    titleKm: strVal(row, 'title_km', 'title'),
    subtitleKm: strVal(row, 'subtitle_km', 'subtitle'),
    dateRangeKm: strVal(row, 'date_range_km', 'date_range'),
    multiplierBadgeKm: strVal(row, 'multiplier_badge_km', 'multiplier_badge'),
  };
}

function mapPromotionRowClient(row: DbRow): PromotionRecord {
  const rawStatus = strVal(row, 'status').toLowerCase();
  const isActive =
    typeof row.is_active === 'boolean'
      ? row.is_active
      : typeof row.isActive === 'boolean'
        ? row.isActive
        : undefined;

  const status: PromotionStatus =
    rawStatus === 'scheduled' ||
    rawStatus === 'active' ||
    rawStatus === 'expired' ||
    rawStatus === 'ended'
      ? rawStatus
      : isActive === false
        ? 'ended'
        : 'active';

  const bonusPoints = parsePointsValue(row.bonus_points ?? row.bonusPoints, 0);
  const modelCodes = Array.isArray(row.model_codes)
    ? row.model_codes.map((c) => String(c ?? '').trim().toUpperCase()).filter(Boolean)
    : [];
  const modelIds = Array.isArray(row.model_ids)
    ? row.model_ids.map((c) => String(c ?? '').trim()).filter(Boolean)
    : [];
  const multiplierBadgeKm = strVal(row, 'multiplier_badge_km', 'multiplierBadgeKm');

  return {
    id: String(row.id ?? ''),
    badgeKm: strVal(row, 'badge_km', 'badgeKm'),
    titleKm: strVal(row, 'title_km', 'titleKm'),
    subtitleKm: strVal(row, 'subtitle_km', 'subtitleKm'),
    multiplierBadgeKm,
    bonusPoints,
    modelCodes,
    modelIds,
    startDate: strVal(row, 'start_date', 'start_at', 'startDate'),
    endDate: strVal(row, 'end_date', 'end_at', 'endDate'),
    timezone: strVal(row, 'timezone') || 'Asia/Phnom_Penh',
    status,
    isActive,
    summaryKm:
      strVal(row, 'summary_km', 'summaryKm') ||
      buildPromotionSummaryKm(modelCodes, bonusPoints, multiplierBadgeKm),
    createdBy: strVal(row, 'created_by', 'createdBy') || undefined,
    endedAt: strVal(row, 'ended_at', 'endedAt') || undefined,
    createdAt: strVal(row, 'created_at', 'createdAt') || new Date().toISOString(),
    updatedAt: strVal(row, 'updated_at', 'updatedAt') || undefined,
  };
}

function mapRacModelRow(row: DbRow): RacModel {
  const basePoints = numVal(row, 0, 'base_points', 'basePoints');
  const bonusPoints = numVal(row, 0, 'bonus_points', 'bonusPoints');
  const code = strVal(row, 'code', 'model_code').trim().toUpperCase();
  const displayName = strVal(row, 'display_name', 'displayName') || undefined;
  return {
    id: String(row.id ?? ''),
    code,
    name: strVal(row, 'name', 'model_name') || code,
    displayName,
    series: strVal(row, 'series') || 'VM Series',
    capacity: strVal(row, 'capacity') || '1.0 HP',
    basePoints,
    bonusPoints,
    serialPrefix: strVal(row, 'serial_prefix', 'serialPrefix') || `LG-${code.slice(0, 6)}`,
    isDoublePromo:
      typeof row.is_double_promo === 'boolean'
        ? row.is_double_promo
        : bonusPoints > 0,
  };
}

function inferHpLabelFromRacRowClient(row: DbRow): string {
  const explicitHp = strVal(row, 'hp_label', 'hpLabel').trim();
  if (explicitHp) return explicitHp;

  const rawCapacity = strVal(row, 'capacity').trim();
  const rawName = strVal(row, 'name', 'model_name').trim();
  const isPlaceholder =
    !rawCapacity || rawCapacity.replace(/\s+/g, '').toUpperCase() === '1.0HP';

  if (isPlaceholder && rawName) {
    const match = rawName.match(/(\d+(?:\.\d+)?)\s*HP/i);
    if (match) {
      const n = Number(match[1]);
      if (Number.isFinite(n) && n > 0) {
        return `${Number.isInteger(n) ? String(n) : String(n)}HP`;
      }
    }
  }
  if (rawCapacity) return rawCapacity.replace(/\s+/g, '');
  return '1HP';
}

function parseSortOrderFromRacRowClient(row: DbRow, fallback: number): number {
  const explicit = row.sort_order ?? row.sortOrder;
  if (typeof explicit === 'number' && Number.isFinite(explicit) && explicit >= 1) {
    return Math.round(explicit);
  }
  if (typeof explicit === 'string' && explicit.trim() !== '') {
    const parsed = Number(explicit);
    if (Number.isFinite(parsed) && parsed >= 1) return Math.round(parsed);
  }
  const rawPrefix = strVal(row, 'prefix').trim();
  if (rawPrefix.startsWith('PT_ORDER:')) {
    const parsed = Number(rawPrefix.slice('PT_ORDER:'.length));
    if (Number.isFinite(parsed) && parsed >= 1) return Math.round(parsed);
  }
  return fallback;
}

function sortPointsTableRecordsClient(
  rows: PointsTableModelRecord[]
): PointsTableModelRecord[] {
  return [...rows].sort((a, b) => {
    if (a.sortOrder !== b.sortOrder) return a.sortOrder - b.sortOrder;
    const ta = a.createdAt ? new Date(a.createdAt).getTime() : 0;
    const tb = b.createdAt ? new Date(b.createdAt).getTime() : 0;
    if (Number.isFinite(ta) && Number.isFinite(tb) && ta !== tb) return ta - tb;
    return a.modelCode.localeCompare(b.modelCode);
  });
}

function mapProductSerialRow(
  row: DbRow,
  modelById: Map<string, { code: string; name: string }>
): ProductSerialRecord {
  const modelId = strVal(row, 'model_id', 'rac_model_id') || undefined;
  const matchedModel = modelId ? modelById.get(modelId) : undefined;
  const modelCode =
    strVal(row, 'model_code', 'code').toUpperCase() ||
    matchedModel?.code.toUpperCase() ||
    '';
  const modelName =
    strVal(row, 'model_name', 'name') || matchedModel?.name || undefined;

  const rawStatus = strVal(row, 'status').toLowerCase().trim();
  const isClaimed =
    typeof row.is_claimed === 'boolean'
      ? row.is_claimed
      : rawStatus === 'claimed';

  return {
    id: String(row.id ?? ''),
    serialNumber: strVal(row, 'serial_number', 'serial').toUpperCase(),
    modelId,
    modelCode,
    modelName,
    status: rawStatus || (isClaimed ? 'claimed' : 'available'),
    isClaimed,
    createdAt: strVal(row, 'created_at') || undefined,
  };
}

function isMissingRelationError(error: { code?: string; message?: string }): boolean {
  const msg = (error.message ?? '').toLowerCase();
  return (
    error.code === '42P01' ||
    error.code === 'PGRST205' ||
    msg.includes('does not exist') ||
    msg.includes('could not find the table')
  );
}

async function fetchAllProductSerialRowsClient(
  client: SupabaseClient
): Promise<{ rows: DbRow[]; error?: string }> {
  const allRows: DbRow[] = [];
  const pageSize = 1000;

  for (let page = 0; page < 10; page += 1) {
    const from = page * pageSize;
    const to = from + pageSize - 1;
    const { data, error } = await client
      .from('product_serials')
      .select('*')
      .order('created_at', { ascending: false })
      .range(from, to);

    if (error) {
      if (isMissingRelationError(error)) {
        return { rows: [] };
      }
      const fallback = await client
        .from('product_serials')
        .select('*')
        .range(from, to);
      if (fallback.error) {
        if (isMissingRelationError(fallback.error)) {
          return { rows: [] };
        }
        return { rows: allRows, error: fallback.error.message };
      }
      const chunk = (fallback.data ?? []) as DbRow[];
      allRows.push(...chunk);
      if (chunk.length < pageSize) break;
      continue;
    }

    const chunk = (data ?? []) as DbRow[];
    allRows.push(...chunk);
    if (chunk.length < pageSize) break;
  }

  return { rows: allRows };
}

function mapRewardRow(row: DbRow): RewardItem {
  const rawCategory = strVal(row, 'category').toLowerCase();
  const category: 'apparel' | 'voucher' | 'gear' =
    rawCategory === 'apparel' || rawCategory === 'voucher' || rawCategory === 'gear'
      ? rawCategory
      : 'gear';

  const rawImageKey = strVal(row, 'image_key');
  const imageKey: 'polo' | 'voucher' | 'toolbag' =
    rawImageKey === 'polo' || rawImageKey === 'voucher' || rawImageKey === 'toolbag'
      ? rawImageKey
      : category === 'apparel'
        ? 'polo'
        : category === 'voucher'
          ? 'voucher'
          : 'toolbag';

  const rawRequires = strVal(row, 'requires_detail');
  const requiresDetail =
    rawRequires === 'phone' || rawRequires === 'size' ? rawRequires : undefined;

  const customImageUrl = strVal(row, 'image_url', 'image');

  const rawOptionPrice =
    row.option_price ?? row.price_usd ?? row.price ?? row.equivalent_usd;
  const optionPrice = parsePositiveOptionPrice(rawOptionPrice);

  const titleKm = strVal(row, 'title_km', 'title');
  return {
    id: String(row.id ?? ''),
    titleKm,
    titleEn: strVal(row, 'title_en') || titleKm,
    descriptionKm: strVal(row, 'description_km', 'description'),
    pointsCost: numVal(row, 100, 'points_cost', 'points'),
    optionPrice: optionPrice ?? undefined,
    stock: numVal(row, 0, 'stock'),
    category,
    imageKey,
    image: customImageUrl || REWARD_IMAGE_MAP[imageKey],
    requiresDetail,
    detailLabelKm: strVal(row, 'detail_label_km') || undefined,
    detailPlaceholder: strVal(row, 'detail_placeholder') || undefined,
  };
}

function mapChecklistItemRow(row: DbRow): ChecklistItem {
  return {
    id: String(row.id ?? ''),
    textKm: strVal(row, 'text_km', 'text', 'title'),
    specNote: strVal(row, 'spec_note', 'note', 'description'),
  };
}

function mapTechnicianRow(row: DbRow): TechnicianProfile {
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

  return {
    id: String(row.id ?? ''),
    authUserId: strVal(row, 'auth_user_id') || undefined,
    email: strVal(row, 'email').toLowerCase() || undefined,
    telegramId: numVal(row, 0, 'telegram_id'),
    phone: strVal(row, 'phone'),
    displayName: strVal(row, 'display_name', 'name', 'username') || 'Technician',
    username: strVal(row, 'username') || undefined,
    department: strVal(row, 'department', 'shop_location', 'location') || undefined,
    photoUrl: strVal(row, 'photo_url', 'avatar_url') || undefined,
    roleBadgeKm: strVal(row, 'role_badge_km') || 'ជាង',
    tierName,
    tierLabelKm: strVal(row, 'tier_label_km') || getTierLabelKm(tierName),
    points: numVal(row, 0, 'points'),
    totalInstallations: numVal(row, 0, 'total_installations'),
    totalRedeemed: numVal(row, 0, 'total_redeemed'),
    status,
    passwordUpdatedAt: strVal(row, 'password_updated_at') || undefined,
    createdAt: strVal(row, 'created_at') || undefined,
  };
}

function mapInstallationRow(
  row: DbRow,
  techNameMap: Map<string, string>
): InstallationRecord {
  const technicianId = strVal(row, 'technician_id');
  const rawStatus = strVal(row, 'status').toLowerCase().trim();
  const status: InstallationStatus =
    rawStatus === 'approved' ||
    rawStatus === 'successed' ||
    rawStatus === 'succeeded' ||
    rawStatus === 'verified'
      ? 'approved'
      : rawStatus === 'rejected'
        ? 'rejected'
        : 'pending';

  const basePoints = parsePointsValue(numVal(row, 0, 'base_points'), 0);
  const bonusPoints = parsePointsValue(numVal(row, 0, 'bonus_points'), 0);
  const combinedPoints = sumPointsValue(basePoints, bonusPoints);
  const rawPending = parsePointsValue(
    numVal(
      row,
      combinedPoints,
      'points_awarded',
      'pending_points',
      'total_points',
      'points_earned',
      'points'
    ),
    combinedPoints
  );
  const pendingPoints =
    rawPending > 0 || combinedPoints === 0 ? rawPending : combinedPoints;
  const rawAwarded = parsePointsValue(
    numVal(row, 0, 'points_awarded'),
    0
  );
  const rawTotal = parsePointsValue(
    numVal(row, 0, 'total_points', 'points_earned', 'points'),
    0
  );
  const pointsAwarded =
    rawAwarded > 0
      ? rawAwarded
      : rawTotal > 0
        ? rawTotal
        : pendingPoints > 0
          ? pendingPoints
          : combinedPoints;
  const totalPoints =
    status === 'rejected'
      ? 0
      : status === 'pending'
        ? rawTotal
        : rawTotal > 0
          ? rawTotal
          : pointsAwarded;
  const resolvedRejectReason =
    strVal(row, 'reject_reason', 'rejection_reason') || undefined;

  return {
    id: String(row.id ?? ''),
    technicianId,
    technicianName:
      strVal(row, 'technician_name') ||
      techNameMap.get(technicianId) ||
      'Technician',
    modelCode: strVal(row, 'model_code'),
    modelName: strVal(row, 'model_name') || strVal(row, 'model_code'),
    serialNumber: strVal(row, 'serial_number'),
    installedAt: formatRowDate(row.installed_at ?? row.created_at),
    basePoints,
    bonusPoints,
    totalPoints,
    pointsAwarded,
    pendingPoints,
    referenceImageUrl:
      strVal(row, 'reference_image_url', 'reference_photo_url', 'photo_url') ||
      undefined,
    referencePhotoUrl:
      strVal(row, 'reference_image_url', 'reference_photo_url', 'photo_url') ||
      undefined,
    serialPhotoUrl: strVal(row, 'serial_photo_url') || undefined,
    reviewedAt: row.reviewed_at ? formatRowDate(row.reviewed_at) : undefined,
    reviewedBy: strVal(row, 'reviewed_by') || undefined,
    rejectReason: resolvedRejectReason,
    rejectionReason: resolvedRejectReason,
    status,
  };
}

function mapRedemptionRow(
  row: DbRow,
  techNameMap: Map<string, string>
): RedemptionRecord {
  const technicianId = strVal(row, 'technician_id');
  const rawStatus = strVal(row, 'status').toLowerCase();
  const status: RedemptionStatus =
    rawStatus === 'approved' || rawStatus === 'rejected' || rawStatus === 'pending'
      ? rawStatus
      : 'pending';

  return {
    id: String(row.id ?? ''),
    technicianId,
    technicianName:
      strVal(row, 'technician_name') ||
      techNameMap.get(technicianId) ||
      'Technician',
    rewardId: strVal(row, 'reward_id'),
    rewardTitle: strVal(row, 'reward_title'),
    pointsCost: numVal(row, 0, 'points_cost'),
    redeemedAt: formatRowDate(row.redeemed_at ?? row.created_at),
    referenceCode: strVal(row, 'reference_code'),
    fulfillmentNote: strVal(row, 'fulfillment_note') || undefined,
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

let lastAutoPromoSyncAt = 0;
let inFlightPromoSync: Promise<PromotionRecord[] | null> | null = null;

export async function fetchLiveClubState(
  existingCheckedChecklist: Record<string, string[]> = {}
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
    promotionsRes,
    rewardsRes,
    modelsRes,
    pointsTableRes,
    serialsRes,
    checklistRes,
    techniciansRes,
    installationsRes,
    redemptionsRes,
  ] = await Promise.all([
    supabase
      .from('training_videos')
      .select('*')
      .order('episode', { ascending: false }),
    supabase.from('promo_banners').select('*').limit(1),
    supabase
      .from('promotions')
      .select('*')
      .order('created_at', { ascending: false }),
    supabase.from('rewards').select('*'),
    supabase.from('rac_models').select('*').order('created_at', { ascending: true }),
    supabase
      .from('points_table_models')
      .select('*')
      .order('sort_order', { ascending: true })
      .order('created_at', { ascending: true }),
    fetchAllProductSerialRowsClient(supabase),
    supabase.from('checklist_items').select('*'),
    supabase.from('technicians').select('*'),
    supabase
      .from('installations')
      .select('*')
      .order('created_at', { ascending: false }),
    supabase.from('redemptions').select('*'),
  ]);

  let videoRows: DbRow[] = [];
  if (videosRes.error) {
    const fallbackVideos = await supabase.from('training_videos').select('*');
    if (fallbackVideos.error) {
      errors.push(`training_videos: ${fallbackVideos.error.message}`);
    } else {
      videoRows = (fallbackVideos.data ?? []) as DbRow[];
    }
  } else {
    videoRows = (videosRes.data ?? []) as DbRow[];
  }

  let installationRows: DbRow[] = [];
  if (installationsRes.error) {
    const fallbackInst = await supabase.from('installations').select('*');
    if (fallbackInst.error) {
      errors.push(`installations: ${fallbackInst.error.message}`);
    } else {
      installationRows = (fallbackInst.data ?? []) as DbRow[];
    }
  } else {
    installationRows = (installationsRes.data ?? []) as DbRow[];
  }

  if (promoRes.error) errors.push(`promo_banners: ${promoRes.error.message}`);
  if (promotionsRes.error && !isMissingRelationError(promotionsRes.error)) {
    errors.push(`promotions: ${promotionsRes.error.message}`);
  }
  if (rewardsRes.error) errors.push(`rewards: ${rewardsRes.error.message}`);
  if (modelsRes.error) errors.push(`rac_models: ${modelsRes.error.message}`);
  if (pointsTableRes.error && !isMissingRelationError(pointsTableRes.error)) {
    errors.push(`points_table_models: ${pointsTableRes.error.message}`);
  }
  if (serialsRes.error) errors.push(`product_serials: ${serialsRes.error}`);
  if (checklistRes.error) {
    errors.push(`checklist_items: ${checklistRes.error.message}`);
  }
  if (techniciansRes.error) {
    errors.push(`technicians: ${techniciansRes.error.message}`);
  }
  if (redemptionsRes.error) {
    errors.push(`redemptions: ${redemptionsRes.error.message}`);
  }

  const technicians = ((techniciansRes.data ?? []) as DbRow[]).map(
    mapTechnicianRow
  );
  const techNameMap = new Map(technicians.map((t) => [t.id, t.displayName]));

  const promoRows = (promoRes.data ?? []) as DbRow[];
  const promoBanner: PromoBannerConfig =
    promoRows.length > 0
      ? mapPromoBannerRow(promoRows[0])
      : createEmptyClubState().promoBanner;

  let promotions: PromotionRecord[] = promotionsRes.error
    ? []
    : ((promotionsRes.data ?? []) as DbRow[]).map(mapPromotionRowClient);

  let rawModelRows = (modelsRes.data ?? []) as DbRow[];

  // If any promotion crossed its startDate or endDate, ask server to sync status & reset bonus_points
  const nowMs = Date.now();
  const hasLifecycleDrift = promotions.some(
    (promo) => computeEffectivePromotionStatus(promo, nowMs) !== promo.status
  );
  if (
    hasLifecycleDrift &&
    typeof window !== 'undefined' &&
    (inFlightPromoSync !== null || nowMs - lastAutoPromoSyncAt > 1000)
  ) {
    if (!inFlightPromoSync) {
      lastAutoPromoSyncAt = nowMs;
      inFlightPromoSync = (async () => {
        try {
          const syncRes = await fetch('/api/promotions/sync', {
            method: 'POST',
            credentials: 'same-origin',
            cache: 'no-store',
            headers: { 'X-Requested-With': 'LGMasterClub' },
          });
          if (!syncRes.ok) return null;
          const syncJson = (await syncRes.json()) as {
            success?: boolean;
            promotions?: PromotionRecord[];
          };
          if (syncJson.success && Array.isArray(syncJson.promotions)) {
            return syncJson.promotions;
          }
          return null;
        } catch {
          return null;
        } finally {
          inFlightPromoSync = null;
        }
      })();
    }

    const syncedPromos = await inFlightPromoSync;
    if (syncedPromos) {
      promotions = syncedPromos;
      const refreshedModels = await supabase.from('rac_models').select('*');
      if (!refreshedModels.error && Array.isArray(refreshedModels.data)) {
        rawModelRows = refreshedModels.data as DbRow[];
      }
    }
  }

  const trainingVideos = videoRows
    .map(mapTrainingVideoRow)
    .sort((a, b) => b.episodeNumber - a.episodeNumber);

  const rawRacModels = rawModelRows.map(mapRacModelRow);
  const modelByIdMap = new Map(
    rawRacModels.map((m) => [m.id, { code: m.code, name: m.name }])
  );
  const productSerials = serialsRes.rows.map((r) =>
    mapProductSerialRow(r, modelByIdMap)
  );

  const countsByModelId = new Map<string, number>();
  const countsByModelCode = new Map<string, number>();
  for (const serial of productSerials) {
    if (serial.modelId) {
      countsByModelId.set(
        serial.modelId,
        (countsByModelId.get(serial.modelId) ?? 0) + 1
      );
    } else if (serial.modelCode) {
      const codeKey = serial.modelCode.trim().toUpperCase();
      countsByModelCode.set(codeKey, (countsByModelCode.get(codeKey) ?? 0) + 1);
    }
  }

  const racModels = rawRacModels.map((model) => ({
    ...model,
    serialCount:
      (countsByModelId.get(model.id) ?? 0) +
      (countsByModelCode.get(model.code.trim().toUpperCase()) ?? 0),
  }));

  const racBonusByCode = new Map<string, { id: string; bonusPoints: number }>();
  for (const m of racModels) {
    racBonusByCode.set(m.code.trim().toUpperCase(), {
      id: m.id,
      bonusPoints: m.bonusPoints,
    });
  }

  const pointsTableModels: PointsTableModelRecord[] =
    !pointsTableRes.error
      ? sortPointsTableRecordsClient(
          ((pointsTableRes.data ?? []) as DbRow[])
            .map((row, idx): PointsTableModelRecord => {
              const modelCode = strVal(
                row,
                'model_code',
                'modelCode',
                'code'
              )
                .trim()
                .toUpperCase();
              const matchedRac = racBonusByCode.get(modelCode);
              return {
                id: String(row.id ?? ''),
                sortOrder: Math.max(
                  1,
                  Math.round(numVal(row, idx + 1, 'sort_order', 'sortOrder'))
                ),
                modelCode,
                hpLabel:
                  strVal(row, 'hp_label', 'hpLabel', 'capacity').trim() || '1HP',
                points: parsePointsValue(row.points ?? row.base_points, 0),
                bonusPoints: matchedRac?.bonusPoints ?? 0,
                isActive:
                  typeof row.is_active === 'boolean' ? row.is_active : true,
                racModelId:
                  strVal(row, 'rac_model_id', 'racModelId').trim() ||
                  matchedRac?.id,
                createdAt:
                  strVal(row, 'created_at', 'createdAt').trim() || undefined,
                updatedAt:
                  strVal(row, 'updated_at', 'updatedAt').trim() || undefined,
              };
            })
            .filter((item) => item.modelCode.length > 0 && item.isActive)
        )
      : sortPointsTableRecordsClient(
          rawModelRows
            .map((row, idx): PointsTableModelRecord => {
              const modelCode = strVal(row, 'code', 'model_code')
                .trim()
                .toUpperCase();
              return {
                id: String(row.id ?? ''),
                sortOrder: parseSortOrderFromRacRowClient(row, idx + 1),
                modelCode,
                hpLabel: inferHpLabelFromRacRowClient(row),
                points: parsePointsValue(row.base_points ?? row.basePoints, 0),
                bonusPoints: parsePointsValue(
                  row.bonus_points ?? row.bonusPoints,
                  0
                ),
                isActive:
                  typeof row.is_active === 'boolean' ? row.is_active : true,
                racModelId: String(row.id ?? '') || undefined,
                createdAt:
                  strVal(row, 'created_at', 'createdAt').trim() || undefined,
                updatedAt:
                  strVal(row, 'updated_at', 'updatedAt').trim() || undefined,
              };
            })
            .filter((item) => item.modelCode.length > 0 && item.isActive)
        );

  const rewards = ((rewardsRes.data ?? []) as DbRow[]).map(mapRewardRow);
  const checklistItems = ((checklistRes.data ?? []) as DbRow[]).map(
    mapChecklistItemRow
  );
  const installations = installationRows.map((row) =>
    mapInstallationRow(row, techNameMap)
  );
  const redemptions = ((redemptionsRes.data ?? []) as DbRow[]).map((row) =>
    mapRedemptionRow(row, techNameMap)
  );

  return {
    state: {
      promoBanner,
      promotions,
      racModels,
      pointsTableModels,
      productSerials,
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
  onTableChanged: (table: RealtimeTableName) => void
): () => void {
  if (!supabase) {
    return () => {};
  }

  const client = supabase;
  let channel = client.channel('lg-master-club-live-sync');

  for (const table of REALTIME_TABLES) {
    channel = channel.on(
      'postgres_changes',
      { event: '*', schema: 'public', table },
      () => {
        onTableChanged(table);
      }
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
  authProvider?: 'supabase' | 'configured';
  token?: string;
  error?: string;
  setupRequired?: boolean;
  approvalStatus?: 'pending' | 'approved' | 'rejected' | 'active';
  canSetPassword?: boolean;
  rejectionReason?: string;
  email?: string;
}

export async function fetchAuthSession(
  bearerToken?: string | null
): Promise<{
  session: AuthSession | null;
  authStatus: AuthConfigStatus | null;
  token?: string | null;
}> {
  let serverSession: AuthSession | null = null;
  let serverToken: string | null = null;
  let authStatus: AuthConfigStatus | null = null;

  const queryServerSession = async (tokenToSend?: string | null) => {
    const headers: Record<string, string> = {
      'X-Requested-With': 'LGMasterClub',
    };
    if (tokenToSend) {
      headers.Authorization = `Bearer ${tokenToSend}`;
    }

    const res = await fetch('/api/auth/session', {
      method: 'GET',
      credentials: 'same-origin',
      cache: 'no-store',
      headers,
    });
    if (!res.ok) return null;
    return (await res.json()) as {
      session?: AuthSession | null;
      token?: string | null;
      authStatus?: AuthConfigStatus | null;
    };
  };

  try {
    const data = await queryServerSession(bearerToken);
    if (data) {
      serverSession = data.session ?? null;
      serverToken = data.token ?? null;
      authStatus = data.authStatus ?? null;
    }
  } catch {
    // Stay unauthenticated on transient network error
  }

  if (serverSession) {
    return {
      session: serverSession,
      authStatus,
      token: serverToken ?? bearerToken ?? null,
    };
  }

  if (supabase) {
    try {
      const { data } = await supabase.auth.getSession();
      const supaAccessToken = data.session?.access_token ?? null;
      const supaUser = data.session?.user;

      if (supaAccessToken) {
        try {
          const exchanged = await queryServerSession(supaAccessToken);
          if (exchanged?.authStatus) {
            authStatus = exchanged.authStatus;
          }
          if (exchanged?.session) {
            return {
              session: exchanged.session,
              authStatus,
              token: exchanged.token ?? supaAccessToken,
            };
          }
        } catch {
          // Fall back to client Supabase session mapping when server is unreachable
        }
      }

      if (supaUser) {
        const supaEmail = (supaUser.email ?? '').trim().toLowerCase();
        const metaRole =
          supaUser.app_metadata?.role ?? supaUser.user_metadata?.role;
        const adminHint = (authStatus?.adminEmailHint ?? 'e.g.kai@deo.com')
          .trim()
          .toLowerCase();
        const isAdminEmail =
          Boolean(supaEmail) &&
          (supaEmail === adminHint || supaEmail.startsWith('admin@'));
        const role: AuthRole =
          metaRole === 'admin' || (metaRole !== 'technician' && isAdminEmail)
            ? 'admin'
            : 'technician';

        let matchedTechnicianId: string | undefined =
          role === 'technician' ? supaUser.id : undefined;
        let matchedDisplayName: string | undefined;

        if (role === 'technician' && supaEmail) {
          try {
            const { data: techRows } = await supabase
              .from('technicians')
              .select('id, display_name')
              .eq('email', supaEmail)
              .limit(1);
            if (Array.isArray(techRows) && techRows.length > 0) {
              const row = techRows[0] as { id?: string; display_name?: string };
              if (row.id) matchedTechnicianId = String(row.id);
              if (row.display_name) matchedDisplayName = row.display_name;
            }
          } catch {
            // Optional email column may not exist in older schemas
          }
        }

        const displayName =
          matchedDisplayName ||
          (typeof supaUser.user_metadata?.display_name === 'string'
            ? supaUser.user_metadata.display_name
            : null) ||
          supaUser.email?.split('@')[0] ||
          (role === 'admin' ? 'GGear Admin' : 'Technician');

        return {
          session: {
            role,
            technicianId: matchedTechnicianId,
            email: supaUser.email ?? undefined,
            displayName,
          },
          authStatus,
          token: supaAccessToken,
        };
      }
    } catch {
      // Stay unauthenticated
    }
  }

  return { session: null, authStatus, token: null };
}

export async function signInTechnician(params: {
  identifier: string;
  password: string;
  technicians: TechnicianProfile[];
  telegramId?: string | null;
}): Promise<SignInResult> {
  const cleanId = params.identifier.trim();
  const cleanPwd = params.password;

  if (!cleanId || !cleanPwd.trim()) {
    return {
      success: false,
      error:
        'សូមបញ្ចូលលេខទូរស័ព្ទ/លេខសម្គាល់ជាង និង ពាក្យសម្ងាត់ (Phone/Technician ID and password are required).',
    };
  }

  try {
    const res = await fetch('/api/auth/login', {
      method: 'POST',
      credentials: 'same-origin',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'LGMasterClub',
      },
      body: JSON.stringify({
        role: 'technician',
        identifier: cleanId,
        password: cleanPwd,
        telegramId: params.telegramId ?? undefined,
      }),
    });

    const data = (await res.json()) as SignInResult;

    if (!res.ok || !data.success || !data.session) {
      return {
        success: false,
        error:
          data.error ??
          'លេខទូរស័ព្ទ/លេខសម្គាល់ជាង ឬ ពាក្យសម្ងាត់មិនត្រឹមត្រូវទេ (Invalid phone/ID or password).',
        setupRequired: Boolean(data.setupRequired),
        approvalStatus: data.approvalStatus,
        canSetPassword: Boolean(data.canSetPassword),
        rejectionReason: data.rejectionReason,
        email: data.email,
      };
    }

    if (supabase) {
      if (data.authProvider === 'supabase' && cleanId.includes('@')) {
        try {
          await supabase.auth.signInWithPassword({
            email: cleanId,
            password: cleanPwd,
          });
        } catch {
          // Server HttpOnly session cookie is already active
        }
      } else {
        try {
          const { data: existingSupa } = await supabase.auth.getSession();
          if (existingSupa.session) {
            await supabase.auth.signOut();
          }
        } catch {
          // Ignore stale session cleanup errors
        }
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
        'មិនអាចភ្ជាប់ទៅម៉ាស៊ីនមេផ្ទៀងផ្ទាត់បានទេ (Unable to reach authentication server).',
    };
  }
}

export async function attemptTechnicianAutoLogin(params: {
  technicianId?: string | null;
  phone?: string | null;
  telegramId?: string | null;
}): Promise<SignInResult> {
  if (!params.technicianId && !params.phone && !params.telegramId) {
    return { success: false };
  }

  try {
    const res = await fetch('/api/auth/auto-login', {
      method: 'POST',
      credentials: 'same-origin',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'LGMasterClub',
      },
      body: JSON.stringify({
        technicianId: params.technicianId ?? undefined,
        phone: params.phone ?? undefined,
        telegramId: params.telegramId ?? undefined,
      }),
    });

    const data = (await res.json()) as SignInResult;
    if (!res.ok || !data.success || !data.session) {
      return {
        success: false,
        error: data.error,
        approvalStatus: data.approvalStatus,
      };
    }

    return {
      success: true,
      session: data.session,
      token: data.token,
    };
  } catch {
    return { success: false };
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
        'សូមបញ្ចូលអ៊ីមែល/ឈ្មោះអ្នកគ្រប់គ្រង និង ពាក្យសម្ងាត់ (Email/username and password are required).',
    };
  }

  try {
    const res = await fetch('/api/auth/login', {
      method: 'POST',
      credentials: 'same-origin',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'LGMasterClub',
      },
      body: JSON.stringify({
        role: 'admin',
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
          'អ៊ីមែល/ឈ្មោះអ្នកគ្រប់គ្រង ឬ ពាក្យសម្ងាត់មិនត្រឹមត្រូវទេ (Invalid email/username or password).',
        setupRequired: Boolean(data.setupRequired),
      };
    }

    if (supabase) {
      if (data.authProvider === 'supabase' && cleanUser.includes('@')) {
        try {
          await supabase.auth.signInWithPassword({
            email: cleanUser,
            password: cleanPwd,
          });
        } catch {
          // Server HttpOnly session cookie is already active
        }
      } else {
        try {
          const { data: existingSupa } = await supabase.auth.getSession();
          if (existingSupa.session) {
            await supabase.auth.signOut();
          }
        } catch {
          // Ignore stale session cleanup errors
        }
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
        'មិនអាចភ្ជាប់ទៅម៉ាស៊ីនមេផ្ទៀងផ្ទាត់បានទេ (Unable to reach authentication server).',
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
    const res = await fetch('/api/auth/setup', {
      method: 'POST',
      credentials: 'same-origin',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'LGMasterClub',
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
          'មិនអាចកំណត់ពាក្យសម្ងាត់ដំបូងបានទេ (Unable to save initial password).',
      };
    }
    return { success: true, authStatus: data.authStatus };
  } catch {
    return {
      success: false,
      error: 'មិនអាចភ្ជាប់ទៅម៉ាស៊ីនមេបានទេ (Network error).',
    };
  }
}

export async function signOutSession(): Promise<void> {
  try {
    await fetch('/api/auth/logout', {
      method: 'POST',
      credentials: 'same-origin',
      headers: {
        'X-Requested-With': 'LGMasterClub',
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
// Direct Supabase CRUD: Technician Operations
// ============================================================================

export interface MutationResult<T = undefined> {
  success: boolean;
  error?: string;
  data?: T;
}

const VERIFICATION_PHOTO_BUCKETS = [
  'cleaning-references',
  'installation-proofs',
  'verification-photos',
] as const;

export const MAX_UPLOAD_PHOTO_BYTES = 5 * 1024 * 1024; // 5MB

export async function uploadVerificationPhotoToSupabase(
  file: File,
  options: {
    technicianId?: string;
    serialNumber: string;
    kind?: 'reference' | 'serial';
  }
): Promise<string> {
  if (!supabase) {
    throw new Error(MISSING_SUPABASE_KEYS_ERROR);
  }
  if (!file || !(file instanceof File) || file.size <= 0) {
    throw new Error('សូមថតរូបភាពយោងជាមុនសិន (Invalid photo file).');
  }
  if (file.size > MAX_UPLOAD_PHOTO_BYTES) {
    throw new Error('ទំហំរូបភាពត្រូវតែតិចជាង ឬស្មើ 5MB (Photo exceeds 5MB limit).');
  }
  const normalizedMime = (file.type || 'image/jpeg').toLowerCase();
  if (!normalizedMime.startsWith('image/')) {
    throw new Error('ប្រភេទឯកសាររូបភាពមិនត្រឹមត្រូវទេ (Invalid image MIME type).');
  }

  const safeTechId =
    (options.technicianId || 'technician')
      .trim()
      .replace(/[^a-zA-Z0-9_-]/g, '') || 'technician';
  const safeSerial =
    options.serialNumber
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9_-]/g, '') || 'SERIAL';
  const timestamp = Date.now();
  const kindSuffix = options.kind === 'serial' ? '_serial' : '';
  const ext =
    normalizedMime === 'image/png'
      ? 'png'
      : normalizedMime === 'image/webp'
        ? 'webp'
        : 'jpg';
  const storagePath = `${safeTechId}/${safeSerial}_${timestamp}${kindSuffix}.${ext}`;

  let lastErrorMessage = 'Unknown storage error';
  const attemptedBuckets: string[] = [];

  for (const bucket of VERIFICATION_PHOTO_BUCKETS) {
    attemptedBuckets.push(bucket);
    const { error: uploadError } = await supabase.storage
      .from(bucket)
      .upload(storagePath, file, {
        cacheControl: '3600',
        upsert: true,
        contentType: file.type || 'image/jpeg',
      });

    if (!uploadError) {
      const { data } = supabase.storage.from(bucket).getPublicUrl(storagePath);
      return data.publicUrl;
    }

    lastErrorMessage = uploadError.message;
    const msgLower = uploadError.message.toLowerCase();
    const isMissingBucket =
      msgLower.includes('bucket') &&
      (msgLower.includes('not found') || msgLower.includes('does not exist'));

    if (!isMissingBucket) {
      throw new Error(
        `[Storage Upload -> bucket "${bucket}" / path "${storagePath}"] មិនអាច Upload រូបភាពបានទេ (${lastErrorMessage}) — សូមពិនិត្យ Storage RLS/policies លើ bucket "${bucket}"។`
      );
    }
  }

  throw new Error(
    `[Storage Upload -> buckets "${attemptedBuckets.join(', ')}" / path "${storagePath}"] មិនអាច Upload រូបភាពបានទេ (${lastErrorMessage}) — សូមបង្កើត public bucket "cleaning-references" ក្នុង Supabase Storage។`
  );
}

export async function uploadCleaningReferenceToSupabase(
  file: File
): Promise<string> {
  if (!supabase) {
    throw new Error(MISSING_SUPABASE_KEYS_ERROR);
  }

  const fileExt = file.name.split('.').pop()?.toLowerCase() || 'jpg';
  const safeBase = file.name.replace(/[^a-zA-Z0-9._-]/g, '').slice(0, 32) || 'photo';
  const fileName = `cleaning-${Date.now()}-${Math.random().toString(36).slice(2, 7)}-${safeBase}.${fileExt}`;

  const { error: uploadError } = await supabase.storage
    .from('cleaning-references')
    .upload(fileName, file, {
      cacheControl: '3600',
      upsert: true,
      contentType: file.type || 'image/jpeg',
    });

  if (uploadError) {
    throw new Error(
      `Upload failed (${uploadError.message}). Ensure public bucket "cleaning-references" exists in Supabase Storage.`
    );
  }

  const { data } = supabase.storage
    .from('cleaning-references')
    .getPublicUrl(fileName);
  return data.publicUrl;
}

export async function lookupProductSerialModelInSupabase(
  serialNumber: string
): Promise<{
  productSerial?: ProductSerialRecord;
  racModel?: RacModel;
} | null> {
  if (!supabase) return null;
  const cleanSerial = serialNumber.trim().toUpperCase();
  if (!cleanSerial || cleanSerial.length < 4) return null;

  try {
    const { data: psRow, error: psErr } = await supabase
      .from('product_serials')
      .select('*')
      .eq('serial_number', cleanSerial)
      .limit(1)
      .maybeSingle();

    if (psErr || !psRow) {
      return null;
    }

    const row = psRow as DbRow;
    const modelId = strVal(row, 'model_id', 'rac_model_id') || undefined;
    const modelCode = strVal(row, 'model_code', 'code').trim().toUpperCase();

    let modelRow: DbRow | null = null;
    if (modelId) {
      const { data: byId } = await supabase
        .from('rac_models')
        .select('*')
        .eq('id', modelId)
        .limit(1)
        .maybeSingle();
      if (byId) modelRow = byId as DbRow;
    }
    if (!modelRow && modelCode) {
      const { data: byCode } = await supabase
        .from('rac_models')
        .select('*')
        .eq('code', modelCode)
        .limit(1)
        .maybeSingle();
      if (byCode) modelRow = byCode as DbRow;
    }

    const racModel = modelRow ? mapRacModelRow(modelRow) : undefined;
    const modelMap = racModel
      ? new Map([[racModel.id, { code: racModel.code, name: racModel.name }]])
      : new Map<string, { code: string; name: string }>();
    const productSerial = mapProductSerialRow(row, modelMap);

    return { productSerial, racModel };
  } catch {
    return null;
  }
}

/**
 * Claims a product serial via the authoritative server endpoint `/api/installations/claim`.
 * Server enforces active promotion time-window validation (`status = 'active'` AND
 * `current_time BETWEEN start_date AND end_date`), single-use serial checks, and immediate points credit.
 */
export async function claimSerialNumber(
  _state: ClubState,
  payload: {
    technicianId: string;
    modelCode: string;
    modelName: string;
    serialNumber: string;
    basePoints: number;
    bonusPoints: number;
    referenceImageUrl?: string;
    referencePhotoUrl?: string;
    serialPhotoUrl?: string;
    pendingPoints?: number;
    submissionStatus?: InstallationStatus;
  },
  authToken?: string | null
): Promise<{
  success: boolean;
  error?: string;
  record?: InstallationRecord;
  newBalance?: number;
}> {
  const normalizedSerial = payload.serialNumber.trim().toUpperCase();
  if (normalizedSerial.length < 6) {
    return {
      success: false,
      error:
        'លេខស៊េរីមិនត្រឹមត្រូវទេ — សូមបញ្ចូលយ៉ាងតិច ៦ តួអក្សរ (Invalid serial format).',
    };
  }

  try {
    const headers = await resolveAdminRequestHeaders(authToken, true);
    const res = await fetch('/api/installations/claim', {
      method: 'POST',
      credentials: 'same-origin',
      headers,
      body: JSON.stringify({
        technicianId: payload.technicianId,
        modelCode: payload.modelCode,
        modelName: payload.modelName,
        serialNumber: normalizedSerial,
        basePoints: payload.basePoints,
        bonusPoints: payload.bonusPoints,
        referencePhotoUrl: payload.referencePhotoUrl ?? payload.referenceImageUrl,
        referenceImageUrl: payload.referenceImageUrl ?? payload.referencePhotoUrl,
        serialPhotoUrl: payload.serialPhotoUrl,
      }),
    });

    const data = (await res.json()) as {
      success?: boolean;
      error?: string;
      record?: InstallationRecord;
      newBalance?: number;
    };

    if (!res.ok || !data.success || !data.record) {
      return {
        success: false,
        error:
          data.error ??
          `មិនអាចបញ្ជូនលេខស៊េរីបានទេ (HTTP ${res.status}).`,
      };
    }

    return {
      success: true,
      record: data.record,
      newBalance: data.newBalance,
    };
  } catch (err) {
    return {
      success: false,
      error:
        err instanceof Error
          ? err.message
          : 'មិនអាចភ្ជាប់ទៅម៉ាស៊ីនមេបានទេ (Network error).',
    };
  }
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
}> {
  if (!supabase) {
    return { success: false, error: MISSING_SUPABASE_KEYS_ERROR };
  }

  const stateTech = state.technicians.find((t) => t.id === payload.technicianId);
  const stateReward = state.rewards.find((r) => r.id === payload.rewardId);

  const [liveTechRes, liveRewardRes] = await Promise.all([
    supabase
      .from('technicians')
      .select('id, display_name, points, total_redeemed')
      .eq('id', payload.technicianId)
      .maybeSingle(),
    supabase
      .from('rewards')
      .select('id, title_km, points_cost, stock')
      .eq('id', payload.rewardId)
      .maybeSingle(),
  ]);

  if (liveTechRes.error || liveRewardRes.error) {
    return {
      success: false,
      error: `មិនអាចផ្ទៀងផ្ទាត់ទិន្នន័យរង្វាន់បានទេ: ${liveTechRes.error?.message || liveRewardRes.error?.message}`,
    };
  }

  const liveTechRow = liveTechRes.data as DbRow | null;
  const liveRewardRow = liveRewardRes.data as DbRow | null;

  if (!liveTechRow || !liveRewardRow) {
    return {
      success: false,
      error: 'រកមិនឃើញព័ត៌មានរង្វាន់ ឬ គណនីជាងទេ (Reward or technician not found).',
    };
  }

  const liveStock = Math.max(0, numVal(liveRewardRow, stateReward?.stock ?? 0, 'stock'));
  const livePointsCost = parsePointsValue(
    liveRewardRow.points_cost,
    stateReward?.pointsCost ?? 0
  );
  const livePoints = parsePointsValue(liveTechRow.points, stateTech?.points ?? 0);
  const liveTotalRedeemed = Math.max(
    0,
    Math.trunc(numVal(liveTechRow, stateTech?.totalRedeemed ?? 0, 'total_redeemed'))
  );
  const rewardTitleKm =
    strVal(liveRewardRow, 'title_km', 'title') || stateReward?.titleKm || 'Reward';
  const techDisplayName =
    strVal(liveTechRow, 'display_name', 'name') ||
    stateTech?.displayName ||
    'Technician';

  if (liveStock <= 0) {
    return { success: false, error: 'រង្វាន់នេះអស់ស្តុកហើយ (Out of stock).' };
  }
  if (livePoints < livePointsCost) {
    return {
      success: false,
      error:
        'ពិន្ទុរបស់អ្នកមិនគ្រប់គ្រាន់សម្រាប់ដោះដូររង្វាន់នេះទេ (Insufficient points).',
    };
  }

  const cleanTechnicianId = payload.technicianId.trim();
  const cleanRewardId = payload.rewardId.trim();
  if (!cleanTechnicianId || !cleanRewardId) {
    return {
      success: false,
      error: 'ព័ត៌មានគណនី ឬ រង្វាន់មិនត្រឹមត្រូវទេ (Missing technician or reward ID).',
    };
  }

  const referenceCode = `GGEAR-${Math.floor(10000 + Math.random() * 90000)}`;

  const { data: insertedRow, error: insertErr } = await supabase
    .from('redemptions')
    .insert({
      technician_id: cleanTechnicianId,
      reward_id: cleanRewardId,
      reward_title: rewardTitleKm,
      points_cost: livePointsCost,
      reference_code: referenceCode,
      fulfillment_note: payload.fulfillmentNote?.trim() || null,
      status: 'pending',
    })
    .select()
    .maybeSingle();

  if (insertErr || !insertedRow) {
    return {
      success: false,
      error: `មិនអាចផ្ញើសំណើដោះដូរទៅ Supabase បានទេ: ${insertErr?.message ?? 'No record returned'}`,
    };
  }

  const nextStock = Math.max(0, liveStock - 1);
  const nextPoints = Math.max(0, sumPointsValue(livePoints, -livePointsCost));

  const [rewardUpdateRes, techUpdateRes] = await Promise.all([
    supabase
      .from('rewards')
      .update({ stock: nextStock })
      .eq('id', payload.rewardId),
    supabase
      .from('technicians')
      .update({
        points: nextPoints,
        total_redeemed: liveTotalRedeemed + 1,
      })
      .eq('id', payload.technicianId),
  ]);

  if (rewardUpdateRes.error || techUpdateRes.error) {
    const insertedId = String((insertedRow as DbRow).id ?? '');
    if (insertedId) {
      await supabase.from('redemptions').delete().eq('id', insertedId);
    }
    if (!rewardUpdateRes.error) {
      await supabase
        .from('rewards')
        .update({ stock: liveStock })
        .eq('id', payload.rewardId);
    }
    if (!techUpdateRes.error) {
      await supabase
        .from('technicians')
        .update({
          points: livePoints,
          total_redeemed: liveTotalRedeemed,
        })
        .eq('id', payload.technicianId);
    }
    return {
      success: false,
      error: `Supabase update error: ${rewardUpdateRes.error?.message || techUpdateRes.error?.message}`,
    };
  }

  const redemption = mapRedemptionRow(
    insertedRow as DbRow,
    new Map([[payload.technicianId, techDisplayName]])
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

  if (!payload.title.trim() || !payload.youtubeUrl.trim()) {
    return {
      success: false,
      error: 'សូមបញ្ចូលចំណងជើង និងតំណភ្ជាប់វីដេអូជាមុនសិន។',
    };
  }

  const recordPayload = {
    episode: Math.max(1, Math.round(payload.episode)),
    title: payload.title.trim(),
    duration: payload.duration.trim() || '15 Min',
    youtube_url: payload.youtubeUrl.trim(),
    summary: payload.summary.trim(),
  };

  const cleanId = payload.id?.trim();
  if (cleanId) {
    const { data, error } = await supabase
      .from('training_videos')
      .update(recordPayload)
      .eq('id', cleanId)
      .select()
      .maybeSingle();

    if (error) {
      return { success: false, error: `Supabase update error: ${error.message}` };
    }
    if (!data) {
      return {
        success: false,
        error: 'Supabase update error: Video record not found or blocked by RLS policy.',
      };
    }
    return {
      success: true,
      data: mapTrainingVideoRow(data as DbRow),
    };
  }

  const { data, error } = await supabase
    .from('training_videos')
    .insert(recordPayload)
    .select()
    .maybeSingle();

  if (error) {
    return { success: false, error: `Supabase insert error: ${error.message}` };
  }
  return {
    success: true,
    data: data ? mapTrainingVideoRow(data as DbRow) : undefined,
  };
}

export async function deleteTrainingVideoFromSupabase(
  videoId: string
): Promise<MutationResult> {
  if (!supabase) {
    return { success: false, error: MISSING_SUPABASE_KEYS_ERROR };
  }
  const cleanId = videoId.trim();
  if (!cleanId) {
    return { success: false, error: 'Supabase delete error: Video ID is required.' };
  }

  const { error } = await supabase
    .from('training_videos')
    .delete()
    .eq('id', cleanId);

  if (error) {
    return { success: false, error: `Supabase delete error: ${error.message}` };
  }
  return { success: true };
}

export async function savePromoBannerToSupabase(
  banner: PromoBannerConfig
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

  const cleanId = banner.id?.trim();
  if (cleanId) {
    const { data, error } = await supabase
      .from('promo_banners')
      .update(payload)
      .eq('id', cleanId)
      .select()
      .maybeSingle();

    if (error) {
      return { success: false, error: `Supabase update error: ${error.message}` };
    }
    if (!data) {
      return {
        success: false,
        error: 'Supabase update error: Promo banner record not found or blocked by RLS policy.',
      };
    }
    return {
      success: true,
      data: mapPromoBannerRow(data as DbRow),
    };
  }

  const { data, error } = await supabase
    .from('promo_banners')
    .insert(payload)
    .select()
    .maybeSingle();

  if (error) {
    return { success: false, error: `Supabase insert error: ${error.message}` };
  }
  return {
    success: true,
    data: data ? mapPromoBannerRow(data as DbRow) : undefined,
  };
}

export async function saveRacModelToSupabase(
  model: Omit<RacModel, 'id'> & { id?: string | null }
): Promise<MutationResult<RacModel>> {
  if (!supabase) {
    return { success: false, error: MISSING_SUPABASE_KEYS_ERROR };
  }

  const cleanBasePoints = parsePointsValue(model.basePoints, 0);
  const cleanBonusPoints = parsePointsValue(model.bonusPoints, 0);
  const basePayload = {
    code: model.code.trim().toUpperCase(),
    name: model.name.trim(),
    display_name: model.displayName?.trim() || null,
    series: model.series.trim() || 'VM Series',
    capacity: model.capacity.trim() || '1.0 HP',
    base_points: cleanBasePoints,
    bonus_points: cleanBonusPoints,
    serial_prefix: model.serialPrefix.trim().toUpperCase(),
    is_double_promo: cleanBonusPoints > 0,
  };

  if (model.id) {
    let { data, error } = await supabase
      .from('rac_models')
      .update(basePayload)
      .eq('id', model.id)
      .select()
      .maybeSingle();
    if (error && error.message.toLowerCase().includes('display_name')) {
      const { display_name: _ignored, ...withoutDisplayName } = basePayload;
      void _ignored;
      const retry = await supabase
        .from('rac_models')
        .update(withoutDisplayName)
        .eq('id', model.id)
        .select()
        .maybeSingle();
      data = retry.data;
      error = retry.error;
    }
    if (error) {
      return { success: false, error: `Supabase update error: ${error.message}` };
    }
    if (!data) {
      return {
        success: false,
        error:
          'Supabase update error: Record not found or blocked by Supabase RLS policy.',
      };
    }
    return { success: true, data: mapRacModelRow(data as DbRow) };
  }

  let { data, error } = await supabase
    .from('rac_models')
    .upsert(basePayload, { onConflict: 'code' })
    .select()
    .maybeSingle();
  if (error && error.message.toLowerCase().includes('display_name')) {
    const { display_name: _ignored, ...withoutDisplayName } = basePayload;
    void _ignored;
    const retry = await supabase
      .from('rac_models')
      .upsert(withoutDisplayName, { onConflict: 'code' })
      .select()
      .maybeSingle();
    data = retry.data;
    error = retry.error;
  }
  if (error && error.code === '42P10') {
    const fallbackInsert = await supabase
      .from('rac_models')
      .insert(basePayload)
      .select()
      .maybeSingle();
    data = fallbackInsert.data;
    error = fallbackInsert.error;
  }
  if (error) {
    return { success: false, error: `Supabase upsert error: ${error.message}` };
  }
  if (!data) {
    return {
      success: false,
      error:
        'Supabase upsert error: No row returned (blocked by Supabase RLS policy).',
    };
  }
  return { success: true, data: mapRacModelRow(data as DbRow) };
}

export async function deleteRacModelFromSupabase(
  modelId: string
): Promise<MutationResult> {
  if (!supabase) {
    return { success: false, error: MISSING_SUPABASE_KEYS_ERROR };
  }
  const cleanId = modelId.trim();
  if (!cleanId) {
    return { success: false, error: 'Supabase delete error: RAC model ID is required.' };
  }
  const { error } = await supabase.from('rac_models').delete().eq('id', cleanId);
  if (error) {
    return { success: false, error: `Supabase delete error: ${error.message}` };
  }
  return { success: true };
}

export async function resolveAdminRequestHeaders(
  authToken?: string | null,
  includeJsonContentType = true
): Promise<Record<string, string>> {
  const headers: Record<string, string> = {
    'X-Requested-With': 'LGMasterClub',
  };
  if (includeJsonContentType) {
    headers['Content-Type'] = 'application/json';
  }
  if (authToken) {
    headers.Authorization = `Bearer ${authToken}`;
  }
  if (supabase) {
    try {
      const { data } = await supabase.auth.getSession();
      const accessToken = data.session?.access_token;
      if (accessToken) {
        if (!headers.Authorization) {
          headers.Authorization = `Bearer ${accessToken}`;
        }
        headers['X-Supabase-Access-Token'] = accessToken;
      }
    } catch {
      // Ignore Supabase session lookup errors
    }
  }
  return headers;
}

export async function clearProductSerialsInSupabase(
  authToken?: string | null
): Promise<MutationResult> {
  try {
    const res = await fetch('/api/admin/product-serials', {
      method: 'DELETE',
      credentials: 'same-origin',
      headers: await resolveAdminRequestHeaders(authToken),
    });
    const data = (await res.json()) as { success?: boolean; error?: string };
    if (!res.ok || !data.success) {
      return {
        success: false,
        error: data.error ?? `មិនអាចលុប product_serials បានទេ (HTTP ${res.status})`,
      };
    }
    return { success: true };
  } catch (err) {
    return {
      success: false,
      error:
        err instanceof Error
          ? err.message
          : 'មិនអាចភ្ជាប់ទៅម៉ាស៊ីនមេបានទេ (Network error).',
    };
  }
}

export async function syncParsedSerialImport(
  parsed: ParsedSpreadsheetResult,
  options: {
    clearExisting: boolean;
    autoCreateMissingModels: boolean;
    authToken?: string | null;
  },
  onProgress?: (progress: SerialSyncProgress) => void
): Promise<SerialImportSyncResult> {
  const errors: string[] = [];
  const unmatchedModelsSet = new Set<string>(parsed.unmatchedModelRefs);

  let createdModels = 0;
  let updatedModels = 0;
  let insertedSerials = 0;
  let updatedSerials = 0;
  let skippedCount = parsed.duplicateCount + parsed.invalidCount;

  for (const r of parsed.rows) {
    if (r.matchStatus === 'duplicate' || r.matchStatus === 'invalid') {
      errors.push(`ជួរទី ${r.rowNumber} (${r.serialNumber}): ${r.reason ?? r.matchStatus}`);
    }
  }

  const headers = await resolveAdminRequestHeaders(options.authToken);

  try {
    if (options.clearExisting && parsed.hasSerials) {
      onProgress?.({
        stage: 'clearing',
        message: 'កំពុងលុបទិន្នន័យ product_serials ចាស់ទាំងអស់...',
        percent: 10,
        processedRows: 0,
        totalRows: parsed.totalRows,
      });

      const clearRes = await fetch('/api/admin/product-serials', {
        method: 'POST',
        credentials: 'same-origin',
        headers,
        body: JSON.stringify({ action: 'clear' }),
      });
      const clearData = (await clearRes.json()) as {
        success?: boolean;
        error?: string;
      };
      if (!clearRes.ok || !clearData.success) {
        return {
          success: false,
          error:
            clearData.error ??
            'មិនអាចលុបទិន្នន័យ product_serials ចាស់បានទេ។',
          createdModels: 0,
          updatedModels: 0,
          importedModels: 0,
          insertedSerials: 0,
          updatedSerials: 0,
          importedSerials: 0,
          skippedCount,
          unmatchedModels: Array.from(unmatchedModelsSet),
          errors,
        };
      }
    }

    const modelsPayload = options.autoCreateMissingModels
      ? parsed.uniqueModelsToSync
      : parsed.uniqueModelsToSync.filter((m) => m.isExistingModel);

    onProgress?.({
      stage: 'models',
      message: 'កំពុង Upsert rac_models (រក្សា id & កែប្រែពិន្ទុ)...',
      percent: 25,
      processedRows: 0,
      totalRows: parsed.totalRows,
    });

    let modelMap: Record<string, { id: string; code: string; name: string }> =
      {};

    if (modelsPayload.length > 0) {
      const modelsRes = await fetch('/api/admin/product-serials', {
        method: 'POST',
        credentials: 'same-origin',
        headers,
        body: JSON.stringify({
          action: 'sync_models',
          autoCreateMissingModels: options.autoCreateMissingModels,
          models: modelsPayload,
        }),
      });
      const modelsData = (await modelsRes.json()) as {
        success?: boolean;
        createdModels?: number;
        updatedModels?: number;
        modelMap?: Record<string, { id: string; code: string; name: string }>;
        error?: string;
      };
      if (!modelsRes.ok || !modelsData.success) {
        return {
          success: false,
          error:
            modelsData.error ??
            'មិនអាចធ្វើបច្ចុប្បន្នភាព rac_models បានទេ។',
          createdModels,
          updatedModels,
          importedModels: createdModels + updatedModels,
          insertedSerials,
          updatedSerials,
          importedSerials: 0,
          skippedCount,
          unmatchedModels: Array.from(unmatchedModelsSet),
          errors,
        };
      }
      createdModels = modelsData.createdModels ?? 0;
      updatedModels = modelsData.updatedModels ?? 0;
      modelMap = modelsData.modelMap ?? {};
    }

    for (const r of parsed.rows) {
      if (r.matchStatus === 'unmatched_model') {
        skippedCount += 1;
        errors.push(
          `ជួរទី ${r.rowNumber} (${r.serialNumber}): ${r.reason ?? 'Unmatched model'}`
        );
      }
    }

    const candidateRows = parsed.serialRows.filter((r) => {
      if (r.matchStatus === 'matched_existing') return true;
      if (r.matchStatus === 'new_model') {
        if (options.autoCreateMissingModels) return true;
        skippedCount += 1;
        unmatchedModelsSet.add(r.modelCode);
        errors.push(
          `ជួរទី ${r.rowNumber} (${r.serialNumber}): ម៉ូដែល "${r.modelCode}" មិនទាន់មានក្នុង rac_models (Auto-create ត្រូវបានបិទ)`
        );
        return false;
      }
      return false;
    });

    if (candidateRows.length > 0) {
      const batchSize = 200;
      const totalBatches = Math.max(
        1,
        Math.ceil(candidateRows.length / batchSize)
      );

      for (let i = 0; i < candidateRows.length; i += batchSize) {
        const batch = candidateRows.slice(i, i + batchSize);
        const batchIndex = Math.floor(i / batchSize) + 1;

        onProgress?.({
          stage: 'serials',
          message: `កំពុងភ្ជាប់ និង Upsert product_serials (${batchIndex}/${totalBatches})...`,
          percent: Math.min(
            92,
            30 +
              Math.round(
                ((i + batch.length) / Math.max(1, candidateRows.length)) * 62
              )
          ),
          processedRows: i + batch.length,
          totalRows: parsed.totalRows,
        });

        const batchRes = await fetch('/api/admin/product-serials', {
          method: 'POST',
          credentials: 'same-origin',
          headers,
          body: JSON.stringify({
            action: 'upsert_serials',
            rows: batch.map((r) => {
              const upsertedModel = modelMap[r.modelCode.trim().toUpperCase()];
              return {
                rowNumber: r.rowNumber,
                serialNumber: r.serialNumber,
                modelId: upsertedModel?.id ?? r.matchedModelId,
                modelCode: upsertedModel?.code ?? r.modelCode,
                modelName: upsertedModel?.name ?? r.modelName,
              };
            }),
          }),
        });

        const batchData = (await batchRes.json()) as {
          success?: boolean;
          insertedSerials?: number;
          updatedSerials?: number;
          skippedCount?: number;
          unmatchedModels?: string[];
          errors?: string[];
          error?: string;
        };

        if (!batchRes.ok || !batchData.success) {
          return {
            success: false,
            error:
              batchData.error ??
              `មិនអាចបញ្ចូល product_serials នៅ Batch ${batchIndex} បានទេ។`,
            createdModels,
            updatedModels,
            importedModels: createdModels + updatedModels,
            insertedSerials,
            updatedSerials,
            importedSerials: insertedSerials + updatedSerials,
            skippedCount,
            unmatchedModels: Array.from(unmatchedModelsSet),
            errors,
          };
        }

        insertedSerials += batchData.insertedSerials ?? 0;
        updatedSerials += batchData.updatedSerials ?? 0;
        skippedCount += batchData.skippedCount ?? 0;
        for (const um of batchData.unmatchedModels ?? []) {
          unmatchedModelsSet.add(um);
        }
        if (batchData.errors && batchData.errors.length > 0) {
          errors.push(...batchData.errors);
        }
      }
    }

    onProgress?.({
      stage: 'done',
      message: 'បានបញ្ចប់ការ Sync ដោយជោគជ័យ!',
      percent: 100,
      processedRows: parsed.totalRows,
      totalRows: parsed.totalRows,
    });

    return {
      success: true,
      createdModels,
      updatedModels,
      importedModels: createdModels + updatedModels,
      insertedSerials,
      updatedSerials,
      importedSerials: insertedSerials + updatedSerials,
      skippedCount,
      unmatchedModels: Array.from(unmatchedModelsSet),
      errors,
    };
  } catch (err: unknown) {
    return {
      success: false,
      error:
        err instanceof Error
          ? `Import sync error: ${err.message}`
          : 'មិនអាច Import ឯកសារបានទេ (Sync failed).',
      createdModels,
      updatedModels,
      importedModels: createdModels + updatedModels,
      insertedSerials,
      updatedSerials,
      importedSerials: insertedSerials + updatedSerials,
      skippedCount,
      unmatchedModels: Array.from(unmatchedModelsSet),
      errors,
    };
  }
}

export async function importSerialsFromExcelFile(
  file: File,
  existingModels: RacModel[] = [],
  options?: {
    clearExisting?: boolean;
    autoCreateMissingModels?: boolean;
    authToken?: string | null;
  }
): Promise<SerialImportSyncResult> {
  try {
    const parsed = await parseRacSerialSpreadsheet(file, existingModels);
    return await syncParsedSerialImport(parsed, {
      clearExisting: options?.clearExisting ?? false,
      autoCreateMissingModels: options?.autoCreateMissingModels ?? true,
      authToken: options?.authToken,
    });
  } catch (err: unknown) {
    return {
      success: false,
      error:
        err instanceof Error
          ? err.message
          : 'មិនអាចអានឯកសារ Excel បានទេ (Failed to parse Excel file).',
      createdModels: 0,
      updatedModels: 0,
      importedModels: 0,
      insertedSerials: 0,
      updatedSerials: 0,
      importedSerials: 0,
      skippedCount: 0,
      unmatchedModels: [],
      errors: [],
    };
  }
}

function isApprovedInstallationStatus(status: InstallationStatus): boolean {
  return (
    status === 'approved' || status === 'successed' || status === 'verified'
  );
}

export interface ReviewInstallationApiResult {
  installationId: string;
  previousStatus: string;
  newStatus: 'approved' | 'rejected';
  pointsAwarded: number;
  pointsDelta: number;
  newTechnicianBalance: number;
  serialNumber: string;
  rejectReason?: string | null;
  reviewedAt: string;
  reviewedBy?: string | null;
  mode: 'rpc' | 'fallback';
}

export async function reviewInstallationViaApi(
  payload: {
    installationId: string;
    decision: 'approved' | 'rejected';
    reason?: string;
  },
  authToken?: string | null
): Promise<MutationResult<ReviewInstallationApiResult>> {
  try {
    const headers = await resolveAdminRequestHeaders(authToken, true);
    const res = await fetch('/api/admin/installations/review', {
      method: 'POST',
      credentials: 'same-origin',
      headers,
      body: JSON.stringify({
        installationId: payload.installationId,
        decision: payload.decision,
        reason: payload.reason?.trim() || undefined,
      }),
    });

    const data = (await res.json()) as {
      success?: boolean;
      error?: string;
      result?: ReviewInstallationApiResult;
    };

    if (!res.ok || !data.success || !data.result) {
      return {
        success: false,
        error:
          data.error ??
          `មិនអាចអនុម័ត ឬបដិសេធកំណត់ត្រាបានទេ (HTTP ${res.status}).`,
      };
    }

    return {
      success: true,
      data: data.result,
    };
  } catch (err) {
    return {
      success: false,
      error:
        err instanceof Error
          ? err.message
          : 'មិនអាចភ្ជាប់ទៅម៉ាស៊ីនមេបានទេ (Network error).',
    };
  }
}

export async function updateInstallationStatusInSupabase(
  state: ClubState,
  installationId: string,
  nextStatus: InstallationStatus,
  rejectionReason?: string
): Promise<MutationResult> {
  if (!supabase) {
    return { success: false, error: MISSING_SUPABASE_KEYS_ERROR };
  }

  const target = state.installations.find((i) => i.id === installationId);
  if (!target || target.status === nextStatus) {
    return { success: true };
  }

  const wasApproved = isApprovedInstallationStatus(target.status);
  const willApprove = isApprovedInstallationStatus(nextStatus);
  const combinedFallback = sumPointsValue(target.basePoints, target.bonusPoints);
  const rewardPoints =
    target.pendingPoints !== undefined &&
    Number.isFinite(target.pendingPoints) &&
    (target.pendingPoints > 0 || combinedFallback === 0)
      ? parsePointsValue(target.pendingPoints, combinedFallback)
      : combinedFallback;

  const fullPatch: Record<string, unknown> = {
    status: nextStatus,
    total_points: willApprove ? rewardPoints : 0,
    reviewed_at: new Date().toISOString(),
    rejection_reason:
      nextStatus === 'rejected' ? rejectionReason?.trim() || null : null,
  };

  let { error: instErr } = await supabase
    .from('installations')
    .update(fullPatch)
    .eq('id', installationId);

  if (instErr) {
    const msg = instErr.message.toLowerCase();
    if (msg.includes('invalid input syntax for type integer')) {
      return {
        success: false,
        error:
          'Database schema still uses INTEGER for points. Please run the decimal NUMERIC(10, 2) SQL migration in Supabase SQL Editor.',
      };
    }

    const fallbackStatus =
      msg.includes('check') && nextStatus === 'successed'
        ? 'verified'
        : nextStatus;

    const retry = await supabase
      .from('installations')
      .update({
        status: fallbackStatus,
        total_points: willApprove ? rewardPoints : 0,
      })
      .eq('id', installationId);

    instErr = retry.error;
  }

  if (instErr) {
    if (instErr.message.toLowerCase().includes('invalid input syntax for type integer')) {
      return {
        success: false,
        error:
          'Database schema still uses INTEGER for points. Please run the decimal NUMERIC(10, 2) SQL migration in Supabase SQL Editor.',
      };
    }
    return { success: false, error: `Supabase update error: ${instErr.message}` };
  }

  let pointsDelta = 0;
  let countDelta = 0;
  if (!wasApproved && willApprove) {
    pointsDelta = rewardPoints;
    countDelta = 1;
  } else if (wasApproved && !willApprove) {
    pointsDelta = -(target.totalPoints > 0 ? target.totalPoints : rewardPoints);
    countDelta = -1;
  }

  if (pointsDelta !== 0 || countDelta !== 0) {
    const { data: liveTechRow } = await supabase
      .from('technicians')
      .select('points, total_installations')
      .eq('id', target.technicianId)
      .maybeSingle();

    const stateTech = state.technicians.find(
      (t) => t.id === target.technicianId
    );
    const currentPoints = liveTechRow
      ? parsePointsValue((liveTechRow as DbRow).points, stateTech?.points ?? 0)
      : parsePointsValue(stateTech?.points, 0);
    const currentCount = liveTechRow
      ? Math.max(
          0,
          Math.trunc(
            Number((liveTechRow as DbRow).total_installations) ||
              stateTech?.totalInstallations ||
              0
          )
        )
      : stateTech?.totalInstallations ?? 0;

    if (liveTechRow || stateTech) {
      const nextBalance = Math.max(0, sumPointsValue(currentPoints, pointsDelta));
      const nextCount = Math.max(0, currentCount + countDelta);

      const { error: techErr } = await supabase
        .from('technicians')
        .update({
          points: nextBalance,
          total_installations: nextCount,
        })
        .eq('id', target.technicianId);
      if (techErr) {
        if (
          techErr.message
            .toLowerCase()
            .includes('invalid input syntax for type integer')
        ) {
          return {
            success: false,
            error:
              'Database schema still uses INTEGER for technicians.points. Please run the decimal NUMERIC(10, 2) SQL migration in Supabase SQL Editor.',
          };
        }
        return {
          success: false,
          error: `Supabase technician sync error: ${techErr.message}`,
        };
      }
    }
  }

  return { success: true };
}

export async function deleteInstallationInSupabase(
  state: ClubState,
  installationId: string,
  options?: { adjustBalanceAndSerial?: boolean }
): Promise<MutationResult> {
  if (!supabase) {
    return { success: false, error: MISSING_SUPABASE_KEYS_ERROR };
  }

  const adjustBalanceAndSerial = options?.adjustBalanceAndSerial ?? true;
  const target = state.installations.find((i) => i.id === installationId);

  const { error: deleteErr } = await supabase
    .from('installations')
    .delete()
    .eq('id', installationId);

  if (deleteErr) {
    return {
      success: false,
      error: `Supabase delete error: ${deleteErr.message}`,
    };
  }

  if (adjustBalanceAndSerial && target) {
    const wasCredited =
      target.status !== 'rejected' &&
      (isApprovedInstallationStatus(target.status) ||
        parsePointsValue(target.totalPoints, 0) > 0);

    const combinedFallback = sumPointsValue(target.basePoints, target.bonusPoints);
    const creditedPts =
      parsePointsValue(target.totalPoints, 0) > 0
        ? parsePointsValue(target.totalPoints, 0)
        : target.pendingPoints !== undefined && Number.isFinite(target.pendingPoints)
          ? parsePointsValue(target.pendingPoints, combinedFallback)
          : combinedFallback;

    if (wasCredited && target.technicianId) {
      const { data: liveTechRow } = await supabase
        .from('technicians')
        .select('points, total_installations')
        .eq('id', target.technicianId)
        .maybeSingle();

      const stateTech = state.technicians.find(
        (t) => t.id === target.technicianId
      );
      const currentPoints = liveTechRow
        ? parsePointsValue((liveTechRow as DbRow).points, stateTech?.points ?? 0)
        : parsePointsValue(stateTech?.points, 0);
      const currentCount = liveTechRow
        ? Math.max(
            0,
            Math.trunc(
              Number((liveTechRow as DbRow).total_installations) ||
                stateTech?.totalInstallations ||
                0
            )
          )
        : stateTech?.totalInstallations ?? 0;

      if (liveTechRow || stateTech) {
        const nextBalance = Math.max(0, sumPointsValue(currentPoints, -creditedPts));
        const nextCount = Math.max(0, currentCount - 1);

        const { error: techErr } = await supabase
          .from('technicians')
          .update({
            points: nextBalance,
            total_installations: nextCount,
          })
          .eq('id', target.technicianId);

        if (techErr) {
          return {
            success: false,
            error: `Record deleted, but failed to adjust technician points: ${techErr.message}`,
          };
        }
      }
    }

    const normalizedSerial = target.serialNumber.trim().toUpperCase();
    if (normalizedSerial) {
      const resetPatch: Record<string, unknown> = {
        is_claimed: false,
        claimed_by: null,
        claimed_at: null,
        status: 'available',
      };
      const { error: psErr } = await supabase
        .from('product_serials')
        .update(resetPatch)
        .eq('serial_number', normalizedSerial);

      if (psErr) {
        const msg = psErr.message.toLowerCase();
        const fallbackPatch: Record<string, unknown> = {};
        if (!msg.includes('is_claimed')) fallbackPatch.is_claimed = false;
        if (!msg.includes('claimed_by')) fallbackPatch.claimed_by = null;
        if (!msg.includes('claimed_at')) fallbackPatch.claimed_at = null;
        if (!msg.includes('status')) fallbackPatch.status = 'available';
        if (Object.keys(fallbackPatch).length > 0) {
          await supabase
            .from('product_serials')
            .update(fallbackPatch)
            .eq('serial_number', normalizedSerial);
        }
      }
    }
  }

  return { success: true };
}

export async function uploadRewardImageToSupabase(file: File): Promise<string> {
  if (!supabase) {
    throw new Error(MISSING_SUPABASE_KEYS_ERROR);
  }

  const fileExt = file.name.split('.').pop()?.toLowerCase() || 'png';
  const fileName = `reward-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${fileExt}`;

  const { error: uploadError } = await supabase.storage
    .from('rewards')
    .upload(fileName, file, {
      cacheControl: '3600',
      upsert: true,
    });

  if (uploadError) {
    throw new Error(uploadError.message);
  }

  const { data } = supabase.storage.from('rewards').getPublicUrl(fileName);
  return data.publicUrl;
}

export async function saveRewardToSupabase(
  reward: Omit<RewardItem, 'id'> & { id?: string | null }
): Promise<MutationResult<RewardItem>> {
  if (!supabase) {
    return { success: false, error: MISSING_SUPABASE_KEYS_ERROR };
  }

  const normalizedOptionPrice = parsePositiveOptionPrice(reward.optionPrice);

  const basePayload = {
    title_km: reward.titleKm.trim(),
    title_en: reward.titleEn.trim() || reward.titleKm.trim(),
    description_km: reward.descriptionKm.trim(),
    points_cost: Math.max(10, Math.min(100000, Math.round(reward.pointsCost))),
    stock: Math.max(0, Math.min(10000, Math.round(reward.stock))),
    category: reward.category,
    image_key: reward.imageKey ?? null,
    image_url:
      typeof reward.image === 'string' ? reward.image.trim() || null : null,
    requires_detail: reward.requiresDetail ?? null,
    detail_label_km: reward.detailLabelKm ?? null,
    detail_placeholder: reward.detailPlaceholder ?? null,
  };

  const payloadWithPrice = {
    ...basePayload,
    option_price: normalizedOptionPrice,
  };

  const isMissingOptionPriceColumn = (message: string) => {
    const lower = message.toLowerCase();
    return (
      lower.includes('option_price') &&
      (lower.includes('column') || lower.includes('schema cache'))
    );
  };

  if (!reward.titleKm.trim()) {
    return { success: false, error: 'សូមបញ្ចូលឈ្មោះរង្វាន់ជាមុនសិន។' };
  }

  const cleanRewardId = reward.id?.trim();
  if (cleanRewardId) {
    let { data, error } = await supabase
      .from('rewards')
      .update(payloadWithPrice)
      .eq('id', cleanRewardId)
      .select()
      .maybeSingle();
    if (error && isMissingOptionPriceColumn(error.message)) {
      const retry = await supabase
        .from('rewards')
        .update(basePayload)
        .eq('id', cleanRewardId)
        .select()
        .maybeSingle();
      data = retry.data;
      error = retry.error;
    }
    if (error) {
      return { success: false, error: `Supabase update error: ${error.message}` };
    }
    if (!data) {
      return {
        success: false,
        error: 'Supabase update error: Reward record not found or blocked by RLS policy.',
      };
    }
    return { success: true, data: mapRewardRow(data as DbRow) };
  }

  let { data, error } = await supabase
    .from('rewards')
    .insert(payloadWithPrice)
    .select()
    .maybeSingle();
  if (error && isMissingOptionPriceColumn(error.message)) {
    const retry = await supabase
      .from('rewards')
      .insert(basePayload)
      .select()
      .maybeSingle();
    data = retry.data;
    error = retry.error;
  }
  if (error) {
    return { success: false, error: `Supabase insert error: ${error.message}` };
  }
  return { success: true, data: data ? mapRewardRow(data as DbRow) : undefined };
}

export async function deleteRewardFromSupabase(
  rewardId: string
): Promise<MutationResult> {
  if (!supabase) {
    return { success: false, error: MISSING_SUPABASE_KEYS_ERROR };
  }
  const cleanId = rewardId.trim();
  if (!cleanId) {
    return { success: false, error: 'Supabase delete error: Reward ID is required.' };
  }
  const { error } = await supabase.from('rewards').delete().eq('id', cleanId);
  if (error) {
    return { success: false, error: `Supabase delete error: ${error.message}` };
  }
  return { success: true };
}

export async function updateRedemptionStatusInSupabase(
  state: ClubState,
  redemptionId: string,
  nextStatus: RedemptionStatus
): Promise<MutationResult> {
  if (!supabase) {
    return { success: false, error: MISSING_SUPABASE_KEYS_ERROR };
  }

  const target = state.redemptions.find((r) => r.id === redemptionId);
  if (!target || target.status === nextStatus) {
    return { success: true };
  }

  const { error: redErr } = await supabase
    .from('redemptions')
    .update({ status: nextStatus })
    .eq('id', redemptionId);

  if (redErr) {
    return { success: false, error: `Supabase update error: ${redErr.message}` };
  }

  let pointsRefund = 0;
  let stockDelta = 0;
  if (target.status !== 'rejected' && nextStatus === 'rejected') {
    pointsRefund = target.pointsCost;
    stockDelta = 1;
  } else if (target.status === 'rejected' && nextStatus !== 'rejected') {
    pointsRefund = -target.pointsCost;
    stockDelta = -1;
  }

  if (stockDelta !== 0 && target.rewardId) {
    const { data: liveRewardRow, error: rewLookupErr } = await supabase
      .from('rewards')
      .select('id, stock')
      .eq('id', target.rewardId)
      .maybeSingle();

    if (rewLookupErr) {
      return {
        success: false,
        error: `Supabase reward lookup error: ${rewLookupErr.message}`,
      };
    }

    if (liveRewardRow) {
      const currentStock = Math.max(
        0,
        numVal(liveRewardRow as DbRow, 0, 'stock')
      );
      const { error: rewUpdateErr } = await supabase
        .from('rewards')
        .update({ stock: Math.max(0, currentStock + stockDelta) })
        .eq('id', target.rewardId);

      if (rewUpdateErr) {
        return {
          success: false,
          error: `Supabase reward update error: ${rewUpdateErr.message}`,
        };
      }
    }
  }

  if (pointsRefund !== 0 && target.technicianId) {
    const { data: liveTechRow, error: techLookupErr } = await supabase
      .from('technicians')
      .select('id, points')
      .eq('id', target.technicianId)
      .maybeSingle();

    if (techLookupErr) {
      return {
        success: false,
        error: `Supabase technician lookup error: ${techLookupErr.message}`,
      };
    }

    if (liveTechRow) {
      const currentPoints = parsePointsValue(
        (liveTechRow as DbRow).points,
        0
      );
      const { error: techUpdateErr } = await supabase
        .from('technicians')
        .update({
          points: Math.max(0, sumPointsValue(currentPoints, pointsRefund)),
        })
        .eq('id', target.technicianId);

      if (techUpdateErr) {
        return {
          success: false,
          error: `Supabase technician update error: ${techUpdateErr.message}`,
        };
      }
    }
  }

  return { success: true };
}

export async function saveChecklistItemToSupabase(
  item: Omit<ChecklistItem, 'id'> & { id?: string | null }
): Promise<MutationResult<ChecklistItem>> {
  if (!supabase) {
    return { success: false, error: MISSING_SUPABASE_KEYS_ERROR };
  }

  if (!item.textKm.trim()) {
    return { success: false, error: 'សូមបញ្ចូលខ្លឹមសារត្រួតពិនិត្យជាមុនសិន។' };
  }

  const payload = {
    text_km: item.textKm.trim(),
    spec_note: item.specNote.trim(),
  };

  const cleanItemId = item.id?.trim();
  if (cleanItemId) {
    const { data, error } = await supabase
      .from('checklist_items')
      .update(payload)
      .eq('id', cleanItemId)
      .select()
      .maybeSingle();
    if (error) {
      return { success: false, error: `Supabase update error: ${error.message}` };
    }
    if (!data) {
      return {
        success: false,
        error: 'Supabase update error: Checklist item not found or blocked by RLS policy.',
      };
    }
    return {
      success: true,
      data: mapChecklistItemRow(data as DbRow),
    };
  }

  const { data, error } = await supabase
    .from('checklist_items')
    .insert(payload)
    .select()
    .maybeSingle();
  if (error) {
    return { success: false, error: `Supabase insert error: ${error.message}` };
  }
  return {
    success: true,
    data: data ? mapChecklistItemRow(data as DbRow) : undefined,
  };
}

export async function deleteChecklistItemFromSupabase(
  itemId: string
): Promise<MutationResult> {
  if (!supabase) {
    return { success: false, error: MISSING_SUPABASE_KEYS_ERROR };
  }
  const cleanId = itemId.trim();
  if (!cleanId) {
    return { success: false, error: 'Supabase delete error: Checklist ID is required.' };
  }
  const { error } = await supabase
    .from('checklist_items')
    .delete()
    .eq('id', cleanId);
  if (error) {
    return { success: false, error: `Supabase delete error: ${error.message}` };
  }
  return { success: true };
}

export async function createTechnicianInSupabase(payload: {
  displayName: string;
  phone: string;
  username?: string;
  tierName?: TechnicianTier;
  initialPoints?: number;
  status?: TechnicianStatus;
  telegramId?: number;
}): Promise<MutationResult<TechnicianProfile>> {
  if (!supabase) {
    return { success: false, error: MISSING_SUPABASE_KEYS_ERROR };
  }

  const cleanPhone = payload.phone.trim();
  const cleanName = payload.displayName.trim();
  if (cleanName.length < 2 || cleanPhone.replace(/\D/g, '').length < 8) {
    return {
      success: false,
      error: 'សូមបញ្ចូលឈ្មោះ និងលេខទូរស័ព្ទឱ្យបានត្រឹមត្រូវ (Valid name and phone required).',
    };
  }
  const tierName: TechnicianTier = payload.tierName ?? 'Silver';
  const status: TechnicianStatus = payload.status ?? 'approved';

  const { data: existingRows, error: checkErr } = await supabase
    .from('technicians')
    .select('id')
    .eq('phone', cleanPhone)
    .limit(1);

  if (checkErr) {
    return { success: false, error: `Supabase check error: ${checkErr.message}` };
  }
  if (existingRows && existingRows.length > 0) {
    return {
      success: false,
      error: 'លេខទូរស័ព្ទនេះត្រូវបានចុះឈ្មោះរួចហើយ (Phone number already registered).',
    };
  }

  const baseRecord: Record<string, unknown> = {
    display_name: cleanName,
    phone: cleanPhone,
    username: payload.username?.trim() || null,
    role_badge_km: 'ជាង',
    tier_name: tierName,
    tier_label_km: getTierLabelKm(tierName),
    points: parsePointsValue(payload.initialPoints, 0),
    total_installations: 0,
    total_redeemed: 0,
    status,
  };

  if (payload.telegramId && payload.telegramId > 0) {
    baseRecord.telegram_id = payload.telegramId;
  }

  let { data, error } = await supabase
    .from('technicians')
    .insert(baseRecord)
    .select()
    .maybeSingle();

  if (error && error.message.toLowerCase().includes('status')) {
    const withoutStatus = { ...baseRecord };
    delete withoutStatus.status;
    const retry = await supabase
      .from('technicians')
      .insert(withoutStatus)
      .select()
      .maybeSingle();
    data = retry.data;
    error = retry.error;
  }

  if (
    error &&
    error.message.toLowerCase().includes('telegram_id') &&
    (error.message.toLowerCase().includes('null') ||
      error.message.toLowerCase().includes('duplicate'))
  ) {
    const withUniquePlaceholder: Record<string, unknown> = {
      ...baseRecord,
      telegram_id: `-${Date.now().toString().slice(-8)}${Math.floor(10 + Math.random() * 89)}`,
    };
    const retryTg = await supabase
      .from('technicians')
      .insert(withUniquePlaceholder)
      .select()
      .maybeSingle();
    data = retryTg.data;
    error = retryTg.error;
  }

  if (error) {
    return { success: false, error: `Supabase insert error: ${error.message}` };
  }

  return {
    success: true,
    data: data ? mapTechnicianRow(data as DbRow) : undefined,
  };
}

export async function updateTechnicianAccountInSupabase(
  state: ClubState,
  technicianId: string,
  updates: { points?: number; tierName?: TechnicianTier; status?: TechnicianStatus }
): Promise<MutationResult> {
  if (!supabase) {
    return { success: false, error: MISSING_SUPABASE_KEYS_ERROR };
  }

  const existing = state.technicians.find((t) => t.id === technicianId);
  const nextTier = updates.tierName ?? existing?.tierName ?? 'Silver';
  const patch: Record<string, unknown> = {};

  if (typeof updates.points === 'number') {
    patch.points = parsePointsValue(updates.points, 0);
  }
  if (updates.tierName) {
    patch.tier_name = nextTier;
    patch.tier_label_km = getTierLabelKm(nextTier);
  }
  if (updates.status) {
    patch.status = updates.status;
  }

  const { error } = await supabase
    .from('technicians')
    .update(patch)
    .eq('id', technicianId);

  if (error) {
    return { success: false, error: `Supabase update error: ${error.message}` };
  }
  return { success: true };
}

// ============================================================================
// In-Memory Checklist Progress Helpers (Session UI State Only — No localStorage)
// ============================================================================

export function toggleChecklistForTechnicianState(
  state: ClubState,
  technicianId: string,
  itemId: string
): ClubState {
  const existing = state.checkedChecklistByTech[technicianId] ?? [];
  const updated = existing.includes(itemId)
    ? existing.filter((id) => id !== itemId)
    : [...existing, itemId];
  return {
    ...state,
    checkedChecklistByTech: {
      ...state.checkedChecklistByTech,
      [technicianId]: updated,
    },
  };
}

export function resetChecklistForTechnicianState(
  state: ClubState,
  technicianId: string
): ClubState {
  return {
    ...state,
    checkedChecklistByTech: {
      ...state.checkedChecklistByTech,
      [technicianId]: [],
    },
  };
}

// ============================================================================
// Promotion Management API Helpers (Admin CMS + Auto-Expiration Sync)
// ============================================================================

export interface SavePromotionPayload {
  id?: string | null;
  badgeKm: string;
  titleKm: string;
  subtitleKm: string;
  multiplierBadgeKm: string;
  bonusPoints?: number;
  modelCodes: string[];
  startDate: string;
  endDate: string;
  timezone?: string;
}

export async function syncPromotionsViaApi(): Promise<{
  success: boolean;
  promotions?: PromotionRecord[];
  expiredCount?: number;
  activatedCount?: number;
  error?: string;
}> {
  try {
    const res = await fetch('/api/promotions/sync', {
      method: 'POST',
      credentials: 'same-origin',
      cache: 'no-store',
      headers: {
        'X-Requested-With': 'LGMasterClub',
      },
    });
    const data = (await res.json()) as {
      success?: boolean;
      promotions?: PromotionRecord[];
      expiredCount?: number;
      activatedCount?: number;
      error?: string;
    };
    if (!res.ok || !data.success) {
      return { success: false, error: data.error };
    }
    return {
      success: true,
      promotions: data.promotions ?? [],
      expiredCount: data.expiredCount ?? 0,
      activatedCount: data.activatedCount ?? 0,
    };
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Network error syncing promotions.',
    };
  }
}

export async function fetchAdminPromotions(
  authToken?: string | null
): Promise<{
  success: boolean;
  promotions: PromotionRecord[];
  racModels?: RacModel[];
  warning?: string;
  error?: string;
}> {
  try {
    const headers = await resolveAdminRequestHeaders(authToken, false);
    const res = await fetch('/api/admin/promotions', {
      method: 'GET',
      credentials: 'same-origin',
      cache: 'no-store',
      headers,
    });
    const data = (await res.json()) as {
      success?: boolean;
      promotions?: PromotionRecord[];
      racModels?: RacModel[];
      warning?: string;
      error?: string;
    };
    if (!res.ok || !data.success) {
      return {
        success: false,
        promotions: [],
        error: data.error ?? `Failed to load promotions (HTTP ${res.status}).`,
      };
    }
    return {
      success: true,
      promotions: data.promotions ?? [],
      racModels: data.racModels,
      warning: data.warning,
    };
  } catch (err) {
    return {
      success: false,
      promotions: [],
      error: err instanceof Error ? err.message : 'Network error loading promotions.',
    };
  }
}

export async function savePromotionViaApi(
  payload: SavePromotionPayload,
  authToken?: string | null
): Promise<
  MutationResult<{
    promotion?: PromotionRecord;
    promotions: PromotionRecord[];
    racModels?: RacModel[];
  }>
> {
  try {
    const headers = await resolveAdminRequestHeaders(authToken, true);
    const res = await fetch('/api/admin/promotions', {
      method: 'POST',
      credentials: 'same-origin',
      cache: 'no-store',
      headers,
      body: JSON.stringify(payload),
    });
    const data = (await res.json()) as {
      success?: boolean;
      promotion?: PromotionRecord;
      promotions?: PromotionRecord[];
      racModels?: RacModel[];
      error?: string;
    };
    if (!res.ok || !data.success) {
      return {
        success: false,
        error: data.error ?? `Failed to save promotion (HTTP ${res.status}).`,
      };
    }
    return {
      success: true,
      data: {
        promotion: data.promotion,
        promotions: data.promotions ?? [],
        racModels: data.racModels,
      },
    };
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Network error saving promotion.',
    };
  }
}

export async function endPromotionEarlyViaApi(
  promotionId: string,
  authToken?: string | null
): Promise<
  MutationResult<{ promotions: PromotionRecord[]; racModels?: RacModel[] }>
> {
  try {
    const headers = await resolveAdminRequestHeaders(authToken, true);
    const res = await fetch('/api/admin/promotions', {
      method: 'PATCH',
      credentials: 'same-origin',
      cache: 'no-store',
      headers,
      body: JSON.stringify({ id: promotionId, action: 'end_early' }),
    });
    const data = (await res.json()) as {
      success?: boolean;
      promotions?: PromotionRecord[];
      racModels?: RacModel[];
      error?: string;
    };
    if (!res.ok || !data.success) {
      return {
        success: false,
        error: data.error ?? `Failed to end promotion (HTTP ${res.status}).`,
      };
    }
    return {
      success: true,
      data: {
        promotions: data.promotions ?? [],
        racModels: data.racModels,
      },
    };
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Network error ending promotion.',
    };
  }
}

export async function deletePromotionViaApi(
  promotionId: string,
  authToken?: string | null
): Promise<
  MutationResult<{ promotions: PromotionRecord[]; racModels?: RacModel[] }>
> {
  try {
    const headers = await resolveAdminRequestHeaders(authToken, true);
    const res = await fetch(
      `/api/admin/promotions?id=${encodeURIComponent(promotionId)}`,
      {
        method: 'DELETE',
        credentials: 'same-origin',
        cache: 'no-store',
        headers,
      }
    );
    const data = (await res.json()) as {
      success?: boolean;
      promotions?: PromotionRecord[];
      racModels?: RacModel[];
      error?: string;
    };
    if (!res.ok || !data.success) {
      return {
        success: false,
        error: data.error ?? `Failed to delete promotion (HTTP ${res.status}).`,
      };
    }
    return {
      success: true,
      data: {
        promotions: data.promotions ?? [],
        racModels: data.racModels,
      },
    };
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Network error deleting promotion.',
    };
  }
}

export async function uploadAccountAvatarViaApi(
  file: File,
  authToken?: string | null
): Promise<{ success: boolean; photoUrl?: string; error?: string }> {
  try {
    const headers = await resolveAdminRequestHeaders(authToken, false);
    const formData = new FormData();
    formData.append('file', file);

    const res = await fetch('/api/account/avatar', {
      method: 'POST',
      credentials: 'same-origin',
      cache: 'no-store',
      headers,
      body: formData,
    });
    const data = (await res.json()) as {
      success?: boolean;
      photoUrl?: string;
      error?: string;
    };
    if (!res.ok || !data.success || !data.photoUrl) {
      return {
        success: false,
        error:
          data.error ?? `Failed to upload profile photo (HTTP ${res.status}).`,
      };
    }
    return {
      success: true,
      photoUrl: data.photoUrl,
    };
  } catch (err) {
    return {
      success: false,
      error:
        err instanceof Error
          ? err.message
          : 'Network error uploading profile photo.',
    };
  }
}

export async function updateAccountProfileViaApi(
  payload: {
    fullName: string;
    phone: string;
    shopLocation: string;
    username: string;
    email: string;
    photoUrl?: string;
    currentPassword?: string;
    newPassword?: string;
    confirmPassword?: string;
  },
  authToken?: string | null
): Promise<
  MutationResult<{
    session?: AuthSession;
    token?: string;
    photoUrl?: string;
    passwordChanged?: boolean;
  }>
> {
  try {
    const headers = await resolveAdminRequestHeaders(authToken, true);
    const res = await fetch('/api/account/profile', {
      method: 'PATCH',
      credentials: 'same-origin',
      cache: 'no-store',
      headers,
      body: JSON.stringify(payload),
    });
    const data = (await res.json()) as {
      success?: boolean;
      session?: AuthSession;
      token?: string;
      photoUrl?: string;
      passwordChanged?: boolean;
      error?: string;
    };
    if (!res.ok || !data.success) {
      return {
        success: false,
        error:
          data.error ?? `Failed to update account profile (HTTP ${res.status}).`,
      };
    }
    return {
      success: true,
      data: {
        session: data.session,
        token: data.token,
        photoUrl: data.photoUrl,
        passwordChanged: data.passwordChanged,
      },
    };
  } catch (err) {
    return {
      success: false,
      error:
        err instanceof Error
          ? err.message
          : 'Network error updating account profile.',
    };
  }
}

// ============================================================================
// Admin Technicians Management API Helpers
// ============================================================================

async function fetchAdminWithRetry(
  url: string,
  init: Omit<RequestInit, 'headers'>,
  authToken?: string | null,
  includeJsonContentType = true
): Promise<Response> {
  const headers = await resolveAdminRequestHeaders(
    authToken,
    includeJsonContentType
  );
  const res = await fetch(url, {
    ...init,
    credentials: 'same-origin',
    headers,
  });

  if (res.status === 401) {
    const fallbackHeaders = await resolveAdminRequestHeaders(
      null,
      includeJsonContentType
    );
    if (
      fallbackHeaders.Authorization &&
      fallbackHeaders.Authorization !== headers.Authorization
    ) {
      return fetch(url, {
        ...init,
        credentials: 'same-origin',
        headers: fallbackHeaders,
      });
    }
  }

  return res;
}

export async function fetchAdminTechnicians(
  authToken?: string | null
): Promise<{
  success: boolean;
  technicians: TechnicianProfile[];
  error?: string;
}> {
  try {
    const res = await fetchAdminWithRetry(
      '/api/admin/technicians',
      { method: 'GET', cache: 'no-store' },
      authToken,
      false
    );
    const data = (await res.json()) as {
      success?: boolean;
      technicians?: TechnicianProfile[];
      error?: string;
    };
    if (!res.ok || !data.success) {
      return {
        success: false,
        technicians: [],
        error:
          data.error ?? `Failed to load technicians (HTTP ${res.status}).`,
      };
    }
    return {
      success: true,
      technicians: data.technicians ?? [],
    };
  } catch (err) {
    return {
      success: false,
      technicians: [],
      error:
        err instanceof Error
          ? err.message
          : 'Network error loading technicians.',
    };
  }
}

export interface AdminTechnicianUpdatePayload {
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

export async function createAdminTechnicianViaApi(
  payload: {
    displayName: string;
    phone: string;
    department?: string;
    username?: string;
    email?: string;
    tierName?: TechnicianTier;
    initialPoints?: number;
    status?: TechnicianStatus;
    newPassword?: string;
  },
  authToken?: string | null
): Promise<MutationResult<TechnicianProfile>> {
  try {
    const res = await fetchAdminWithRetry(
      '/api/admin/technicians',
      {
        method: 'POST',
        cache: 'no-store',
        body: JSON.stringify(payload),
      },
      authToken,
      true
    );
    const data = (await res.json()) as {
      success?: boolean;
      technician?: TechnicianProfile;
      error?: string;
    };
    if (!res.ok || !data.success) {
      return {
        success: false,
        error:
          data.error ?? `Failed to create technician (HTTP ${res.status}).`,
      };
    }
    return { success: true, data: data.technician };
  } catch (err) {
    return {
      success: false,
      error:
        err instanceof Error
          ? err.message
          : 'Network error creating technician.',
    };
  }
}

export async function updateAdminTechnicianViaApi(
  payload: AdminTechnicianUpdatePayload,
  authToken?: string | null
): Promise<
  MutationResult<{
    technician?: TechnicianProfile;
    passwordUpdatedAt?: string;
  }>
> {
  try {
    const res = await fetchAdminWithRetry(
      '/api/admin/technicians',
      {
        method: 'PATCH',
        cache: 'no-store',
        body: JSON.stringify(payload),
      },
      authToken,
      true
    );
    const data = (await res.json()) as {
      success?: boolean;
      technician?: TechnicianProfile;
      passwordUpdatedAt?: string;
      error?: string;
    };
    if (!res.ok || !data.success) {
      return {
        success: false,
        error:
          data.error ?? `Failed to update technician (HTTP ${res.status}).`,
      };
    }
    return {
      success: true,
      data: {
        technician: data.technician,
        passwordUpdatedAt: data.passwordUpdatedAt,
      },
    };
  } catch (err) {
    return {
      success: false,
      error:
        err instanceof Error
          ? err.message
          : 'Network error updating technician.',
    };
  }
}

export async function deleteAdminTechnicianViaApi(
  technicianId: string,
  mode: 'delete' | 'deactivate' = 'delete',
  authToken?: string | null
): Promise<
  MutationResult<{
    action?: 'deleted' | 'deactivated';
    technician?: TechnicianProfile;
  }>
> {
  try {
    const res = await fetchAdminWithRetry(
      '/api/admin/technicians',
      {
        method: 'DELETE',
        cache: 'no-store',
        body: JSON.stringify({ technicianId, mode }),
      },
      authToken,
      true
    );
    const data = (await res.json()) as {
      success?: boolean;
      action?: 'deleted' | 'deactivated';
      technician?: TechnicianProfile;
      error?: string;
    };
    if (!res.ok || !data.success) {
      return {
        success: false,
        error:
          data.error ?? `Failed to remove technician (HTTP ${res.status}).`,
      };
    }
    return {
      success: true,
      data: {
        action: data.action,
        technician: data.technician,
      },
    };
  } catch (err) {
      return {
        success: false,
        error:
          err instanceof Error
            ? err.message
            : 'Network error removing technician.',
      };
  }
}

// ============================================================================
// Points Table Models CMS (Admin Server-Side CRUD & Reorder)
// ============================================================================

export async function fetchAdminPointsTableViaApi(
  authToken?: string | null
): Promise<{
  success: boolean;
  rows: PointsTableModelRecord[];
  source?: 'points_table_models' | 'rac_models';
  migrationMissing?: boolean;
  error?: string;
}> {
  try {
    const res = await fetchAdminWithRetry(
      '/api/admin/points-table',
      {
        method: 'GET',
        cache: 'no-store',
      },
      authToken,
      false
    );
    const data = (await res.json()) as {
      success?: boolean;
      rows?: PointsTableModelRecord[];
      source?: 'points_table_models' | 'rac_models';
      migrationMissing?: boolean;
      error?: string;
    };
    if (!res.ok || !data.success) {
      return {
        success: false,
        rows: [],
        error: data.error ?? `Failed to load points table (HTTP ${res.status}).`,
      };
    }
    return {
      success: true,
      rows: data.rows ?? [],
      source: data.source,
      migrationMissing: data.migrationMissing,
    };
  } catch (err) {
    return {
      success: false,
      rows: [],
      error:
        err instanceof Error
          ? err.message
          : 'Network error loading points table.',
    };
  }
}

export async function saveAdminPointsTableRowViaApi(
  payload: {
    id?: string | null;
    sortOrder?: number;
    modelCode: string;
    hpLabel: string;
    points: number;
    isActive?: boolean;
  },
  authToken?: string | null
): Promise<
  MutationResult<{
    row?: PointsTableModelRecord;
    rows: PointsTableModelRecord[];
    source?: 'points_table_models' | 'rac_models';
  }>
> {
  try {
    const isUpdate = Boolean(payload.id && payload.id.trim());
    const res = await fetchAdminWithRetry(
      '/api/admin/points-table',
      {
        method: isUpdate ? 'PATCH' : 'POST',
        cache: 'no-store',
        body: JSON.stringify(payload),
      },
      authToken,
      true
    );
    const data = (await res.json()) as {
      success?: boolean;
      row?: PointsTableModelRecord;
      rows?: PointsTableModelRecord[];
      source?: 'points_table_models' | 'rac_models';
      error?: string;
    };
    if (!res.ok || !data.success) {
      return {
        success: false,
        error:
          data.error ?? `Failed to save points table row (HTTP ${res.status}).`,
      };
    }
    return {
      success: true,
      data: {
        row: data.row,
        rows: data.rows ?? [],
        source: data.source,
      },
    };
  } catch (err) {
    return {
      success: false,
      error:
        err instanceof Error
          ? err.message
          : 'Network error saving points table row.',
    };
  }
}

export async function reorderAdminPointsTableViaApi(
  orderedIds: string[],
  authToken?: string | null
): Promise<
  MutationResult<{
    rows: PointsTableModelRecord[];
    source?: 'points_table_models' | 'rac_models';
  }>
> {
  try {
    const res = await fetchAdminWithRetry(
      '/api/admin/points-table',
      {
        method: 'PATCH',
        cache: 'no-store',
        body: JSON.stringify({ action: 'reorder', orderedIds }),
      },
      authToken,
      true
    );
    const data = (await res.json()) as {
      success?: boolean;
      rows?: PointsTableModelRecord[];
      source?: 'points_table_models' | 'rac_models';
      error?: string;
    };
    if (!res.ok || !data.success) {
      return {
        success: false,
        error:
          data.error ?? `Failed to reorder points table (HTTP ${res.status}).`,
      };
    }
    return {
      success: true,
      data: {
        rows: data.rows ?? [],
        source: data.source,
      },
    };
  } catch (err) {
    return {
      success: false,
      error:
        err instanceof Error
          ? err.message
          : 'Network error reordering points table.',
    };
  }
}

export async function deleteAdminPointsTableRowViaApi(
  id: string,
  authToken?: string | null
): Promise<
  MutationResult<{
    rows: PointsTableModelRecord[];
    source?: 'points_table_models' | 'rac_models';
  }>
> {
  try {
    const res = await fetchAdminWithRetry(
      `/api/admin/points-table?id=${encodeURIComponent(id)}`,
      {
        method: 'DELETE',
        cache: 'no-store',
        body: JSON.stringify({ id }),
      },
      authToken,
      true
    );
    const data = (await res.json()) as {
      success?: boolean;
      rows?: PointsTableModelRecord[];
      source?: 'points_table_models' | 'rac_models';
      error?: string;
    };
    if (!res.ok || !data.success) {
      return {
        success: false,
        error:
          data.error ??
          `Failed to delete points table row (HTTP ${res.status}).`,
      };
    }
    return {
      success: true,
      data: {
        rows: data.rows ?? [],
        source: data.source,
      },
    };
  } catch (err) {
    return {
      success: false,
      error:
        err instanceof Error
          ? err.message
          : 'Network error deleting points table row.',
    };
  }
}