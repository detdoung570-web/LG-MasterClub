'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AirVent,
  AlertCircle,
  AlertTriangle,
  Award,
  Calendar,
  Camera,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Database,
  Download,
  Edit3,
  Eye,
  FileSpreadsheet,
  Gift,
  ImagePlus,
  LayoutDashboard,
  Link2,
  ListOrdered,
  Loader2,
  Lock,
  LogOut,
  Mail,
  MapPin,
  Phone,
  Plus,
  PowerOff,
  RefreshCw,
  Save,
  Search,
  Send,
  Settings2,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Trash2,
  Upload,
  UserCheck,
  UserPlus,
  Users,
  Video,
  Wrench,
  X,
  XCircle,
} from 'lucide-react';
import Image from 'next/image';
import AdminPointsTablePanel from '@/components/AdminPointsTablePanel';
import AdminSubmissionReview from '@/components/AdminSubmissionReview';
import AdminTechnicianManageModal from '@/components/AdminTechnicianManageModal';
import AdminUserApprovals from '@/components/AdminUserApprovals';
import PromoModelSelector from '@/components/PromoModelSelector';
import {
  formatPointsValue,
  formatPositiveOptionPrice,
  parsePointsValue,
  parsePositiveOptionPrice,
} from '@/lib/pointsUtils';
import {
  buildPromotionSummaryKm,
  computeEffectivePromotionStatus,
  extractBonusPointsFromBadge,
  formatPhnomPenhDateRange,
  formatPhnomPenhDateTime,
  fromPhnomPenhInputValue,
  parsePromotionTimestampMs,
  toPhnomPenhInputValue,
} from '@/lib/promoUtils';
import {
  parseRacSerialSpreadsheet,
  type ParsedSpreadsheetResult,
  type SerialImportSyncResult,
  type SerialSyncProgress,
} from '@/lib/racSerialImport';
import { scrollMainViewToTop } from '@/lib/scrollUtils';
import {
  clearProductSerialsInSupabase,
  deletePromotionViaApi,
  endPromotionEarlyViaApi,
  fetchAdminPromotions,
  fetchAdminTechnicians,
  resolveAdminRequestHeaders,
  savePromotionViaApi,
  syncParsedSerialImport,
  syncPromotionsViaApi,
  uploadRewardImageToSupabase,
  type MutationResult,
} from '@/lib/supabaseClient';
import {
  formatDisplayEmail,
  formatPasswordLastUpdated,
  formatTechnicianMemberId,
  getTechnicianInitial,
} from '@/lib/technicianFormat';
import { parseSafeVideoUrl } from '@/lib/videoUtils';
import type {
  AdminTabId,
  AuthSession,
  ChecklistItem,
  ClubState,
  InstallationStatus,
  ProductSerialRecord,
  PromotionRecord,
  PromotionStatus,
  RacModel,
  RedemptionStatus,
  RewardItem,
  TechnicianProfile,
  TechnicianStatus,
  TechnicianTier,
  TrainingVideo,
} from '@/types/club';

interface AdminDashboardProps {
  session: AuthSession;
  authToken?: string | null;
  state: ClubState;
  isSupabaseConfigured: boolean;
  isSyncing: boolean;
  syncErrors: string[];
  onRefreshData: () => Promise<void>;
  onUpsertRacModel: (
    model: Omit<RacModel, 'id'> & { id?: string | null }
  ) => Promise<MutationResult>;
  onDeleteRacModel: (modelId: string) => Promise<MutationResult>;
  onUpdateInstallationStatus: (
    installationId: string,
    status: InstallationStatus,
    rejectionReason?: string
  ) => Promise<MutationResult>;
  onDeleteInstallation?: (
    installationId: string,
    adjustBalanceAndSerial?: boolean
  ) => Promise<MutationResult>;
  onUpsertReward: (
    reward: Omit<RewardItem, 'id'> & { id?: string | null }
  ) => Promise<MutationResult>;
  onDeleteReward: (rewardId: string) => Promise<MutationResult>;
  onUpdateRedemptionStatus: (
    redemptionId: string,
    status: RedemptionStatus
  ) => Promise<MutationResult>;
  onUpsertChecklistItem: (
    item: Omit<ChecklistItem, 'id'> & { id?: string | null }
  ) => Promise<MutationResult>;
  onDeleteChecklistItem: (itemId: string) => Promise<MutationResult>;
  onUpsertTrainingVideo: (payload: {
    id?: string | null;
    episode: number;
    title: string;
    duration: string;
    youtubeUrl: string;
    summary: string;
  }) => Promise<MutationResult>;
  onDeleteTrainingVideo: (videoId: string) => Promise<MutationResult>;
  onCreateTechnician?: (payload: {
    displayName: string;
    phone: string;
    department?: string;
    username?: string;
    email?: string;
    tierName: TechnicianTier;
    initialPoints?: number;
    newPassword?: string;
  }) => Promise<MutationResult<TechnicianProfile>>;
  onUpdateTechnicianApproval?: (
    technicianId: string,
    status: TechnicianStatus
  ) => Promise<MutationResult>;
  onUpdateTechnician: (
    technicianId: string,
    updates: {
      points?: number;
      tierName?: TechnicianTier;
      status?: TechnicianStatus;
    }
  ) => Promise<MutationResult>;
  onSwitchToTechnicianView: () => void;
  onLogout: () => void;
}

const ADMIN_TABS: {
  id: AdminTabId;
  labelKm: string;
  labelEn: string;
  icon: typeof LayoutDashboard;
}[] = [
  {
    id: 'promo',
    labelKm: 'ទំព័រដើម & ប្រូម៉ូសិន',
    labelEn: 'Home & Promo CMS',
    icon: LayoutDashboard,
  },
  {
    id: 'models',
    labelKm: 'ម៉ូដែល & លេខស៊េរី',
    labelEn: 'RAC Models & Serials',
    icon: AirVent,
  },
  {
    id: 'points_table',
    labelKm: 'តារាងពិន្ទុ (Points)',
    labelEn: 'Points Table Models',
    icon: ListOrdered,
  },
  {
    id: 'verifications',
    labelKm: 'ផ្ទៀងផ្ទាត់រូបភាព',
    labelEn: 'Photo Proof Audit',
    icon: Camera,
  },
  {
    id: 'rewards',
    labelKm: 'រង្វាន់ & សំណើដោះដូរ',
    labelEn: 'Rewards & Redemptions',
    icon: Gift,
  },
  {
    id: 'tech',
    labelKm: 'បច្ចេកទេស & វីដេអូ',
    labelEn: 'Checklist & Video CMS',
    icon: Video,
  },
  {
    id: 'user_approvals',
    labelKm: 'អនុម័តអ្នកប្រើថ្មី',
    labelEn: 'User Approvals',
    icon: UserCheck,
  },
  {
    id: 'technicians',
    labelKm: 'គណនីជាងបច្ចេកទេស',
    labelEn: 'Technicians',
    icon: Users,
  },
];

function resolveRewardImageString(img: unknown): string {
  if (!img) return '';
  if (typeof img === 'string') return img;
  if (
    typeof img === 'object' &&
    'src' in img &&
    typeof (img as { src?: unknown }).src === 'string'
  ) {
    return (img as { src: string }).src;
  }
  return '';
}

export default function AdminDashboard({
  session,
  authToken,
  state,
  isSupabaseConfigured,
  isSyncing,
  syncErrors,
  onRefreshData,
  onUpsertRacModel,
  onDeleteRacModel,
  onUpdateInstallationStatus,
  onDeleteInstallation,
  onUpsertReward,
  onDeleteReward,
  onUpdateRedemptionStatus,
  onUpsertChecklistItem,
  onDeleteChecklistItem,
  onUpsertTrainingVideo,
  onDeleteTrainingVideo,
  onCreateTechnician,
  onUpdateTechnicianApproval,
  onUpdateTechnician,
  onSwitchToTechnicianView,
  onLogout,
}: AdminDashboardProps) {
  const [activeTab, setActiveTab] = useState<AdminTabId>('promo');

  // --- Tab 1: Promotion Setup & Promotion History State ---
  const [editingPromoId, setEditingPromoId] = useState<string | null>(null);
  const [promoBadgeKm, setPromoBadgeKm] = useState('ប្រូម៉ូសិនពិសេស');
  const [promoMultiplierBadgeKm, setPromoMultiplierBadgeKm] = useState('15ពិន្ទុបន្ថែម');
  const [promoSelectedModels, setPromoSelectedModels] = useState<string[]>([]);
  const [promoTitleKm, setPromoTitleKm] = useState('');
  const [promoSubtitleKm, setPromoSubtitleKm] = useState('');
  const [promoStartLocal, setPromoStartLocal] = useState(() =>
    toPhnomPenhInputValue(new Date())
  );
  const [promoEndLocal, setPromoEndLocal] = useState(() =>
    toPhnomPenhInputValue(new Date(Date.now() + 7 * 24 * 60 * 60 * 1000))
  );
  const [isSavingPromo, setIsSavingPromo] = useState(false);
  const [livePromotionsSnapshot, setLivePromotionsSnapshot] = useState<
    PromotionRecord[] | null
  >(null);
  const [isLoadingPromotions, setIsLoadingPromotions] = useState(false);
  const [viewingPromotion, setViewingPromotion] =
    useState<PromotionRecord | null>(null);
  const [confirmDeletePromoId, setConfirmDeletePromoId] = useState<string | null>(
    null
  );
  const [promoActionId, setPromoActionId] = useState<string | null>(null);
  const [promoFormAlert, setPromoFormAlert] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);
  const [promoHistoryAlert, setPromoHistoryAlert] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  // --- Tab 2: RAC Models, Excel Bulk Import & Serials State ---
  const [editingModelId, setEditingModelId] = useState<string | null>(null);
  const [modelCode, setModelCode] = useState('');
  const [modelName, setModelName] = useState('');
  const [modelDisplayName, setModelDisplayName] = useState('');
  const [modelSeries, setModelSeries] = useState('VM Series');
  const [modelCapacity, setModelCapacity] = useState('1.0 HP');
  const [modelBasePts, setModelBasePts] = useState('150');
  const [modelBonusPts, setModelBonusPts] = useState('0');
  const [modelPrefix, setModelPrefix] = useState('LG-VM');
  const [serialQuery, setSerialQuery] = useState('');
  const [isSavingModel, setIsSavingModel] = useState(false);

  const excelFileInputRef = useRef<HTMLInputElement | null>(null);
  const [isImportingExcel, setIsImportingExcel] = useState(false);
  const [parsedPreview, setParsedPreview] =
    useState<ParsedSpreadsheetResult | null>(null);
  const [clearBeforeImport, setClearBeforeImport] = useState(false);
  const [autoCreateMissingModels, setAutoCreateMissingModels] = useState(true);
  const [syncProgress, setSyncProgress] = useState<SerialSyncProgress | null>(
    null
  );
  const [importResult, setImportResult] =
    useState<SerialImportSyncResult | null>(null);
  const [showImportErrors, setShowImportErrors] = useState(false);
  const [showConfirmClearSerials, setShowConfirmClearSerials] = useState(false);
  const [isClearingSerials, setIsClearingSerials] = useState(false);
  const [selectedModelFilter, setSelectedModelFilter] = useState<string>('all');
  const [inventoryQuery, setInventoryQuery] = useState('');
  const [liveModelsSnapshot, setLiveModelsSnapshot] = useState<{
    racModels: RacModel[];
    productSerials: ProductSerialRecord[];
  } | null>(null);
  const [isRefreshingModels, setIsRefreshingModels] = useState(false);
  const [excelAlert, setExcelAlert] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  // --- Tab 3: Rewards & Redemptions State ---
  const [editingRewardId, setEditingRewardId] = useState<string | null>(null);
  const [rewTitleKm, setRewTitleKm] = useState('');
  const [rewDescKm, setRewDescKm] = useState('');
  const [rewPoints, setRewPoints] = useState('300');
  const [rewOptionPrice, setRewOptionPrice] = useState('');
  const [rewStock, setRewStock] = useState('25');
  const [rewCategory, setRewCategory] = useState<'apparel' | 'voucher' | 'gear'>('gear');
  const [rewImageUrl, setRewImageUrl] = useState('');
  const [rewImageFile, setRewImageFile] = useState<File | null>(null);
  const [rewImagePreview, setRewImagePreview] = useState<string>('');
  const [rewImageError, setRewImageError] = useState<string | null>(null);
  const [isSavingReward, setIsSavingReward] = useState(false);
  const rewardFileInputRef = useRef<HTMLInputElement | null>(null);

  // --- Tab 4: Checklist & Video CMS State ---
  const [editingCheckId, setEditingCheckId] = useState<string | null>(null);
  const [checkTextKm, setCheckTextKm] = useState('');
  const [checkSpecNote, setCheckSpecNote] = useState('');
  const [isSavingChecklist, setIsSavingChecklist] = useState(false);

  const [editingVideoId, setEditingVideoId] = useState<string | null>(null);
  const [vidEpisode, setVidEpisode] = useState('1');
  const [vidTitleKm, setVidTitleKm] = useState('');
  const [vidDuration, setVidDuration] = useState('15 Min');
  const [vidCategory, setVidCategory] = useState('Technical Video');
  const [vidSummaryKm, setVidSummaryKm] = useState('');
  const [vidUrl, setVidUrl] = useState('');
  const [vidUrlError, setVidUrlError] = useState<string | null>(null);
  const [isSavingVideo, setIsSavingVideo] = useState(false);
  const [deletingVideoId, setDeletingVideoId] = useState<string | null>(null);
  const [videoAlert, setVideoAlert] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  // --- Tab 5: Technicians Management & Add Technician State ---
  const [techSearch, setTechSearch] = useState('');
  const [techStatusFilter, setTechStatusFilter] = useState<'all' | 'active' | 'suspended'>('all');
  const [liveTechniciansSnapshot, setLiveTechniciansSnapshot] = useState<
    TechnicianProfile[] | null
  >(null);
  const [isLoadingTechnicians, setIsLoadingTechnicians] = useState(false);
  const [managingTechnician, setManagingTechnician] =
    useState<TechnicianProfile | null>(null);
  const [failedTechAvatarUrls, setFailedTechAvatarUrls] = useState<
    Record<string, boolean>
  >({});
  const [pointsDrafts, setPointsDrafts] = useState<Record<string, string>>({});
  const [showAddTechForm, setShowAddTechForm] = useState(false);
  const [newTechName, setNewTechName] = useState('');
  const [newTechPhone, setNewTechPhone] = useState('');
  const [newTechDepartment, setNewTechDepartment] = useState('');
  const [newTechUsername, setNewTechUsername] = useState('');
  const [newTechEmail, setNewTechEmail] = useState('');
  const [newTechTier, setNewTechTier] = useState<TechnicianTier>('Silver');
  const [newTechPoints, setNewTechPoints] = useState('0');
  const [newTechPassword, setNewTechPassword] = useState('');
  const [isCreatingTech, setIsCreatingTech] = useState(false);
  const [updatingApprovalId, setUpdatingApprovalId] = useState<string | null>(null);
  const [techAlert, setTechAlert] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  const fetchAuthoritativeModelsAndSerials = useCallback(async () => {
    setIsRefreshingModels(true);
    try {
      await onRefreshData();
      const headers = await resolveAdminRequestHeaders(authToken, false);
      const res = await fetch('/api/admin/product-serials', {
        method: 'GET',
        credentials: 'same-origin',
        cache: 'no-store',
        headers,
      });
      if (res.ok) {
        const data = (await res.json()) as {
          success?: boolean;
          racModels?: RacModel[];
          productSerials?: ProductSerialRecord[];
        };
        if (data.success && Array.isArray(data.racModels)) {
          setLiveModelsSnapshot({
            racModels: data.racModels,
            productSerials: data.productSerials ?? [],
          });
        }
      }
    } catch {
      // Keep ClubState fallback if admin endpoint is unreachable
    } finally {
      setIsRefreshingModels(false);
    }
  }, [authToken, onRefreshData]);

  useEffect(() => {
    if (activeTab !== 'models') return;
    let cancelled = false;
    void resolveAdminRequestHeaders(authToken, false)
      .then((headers) =>
        fetch('/api/admin/product-serials', {
          method: 'GET',
          credentials: 'same-origin',
          cache: 'no-store',
          headers,
        })
      )
      .then(async (res) => {
        if (!res.ok || cancelled) return;
        const data = (await res.json()) as {
          success?: boolean;
          racModels?: RacModel[];
          productSerials?: ProductSerialRecord[];
        };
        if (!cancelled && data.success && Array.isArray(data.racModels)) {
          setLiveModelsSnapshot({
            racModels: data.racModels,
            productSerials: data.productSerials ?? [],
          });
        }
      })
      .catch(() => {
        // Keep ClubState fallback if admin endpoint is unreachable
      });

    return () => {
      cancelled = true;
    };
  }, [activeTab, authToken]);

  const fetchAuthoritativePromotions = useCallback(async () => {
    setIsLoadingPromotions(true);
    try {
      const res = await fetchAdminPromotions(authToken);
      if (res.success) {
        setLivePromotionsSnapshot(res.promotions);
        if (res.racModels) {
          setLiveModelsSnapshot((prev) => ({
            racModels: res.racModels!,
            productSerials: prev?.productSerials ?? state.productSerials,
          }));
        }
        if (res.warning) {
          setPromoHistoryAlert({ type: 'error', message: res.warning });
        }
      }
    } finally {
      setIsLoadingPromotions(false);
    }
  }, [authToken, state.productSerials]);

  const handleSyncPromotionStatus = useCallback(async () => {
    setPromoHistoryAlert(null);
    await fetchAuthoritativePromotions();
    await onRefreshData();
  }, [fetchAuthoritativePromotions, onRefreshData]);

  useEffect(() => {
    if (activeTab !== 'promo') return;
    let cancelled = false;
    void fetchAdminPromotions(authToken).then((res) => {
      if (cancelled || !res.success) return;
      setLivePromotionsSnapshot(res.promotions);
      if (res.racModels) {
        setLiveModelsSnapshot((prev) => ({
          racModels: res.racModels!,
          productSerials: prev?.productSerials ?? state.productSerials,
        }));
      }
      if (res.warning) {
        setPromoHistoryAlert({ type: 'error', message: res.warning });
      }
    });
    return () => {
      cancelled = true;
    };
  }, [activeTab, authToken, state.productSerials]);

  const fetchAuthoritativeTechnicians = useCallback(async () => {
    setIsLoadingTechnicians(true);
    try {
      const res = await fetchAdminTechnicians(authToken);
      if (res.success && res.technicians.length > 0) {
        setLiveTechniciansSnapshot(res.technicians);
      } else if (res.success) {
        setLiveTechniciansSnapshot(res.technicians);
      }
    } finally {
      setIsLoadingTechnicians(false);
    }
  }, [authToken]);

  const syncApprovedUsersToTechnicians = useCallback(async () => {
    try {
      const headers = await resolveAdminRequestHeaders(authToken, false);
      const res = await fetch('/api/admin/user-approvals', {
        method: 'GET',
        credentials: 'same-origin',
        cache: 'no-store',
        headers,
      });
      if (!res.ok) return;
      const data = (await res.json()) as {
        success?: boolean;
        syncedCount?: number;
      };
      if (data.success && (data.syncedCount ?? 0) > 0) {
        await onRefreshData();
      }
    } catch {
      // Ignore silent sync error
    }
  }, [authToken, onRefreshData]);

  useEffect(() => {
    if (activeTab !== 'technicians') return;
    void syncApprovedUsersToTechnicians().then(() =>
      fetchAuthoritativeTechnicians()
    );
  }, [activeTab, syncApprovedUsersToTechnicians, fetchAuthoritativeTechnicians]);

  useEffect(() => {
    return () => {
      if (rewImagePreview && rewImagePreview.startsWith('blob:')) {
        URL.revokeObjectURL(rewImagePreview);
      }
    };
  }, [rewImagePreview]);

  const handleSelectAdminTab = (nextTab: AdminTabId) => {
    setActiveTab(nextTab);
    if (nextTab === 'promo') {
      void fetchAuthoritativePromotions().then(() => onRefreshData());
    } else if (nextTab === 'models') {
      void fetchAuthoritativeModelsAndSerials();
    } else if (nextTab === 'technicians') {
      void syncApprovedUsersToTechnicians()
        .then(() => fetchAuthoritativeTechnicians())
        .then(() => onRefreshData());
    } else {
      void onRefreshData();
    }
  };

  const displayedPromotions = livePromotionsSnapshot ?? state.promotions;
  const displayedRacModels = liveModelsSnapshot?.racModels ?? state.racModels;
  const displayedProductSerials =
    liveModelsSnapshot?.productSerials ?? state.productSerials;

  // Auto-sync when an active or scheduled promotion hits its start or expiration timestamp
  useEffect(() => {
    const nowMs = Date.now();
    let nearestBoundaryMs: number | null = null;

    for (const promo of displayedPromotions) {
      if (promo.status === 'ended' || promo.status === 'expired') continue;
      if (promo.endedAt || promo.isActive === false) continue;

      const startMs = parsePromotionTimestampMs(promo.startDate, promo.timezone);
      const endMs = parsePromotionTimestampMs(promo.endDate, promo.timezone);

      if (promo.status === 'scheduled' && Number.isFinite(startMs)) {
        const delta = startMs - nowMs;
        if (delta <= 0) {
          nearestBoundaryMs = 250;
          break;
        }
        if (nearestBoundaryMs === null || delta < nearestBoundaryMs) {
          nearestBoundaryMs = delta;
        }
      }

      if (Number.isFinite(endMs)) {
        const delta = endMs - nowMs;
        if (delta <= 0) {
          nearestBoundaryMs = 250;
          break;
        }
        if (nearestBoundaryMs === null || delta < nearestBoundaryMs) {
          nearestBoundaryMs = delta;
        }
      }
    }

    if (nearestBoundaryMs === null) return;
    // Clamp to max ~24 days to avoid 32-bit setTimeout overflow
    const clampedDelay = Math.min(2_000_000_000, Math.max(250, nearestBoundaryMs + 400));

    const timer = window.setTimeout(() => {
      void syncPromotionsViaApi().then(async (syncRes) => {
        if (syncRes.success && syncRes.promotions) {
          setLivePromotionsSnapshot(syncRes.promotions);
        }
        await onRefreshData();
        if (activeTab === 'models' || activeTab === 'promo') {
          await fetchAuthoritativePromotions();
        }
      });
    }, clampedDelay);

    return () => window.clearTimeout(timer);
  }, [displayedPromotions, activeTab, onRefreshData, fetchAuthoritativePromotions]);

  const modelSerialCounts = useMemo(() => {
    const byId = new Map<string, number>();
    const byCode = new Map<string, number>();
    for (const ps of displayedProductSerials) {
      if (ps.modelId) {
        byId.set(ps.modelId, (byId.get(ps.modelId) ?? 0) + 1);
      } else if (ps.modelCode) {
        const key = ps.modelCode.trim().toUpperCase();
        byCode.set(key, (byCode.get(key) ?? 0) + 1);
      }
    }
    return { byId, byCode };
  }, [displayedProductSerials]);

  const racModelCodeSet = useMemo(
    () => new Set(displayedRacModels.map((m) => m.code.trim().toUpperCase())),
    [displayedRacModels]
  );

  const filteredProductSerials = useMemo(() => {
    const q = inventoryQuery.trim().toLowerCase();
    return displayedProductSerials.filter((ps) => {
      if (selectedModelFilter !== 'all') {
        const matchesModel =
          ps.modelId === selectedModelFilter ||
          ps.modelCode.trim().toUpperCase() ===
            selectedModelFilter.trim().toUpperCase();
        if (!matchesModel) return false;
      }
      if (!q) return true;
      return (
        ps.serialNumber.toLowerCase().includes(q) ||
        ps.modelCode.toLowerCase().includes(q) ||
        (ps.modelName ?? '').toLowerCase().includes(q)
      );
    });
  }, [displayedProductSerials, selectedModelFilter, inventoryQuery]);

  const pendingRedemptionsCount = useMemo(
    () => state.redemptions.filter((r) => r.status === 'pending').length,
    [state.redemptions]
  );
  const verifiedInstallsCount = useMemo(
    () =>
      state.installations.filter((i) => i.status !== 'rejected').length,
    [state.installations]
  );
  const displayedTechnicians = useMemo(
    () => liveTechniciansSnapshot ?? state.technicians,
    [liveTechniciansSnapshot, state.technicians]
  );

  const pendingTechnicians = useMemo(
    () => displayedTechnicians.filter((t) => t.status === 'pending'),
    [displayedTechnicians]
  );

  const filteredSerials = useMemo(() => {
    const q = serialQuery.trim().toLowerCase();
    if (!q) return state.installations;
    return state.installations.filter(
      (i) =>
        i.serialNumber.toLowerCase().includes(q) ||
        i.modelCode.toLowerCase().includes(q) ||
        i.technicianName.toLowerCase().includes(q)
    );
  }, [state.installations, serialQuery]);

  const technicianCounts = useMemo(() => {
    const base = displayedTechnicians.filter(
      (t) => t.status !== 'pending' && t.status !== 'rejected'
    );
    const activeCount = base.filter((t) => t.status !== 'suspended').length;
    const suspendedCount = base.filter((t) => t.status === 'suspended').length;
    return {
      all: base.length,
      active: activeCount,
      suspended: suspendedCount,
    };
  }, [displayedTechnicians]);

  const filteredTechnicians = useMemo(() => {
    const q = techSearch.trim().toLowerCase();
    const list = displayedTechnicians.filter((t) => {
      if (t.status === 'pending' || t.status === 'rejected') return false;
      if (techStatusFilter === 'active') return t.status !== 'suspended';
      if (techStatusFilter === 'suspended') return t.status === 'suspended';
      return true;
    });
    if (!q) return list;
    return list.filter((t) => {
      const memberId = formatTechnicianMemberId(t).toLowerCase();
      const displayEmail = formatDisplayEmail(t.email).toLowerCase();
      return (
        t.displayName.toLowerCase().includes(q) ||
        t.phone.toLowerCase().includes(q) ||
        memberId.includes(q) ||
        (t.department?.toLowerCase().includes(q) ?? false) ||
        (t.username?.toLowerCase().includes(q) ?? false) ||
        displayEmail.includes(q) ||
        t.tierName.toLowerCase().includes(q)
      );
    });
  }, [displayedTechnicians, techSearch, techStatusFilter]);

  // --- Handlers: Tab 1 (Promotions CRUD & bonus_points Sync) ---
  const extractedPromoBonusPoints = useMemo(
    () => extractBonusPointsFromBadge(promoMultiplierBadgeKm),
    [promoMultiplierBadgeKm]
  );

  const previewPromoStartIso = useMemo(
    () => fromPhnomPenhInputValue(promoStartLocal) ?? '',
    [promoStartLocal]
  );
  const previewPromoEndIso = useMemo(
    () => fromPhnomPenhInputValue(promoEndLocal) ?? '',
    [promoEndLocal]
  );

  const previewPromoSummaryKm = useMemo(
    () =>
      buildPromotionSummaryKm(
        promoSelectedModels,
        extractedPromoBonusPoints,
        promoMultiplierBadgeKm
      ),
    [promoSelectedModels, extractedPromoBonusPoints, promoMultiplierBadgeKm]
  );

  const resetPromoForm = (clearAlert = true) => {
    if (clearAlert) {
      setPromoFormAlert(null);
    }
    setEditingPromoId(null);
    setPromoBadgeKm('ប្រូម៉ូសិនពិសេស');
    setPromoMultiplierBadgeKm('15ពិន្ទុបន្ថែម');
    setPromoSelectedModels([]);
    setPromoTitleKm('');
    setPromoSubtitleKm('');
    setPromoStartLocal(toPhnomPenhInputValue(new Date()));
    setPromoEndLocal(
      toPhnomPenhInputValue(new Date(Date.now() + 7 * 24 * 60 * 60 * 1000))
    );
  };

  const handleEditPromotion = (promo: PromotionRecord) => {
    setPromoFormAlert(null);
    setConfirmDeletePromoId(null);
    const cleanId = promo.id?.trim() ?? '';
    if (!cleanId) {
      setPromoFormAlert({
        type: 'error',
        message: 'មិនអាចកែប្រែប្រូម៉ូសិននេះបានទេ ដោយសារមិនមានលេខសម្គាល់ (Missing promotion ID).',
      });
      return;
    }
    setEditingPromoId(cleanId);
    setPromoBadgeKm(promo.badgeKm);
    setPromoMultiplierBadgeKm(
      promo.multiplierBadgeKm || `${promo.bonusPoints}ពិន្ទុបន្ថែម`
    );
    setPromoSelectedModels(promo.modelCodes);
    setPromoTitleKm(promo.titleKm);
    setPromoSubtitleKm(promo.subtitleKm);
    setPromoStartLocal(toPhnomPenhInputValue(promo.startDate));
    setPromoEndLocal(toPhnomPenhInputValue(promo.endDate));
    scrollMainViewToTop();
  };

  const handleSavePromo = async (e: React.FormEvent) => {
    e.preventDefault();
    setPromoFormAlert(null);

    const isEditingMode = editingPromoId !== null;
    const cleanEditingId = editingPromoId?.trim() ?? '';
    if (isEditingMode && !cleanEditingId) {
      setPromoFormAlert({
        type: 'error',
        message: 'មិនអាចរក្សាទុកការកែប្រែបានទេ ដោយសារមិនមានលេខសម្គាល់ប្រូម៉ូសិន (Missing promotion ID).',
      });
      return;
    }

    if (promoSelectedModels.length === 0) {
      setPromoFormAlert({
        type: 'error',
        message:
          'សូមជ្រើសរើស ឬ បញ្ចូលលេខកូដម៉ូដែលយ៉ាងតិច ១ ម៉ូដែលជាមុនសិន។',
      });
      return;
    }

    if (extractedPromoBonusPoints <= 0) {
      setPromoFormAlert({
        type: 'error',
        message:
          'សូមបញ្ចូលតម្លៃពិន្ទុបន្ថែមជាលេខធំជាង 0 ក្នុងប្រអប់ ស្លាកពិន្ទុបន្ថែម (Multiplier Badge) — ឧ. "15ពិន្ទុបន្ថែម" ឬ "15"។',
      });
      return;
    }

    const startIso = fromPhnomPenhInputValue(promoStartLocal);
    const endIso = fromPhnomPenhInputValue(promoEndLocal);
    if (!startIso || !endIso) {
      setPromoFormAlert({
        type: 'error',
        message:
          'សូមជ្រើសរើសកាលបរិច្ឆេទចាប់ផ្តើម និង បញ្ចប់ឱ្យបានត្រឹមត្រូវ (Asia/Phnom_Penh)។',
      });
      return;
    }
    if (parsePromotionTimestampMs(endIso) <= parsePromotionTimestampMs(startIso)) {
      setPromoFormAlert({
        type: 'error',
        message:
          'កាលបរិច្ឆេទបញ្ចប់ត្រូវតែក្រោយកាលបរិច្ឆេទចាប់ផ្តើម។',
      });
      return;
    }

    setIsSavingPromo(true);
    const res = await savePromotionViaApi(
      {
        id: isEditingMode ? cleanEditingId : null,
        badgeKm: promoBadgeKm.trim(),
        titleKm: promoTitleKm.trim() || previewPromoSummaryKm,
        subtitleKm: promoSubtitleKm.trim(),
        multiplierBadgeKm: promoMultiplierBadgeKm.trim(),
        bonusPoints: extractedPromoBonusPoints,
        modelCodes: promoSelectedModels,
        startDate: startIso,
        endDate: endIso,
        timezone: 'Asia/Phnom_Penh',
      },
      authToken
    );
    setIsSavingPromo(false);

    if (!res.success || !res.data) {
      setPromoFormAlert({
        type: 'error',
        message: res.error ?? 'មិនអាចរក្សាទុកប្រូម៉ូសិនបានទេ។',
      });
      return;
    }

    setLivePromotionsSnapshot(res.data.promotions);
    if (res.data.racModels) {
      setLiveModelsSnapshot((prev) => ({
        racModels: res.data!.racModels!,
        productSerials: prev?.productSerials ?? state.productSerials,
      }));
    }
    await onRefreshData();

    setPromoFormAlert({
      type: 'success',
      message: isEditingMode
        ? `បានកែប្រែប្រូម៉ូសិន និង Sync bonus_points (+${formatPointsValue(extractedPromoBonusPoints)} Pts) ដោយជោគជ័យ!`
        : `បានរក្សាទុកប្រូម៉ូសិនថ្មី និង Sync bonus_points (+${formatPointsValue(extractedPromoBonusPoints)} Pts) ទៅលើ ${promoSelectedModels.length} ម៉ូដែលរួចរាល់!`,
    });
    resetPromoForm(false);
  };

  const handleEndPromotionEarly = async (promo: PromotionRecord) => {
    setPromoHistoryAlert(null);
    const cleanId = promo.id?.trim() ?? '';
    if (!cleanId) {
      setPromoHistoryAlert({
        type: 'error',
        message: 'មិនអាចបញ្ចប់ប្រូម៉ូសិនបានទេ ដោយសារមិនមានលេខសម្គាល់ (Missing promotion ID).',
      });
      return;
    }
    setPromoActionId(cleanId);
    const res = await endPromotionEarlyViaApi(cleanId, authToken);
    setPromoActionId(null);

    if (!res.success || !res.data) {
      setPromoHistoryAlert({
        type: 'error',
        message: res.error ?? 'មិនអាចបញ្ចប់ប្រូម៉ូសិនបានទេ។',
      });
      return;
    }

    setLivePromotionsSnapshot(res.data.promotions);
    if (res.data.racModels) {
      setLiveModelsSnapshot((prev) => ({
        racModels: res.data!.racModels!,
        productSerials: prev?.productSerials ?? state.productSerials,
      }));
    }
    await onRefreshData();
    setPromoHistoryAlert({
      type: 'success',
      message: `បានបញ្ចប់ប្រូម៉ូសិន និង Reset bonus_points ទៅ 0 សម្រាប់ ${promo.modelCodes.join(', ')} រួចរាល់!`,
    });
  };

  const handleDeletePromotion = async (promo: PromotionRecord) => {
    setPromoHistoryAlert(null);
    const cleanId = promo.id?.trim() ?? '';
    if (!cleanId) {
      setConfirmDeletePromoId(null);
      setPromoHistoryAlert({
        type: 'error',
        message: 'មិនអាចលុបប្រូម៉ូសិនបានទេ ដោយសារមិនមានលេខសម្គាល់ (Missing promotion ID).',
      });
      return;
    }
    setPromoActionId(cleanId);
    const res = await deletePromotionViaApi(cleanId, authToken);
    setPromoActionId(null);
    setConfirmDeletePromoId(null);

    if (!res.success || !res.data) {
      setPromoHistoryAlert({
        type: 'error',
        message: res.error ?? 'មិនអាចលុបប្រូម៉ូសិនបានទេ។',
      });
      return;
    }

    if (editingPromoId === cleanId) {
      resetPromoForm();
    }
    if (viewingPromotion?.id === cleanId) {
      setViewingPromotion(null);
    }

    setLivePromotionsSnapshot(res.data.promotions);
    if (res.data.racModels) {
      setLiveModelsSnapshot((prev) => ({
        racModels: res.data!.racModels!,
        productSerials: prev?.productSerials ?? state.productSerials,
      }));
    }
    await onRefreshData();
    setPromoHistoryAlert({
      type: 'success',
      message: `បានលុបប្រូម៉ូសិន និង Reset bonus_points ទៅ 0 សម្រាប់ម៉ូដែលដែលពាក់ព័ន្ធរួចរាល់!`,
    });
  };

  const handleExportModelsExcel = async () => {
    const XLSX = await import('xlsx');
    const rowsToExport = displayedRacModels.map((m) => ({
      code: m.code,
      name: m.name,
      display_name: m.displayName ?? '',
      series: m.series,
      capacity: m.capacity,
      base_points: m.basePoints,
      bonus_points: m.bonusPoints,
      serial_prefix: m.serialPrefix,
      is_double_promo: m.bonusPoints > 0,
    }));
    const worksheet = XLSX.utils.json_to_sheet(rowsToExport);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'rac_models');
    const buffer = XLSX.write(workbook, { bookType: 'xlsx', type: 'array' });
    const blob = new Blob([buffer], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `lg-rac-models-points-${new Date().toISOString().slice(0, 10)}.xlsx`;
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
    URL.revokeObjectURL(url);
  };

  // --- Handlers: Tab 2 ---
  const resetModelForm = () => {
    setEditingModelId(null);
    setModelCode('');
    setModelName('');
    setModelDisplayName('');
    setModelSeries('VM Series');
    setModelCapacity('1.0 HP');
    setModelBasePts('150');
    setModelBonusPts('0');
    setModelPrefix('LG-VM');
  };

  const handleEditModel = (model: RacModel) => {
    setEditingModelId(model.id);
    setModelCode(model.code);
    setModelName(model.name);
    setModelDisplayName(model.displayName ?? '');
    setModelSeries(model.series);
    setModelCapacity(model.capacity);
    setModelBasePts(String(model.basePoints));
    setModelBonusPts(String(model.bonusPoints));
    setModelPrefix(model.serialPrefix);
  };

  const handleSaveModel = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanCode = modelCode.trim().toUpperCase();
    const cleanName = modelName.trim();
    if (!cleanCode || !cleanName) return;

    const basePoints = parsePointsValue(modelBasePts, 0);
    const bonusPoints = parsePointsValue(modelBonusPts, 0);

    setIsSavingModel(true);
    const res = await onUpsertRacModel({
      id: editingModelId,
      code: cleanCode,
      name: cleanName,
      displayName: modelDisplayName.trim() || undefined,
      series: modelSeries.trim() || 'VM Series',
      capacity: modelCapacity.trim() || '1.0 HP',
      basePoints,
      bonusPoints,
      serialPrefix: modelPrefix.trim().toUpperCase() || `LG-${cleanCode.slice(0, 6)}`,
      isDoublePromo: bonusPoints > 0,
    });
    setIsSavingModel(false);
    if (res.success) {
      resetModelForm();
      void fetchAuthoritativeModelsAndSerials();
    }
  };

  const handleDeleteModel = async (modelId: string) => {
    const res = await onDeleteRacModel(modelId);
    if (res.success) {
      if (selectedModelFilter === modelId) {
        setSelectedModelFilter('all');
      }
      await fetchAuthoritativeModelsAndSerials();
    }
  };

  const handleExcelUploadChange = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (excelFileInputRef.current) {
      excelFileInputRef.current.value = '';
    }
    if (!file) return;

    setExcelAlert(null);
    setImportResult(null);
    setShowImportErrors(false);
    setSyncProgress(null);

    try {
      const parsed = await parseRacSerialSpreadsheet(file, displayedRacModels);
      setParsedPreview(parsed);
      setAutoCreateMissingModels(true);
      if (!parsed.hasSerials) {
        setClearBeforeImport(false);
      }
    } catch (err) {
      setParsedPreview(null);
      setExcelAlert({
        type: 'error',
        message:
          err instanceof Error
            ? err.message
            : 'មិនអាចអានឯកសារ Excel / CSV បានទេ។',
      });
    }
  };

  const handleConfirmExcelImport = async () => {
    if (!parsedPreview) return;

    setExcelAlert(null);
    setImportResult(null);
    setIsImportingExcel(true);

    const res = await syncParsedSerialImport(
      parsedPreview,
      {
        clearExisting: clearBeforeImport,
        autoCreateMissingModels,
        authToken,
      },
      (progress) => setSyncProgress(progress)
    );

    if (!res.success) {
      setIsImportingExcel(false);
      setImportResult(res);
      setExcelAlert({
        type: 'error',
        message: res.error ?? 'មិនអាច Import ឯកសារចូល Supabase បានទេ។',
      });
      return;
    }

    setSyncProgress({
      stage: 'refreshing',
      message: 'កំពុងធ្វើបច្ចុប្បន្នភាពទិន្នន័យ rac_models & product_serials...',
      percent: 96,
      processedRows: parsedPreview.totalRows,
      totalRows: parsedPreview.totalRows,
    });

    await fetchAuthoritativeModelsAndSerials();

    setIsImportingExcel(false);
    setSyncProgress(null);
    setParsedPreview(null);
    setImportResult(res);
    setExcelAlert({
      type: 'success',
      message: `Sync ជោគជ័យ! ម៉ូដែល rac_models៖ បន្ថែមថ្មី ${res.createdModels} / កែប្រែ ${res.updatedModels} • លេខស៊េរី product_serials៖ បន្ថែម ${res.insertedSerials} / កែប្រែ ${res.updatedSerials}${res.skippedCount > 0 ? ` (រំលង ${res.skippedCount})` : ''}។`,
    });
  };

  const handleClearProductSerials = async () => {
    setIsClearingSerials(true);
    setExcelAlert(null);
    const res = await clearProductSerialsInSupabase(authToken);
    if (!res.success) {
      setIsClearingSerials(false);
      setExcelAlert({
        type: 'error',
        message: res.error ?? 'មិនអាចលុបទិន្នន័យ product_serials បានទេ។',
      });
      return;
    }
    setShowConfirmClearSerials(false);
    setSelectedModelFilter('all');
    await fetchAuthoritativeModelsAndSerials();
    setIsClearingSerials(false);
    setExcelAlert({
      type: 'success',
      message: 'បានលុបទិន្នន័យ product_serials ទាំងអស់ចេញពី Supabase រួចរាល់។',
    });
  };

  // --- Handlers: Tab 3 ---
  const resetRewardForm = () => {
    setEditingRewardId(null);
    setRewTitleKm('');
    setRewDescKm('');
    setRewPoints('300');
    setRewOptionPrice('');
    setRewStock('25');
    setRewCategory('gear');
    setRewImageUrl('');
    setRewImageFile(null);
    setRewImagePreview('');
    setRewImageError(null);
    if (rewardFileInputRef.current) {
      rewardFileInputRef.current.value = '';
    }
  };

  const handleEditReward = (reward: RewardItem) => {
    const existingSrc = resolveRewardImageString(reward.image);
    setEditingRewardId(reward.id);
    setRewTitleKm(reward.titleKm);
    setRewDescKm(reward.descriptionKm);
    setRewPoints(String(reward.pointsCost));
    setRewOptionPrice(
      reward.optionPrice !== null &&
        reward.optionPrice !== undefined &&
        Number(reward.optionPrice) > 0
        ? String(reward.optionPrice)
        : ''
    );
    setRewStock(String(reward.stock));
    setRewCategory(reward.category);
    setRewImageUrl(existingSrc.startsWith('http') ? existingSrc : '');
    setRewImagePreview(existingSrc);
    setRewImageFile(null);
    setRewImageError(null);
    if (rewardFileInputRef.current) {
      rewardFileInputRef.current.value = '';
    }
  };

  const handleRewardFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    setRewImageError(null);
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      setRewImageError('សូមជ្រើសរើសឯកសាររូបភាពប៉ុណ្ណោះ (JPG, PNG, WebP)។');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setRewImageError('ទំហំរូបភាពធំពេក — សូមជ្រើសរើសរូបភាពតូចជាង 5MB។');
      return;
    }

    setRewImageFile(file);
    setRewImageUrl('');
    const objectUrl = URL.createObjectURL(file);
    setRewImagePreview(objectUrl);
  };

  const handleSaveReward = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rewTitleKm.trim()) return;
    setRewImageError(null);

    const existing = editingRewardId
      ? state.rewards.find((r) => r.id === editingRewardId)
      : undefined;

    setIsSavingReward(true);

    const existingHttpUrl = resolveRewardImageString(existing?.image);
    let finalImageUrl =
      rewImageUrl.trim() ||
      (existingHttpUrl.startsWith('http') ? existingHttpUrl : '');

    if (rewImageFile) {
      try {
        finalImageUrl = await uploadRewardImageToSupabase(rewImageFile);
      } catch (err: unknown) {
        setIsSavingReward(false);
        const msg =
          err instanceof Error
            ? err.message
            : 'មិនអាច Upload រូបភាពទៅ Supabase Storage បានទេ។';
        setRewImageError(
          `Upload បរាជ័យ៖ ${msg} (សូមប្រាកដថាអ្នកបានបង្កើត Public Bucket ឈ្មោះ "rewards" ក្នុង Supabase Storage)`
        );
        return;
      }
    }

    const parsedOptionPrice = parsePositiveOptionPrice(rewOptionPrice);

    const res = await onUpsertReward({
      id: editingRewardId,
      titleKm: rewTitleKm.trim(),
      titleEn: existing?.titleEn ?? rewTitleKm.trim(),
      descriptionKm: rewDescKm.trim() || 'រង្វាន់ផ្លូវការ LG Master Installation Club',
      pointsCost: Math.max(10, Math.min(100000, Number(rewPoints) || 100)),
      optionPrice: parsedOptionPrice,
      stock: Math.max(0, Math.min(10000, Number(rewStock) || 0)),
      category: rewCategory,
      imageKey: existing?.imageKey,
      image: finalImageUrl || undefined,
      requiresDetail: existing?.requiresDetail,
      detailLabelKm: existing?.detailLabelKm,
      detailPlaceholder: existing?.detailPlaceholder,
    });
    setIsSavingReward(false);
    if (res.success) {
      resetRewardForm();
    }
  };

  // --- Handlers: Tab 4 ---
  const resetChecklistForm = () => {
    setEditingCheckId(null);
    setCheckTextKm('');
    setCheckSpecNote('');
  };

  const handleEditChecklist = (item: ChecklistItem) => {
    setEditingCheckId(item.id);
    setCheckTextKm(item.textKm);
    setCheckSpecNote(item.specNote);
  };

  const handleSaveChecklist = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!checkTextKm.trim()) return;
    setIsSavingChecklist(true);
    const res = await onUpsertChecklistItem({
      id: editingCheckId,
      textKm: checkTextKm.trim(),
      specNote: checkSpecNote.trim() || 'LG R32 Installation Standard',
    });
    setIsSavingChecklist(false);
    if (res.success) {
      resetChecklistForm();
    }
  };

  const resetVideoForm = () => {
    setEditingVideoId(null);
    setVidEpisode(String(state.trainingVideos.length + 1));
    setVidTitleKm('');
    setVidDuration('15 Min');
    setVidCategory('Technical Video');
    setVidSummaryKm('');
    setVidUrl('');
    setVidUrlError(null);
  };

  const handleEditVideo = (video: TrainingVideo) => {
    setEditingVideoId(video.id);
    setVidEpisode(String(video.episodeNumber));
    setVidTitleKm(video.titleKm);
    setVidDuration(video.durationLabel);
    setVidCategory(video.categoryLabel);
    setVidSummaryKm(video.summaryKm);
    setVidUrl(video.videoUrl);
    setVidUrlError(null);
    setVideoAlert(null);
  };

  const handleSaveVideo = async (e: React.FormEvent) => {
    e.preventDefault();
    setVidUrlError(null);
    setVideoAlert(null);
    if (!vidTitleKm.trim()) return;

    const validated = parseSafeVideoUrl(vidUrl);
    if (validated.kind === 'invalid') {
      setVidUrlError(validated.reason);
      return;
    }

    const isUpdate = Boolean(editingVideoId);
    setIsSavingVideo(true);
    const res = await onUpsertTrainingVideo({
      id: editingVideoId,
      episode: Math.max(1, Number(vidEpisode) || 1),
      title: vidTitleKm.trim(),
      duration: vidDuration.trim() || '15 Min',
      youtubeUrl: vidUrl.trim(),
      summary: vidSummaryKm.trim(),
    });
    setIsSavingVideo(false);

    if (!res.success) {
      setVideoAlert({
        type: 'error',
        message:
          res.error ??
          'មិនអាចរក្សាទុកវីដេអូទៅ Supabase បានទេ (Failed to save video to Supabase).',
      });
      return;
    }

    setVideoAlert({
      type: 'success',
      message: isUpdate
        ? 'បានកែប្រែវីដេអូក្នុង Supabase ដោយជោគជ័យ!'
        : 'បានបន្ថែមវីដេអូថ្មីទៅ Supabase ដោយជោគជ័យ!',
    });
    resetVideoForm();
  };

  const handleDeleteVideo = async (videoId: string) => {
    setVideoAlert(null);
    setDeletingVideoId(videoId);
    const res = await onDeleteTrainingVideo(videoId);
    setDeletingVideoId(null);

    if (!res.success) {
      setVideoAlert({
        type: 'error',
        message:
          res.error ??
          'មិនអាចលុបវីដេអូចេញពី Supabase បានទេ (Failed to delete video from Supabase).',
      });
      return;
    }

    if (editingVideoId === videoId) {
      resetVideoForm();
    }
    setVideoAlert({
      type: 'success',
      message: 'បានលុបវីដេអូចេញពី Supabase ដោយជោគជ័យ!',
    });
  };

  // --- Handlers: Tab 5 ---
  const handleCreateTechnicianSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setTechAlert(null);

    const cleanName = newTechName.trim();
    const cleanPhone = newTechPhone.trim();
    if (!cleanName || cleanPhone.length < 8) {
      setTechAlert({
        type: 'error',
        message: 'សូមបញ្ចូលឈ្មោះពេញ និង លេខទូរស័ព្ទឱ្យបានត្រឹមត្រូវ (យ៉ាងតិច ៨ ខ្ទង់)។',
      });
      return;
    }

    if (!onCreateTechnician) {
      setTechAlert({
        type: 'error',
        message: 'មុខងារ onCreateTechnician មិនទាន់បានភ្ជាប់នៅក្នុង ClubApp.tsx ទេ។',
      });
      return;
    }

    if (newTechPassword && newTechPassword.length < 8) {
      setTechAlert({
        type: 'error',
        message: 'លេខសម្ងាត់ថ្មីត្រូវមានយ៉ាងតិច ៨ តួអក្សរ។',
      });
      return;
    }

    setIsCreatingTech(true);
    const res = await onCreateTechnician({
      displayName: cleanName,
      phone: cleanPhone,
      department: newTechDepartment.trim() || undefined,
      username: newTechUsername.trim().replace(/^@+/, '') || undefined,
      email: newTechEmail.trim() || undefined,
      tierName: newTechTier,
      initialPoints: parsePointsValue(newTechPoints, 0),
      newPassword: newTechPassword || undefined,
    });
    setIsCreatingTech(false);

    if (!res.success) {
      setTechAlert({
        type: 'error',
        message: res.error ?? 'មិនអាចបន្ថែមគណនីជាងថ្មីបានទេ។',
      });
      return;
    }

    if (res.data) {
      const createdTech = res.data;
      setLiveTechniciansSnapshot((prev) =>
        prev ? [createdTech, ...prev.filter((t) => t.id !== createdTech.id)] : [createdTech]
      );
    } else {
      void fetchAuthoritativeTechnicians();
    }

    setTechAlert({
      type: 'success',
      message: `បានបន្ថែមគណនីជាង "${cleanName}" ទៅក្នុង Supabase ដោយជោគជ័យ!`,
    });
    setNewTechName('');
    setNewTechPhone('');
    setNewTechDepartment('');
    setNewTechUsername('');
    setNewTechEmail('');
    setNewTechTier('Silver');
    setNewTechPoints('0');
    setNewTechPassword('');
    setShowAddTechForm(false);
  };

  const handleTechnicianApproval = async (
    technician: TechnicianProfile,
    nextStatus: 'approved' | 'rejected'
  ) => {
    setTechAlert(null);
    setUpdatingApprovalId(technician.id);

    const res = onUpdateTechnicianApproval
      ? await onUpdateTechnicianApproval(technician.id, nextStatus)
      : await onUpdateTechnician(technician.id, { status: nextStatus });

    setUpdatingApprovalId(null);

    if (!res.success) {
      setTechAlert({
        type: 'error',
        message: res.error ?? 'មិនអាចធ្វើបច្ចុប្បន្នភាពស្ថានភាពជាងបានទេ។',
      });
      return;
    }

    void fetchAuthoritativeTechnicians();
    setTechAlert({
      type: 'success',
      message:
        nextStatus === 'approved'
          ? `បានអនុម័តគណនីជាង "${technician.displayName}" រួចរាល់!`
          : `បានបដិសេធសំណើរបស់ "${technician.displayName}" រួចរាល់។`,
    });
  };

  return (
    <div className="min-h-screen bg-[#f5f5f7] text-slate-900">
      {/* Top Admin Bar */}
      <header className="sticky top-0 z-30 bg-white border-b border-zinc-200 shadow-2xs">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[#9E0B32] flex items-center justify-center shrink-0 shadow-xs">
              <ShieldCheck className="w-5 h-5 text-white" />
            </div>
            <div className="min-w-0">
              <h1 className="text-sm sm:text-base font-bold text-slate-900 truncate">
                LG Master Club · Admin CMS
              </h1>
              <p className="text-[11px] text-slate-500 truncate">
                Signed in as {session.displayName}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void onRefreshData()}
              disabled={isSyncing}
              title="ធ្វើបច្ចុប្បន្នភាពទិន្នន័យពី Supabase (Refresh Live Data)"
              className="min-h-[40px] px-3 py-2 rounded-xl bg-white hover:bg-[#FDF2F4] border border-[#F3C6D0] text-xs font-semibold text-[#9E0B32] inline-flex items-center gap-1.5 whitespace-nowrap transition-colors disabled:opacity-60 shadow-2xs"
            >
              <RefreshCw
                className={`w-4 h-4 text-[#9E0B32] shrink-0 ${
                  isSyncing ? 'animate-spin' : ''
                }`}
              />
              <span className="hidden md:inline">
                {isSyncing ? 'កំពុងផ្ទុក...' : 'ធ្វើបច្ចុប្បន្នភាព'}
              </span>
            </button>

            <button
              type="button"
              onClick={onSwitchToTechnicianView}
              className="min-h-[40px] px-3 py-2 rounded-xl bg-[#FDF2F4] hover:bg-[#FCE7EC] border border-[#F3C6D0] text-xs font-bold text-zinc-900 inline-flex items-center gap-1.5 whitespace-nowrap transition-colors shadow-2xs"
            >
              <Smartphone className="w-4 h-4 text-[#9E0B32] shrink-0" />
              <span className="hidden sm:inline">មើលកម្មវិធីជាង (Technician View)</span>
              <span className="sm:hidden">App View</span>
            </button>

            <button
              type="button"
              onClick={onLogout}
              className="min-h-[40px] px-3 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 border border-rose-200 text-xs font-semibold text-rose-700 inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
            >
              <LogOut className="w-4 h-4 text-rose-600 shrink-0" />
              <span>ចាកចេញ</span>
            </button>
          </div>
        </div>
      </header>

      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6 space-y-6">
        {!isSupabaseConfigured && (
          <div
            role="alert"
            className="rounded-2xl bg-amber-50 border border-amber-300 p-4 flex items-start gap-3 shadow-xs"
          >
            <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
            <div className="space-y-1 text-xs">
              <p className="font-bold text-amber-900">
                មិនទាន់បានកំណត់ Supabase Environment Keys ទេ (Supabase Keys Missing)
              </p>
              <p className="text-amber-800 leading-relaxed">
                សូមបន្ថែម{' '}
                <code className="px-1.5 py-0.5 rounded bg-amber-100 border border-amber-200 font-mono text-amber-900">
                  NEXT_PUBLIC_SUPABASE_URL
                </code>{' '}
                និង{' '}
                <code className="px-1.5 py-0.5 rounded bg-amber-100 border border-amber-200 font-mono text-amber-900">
                  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
                </code>{' '}
                នៅក្នុង Environment Variables / Secrets ដើម្បីភ្ជាប់ទិន្នន័យផ្ទាល់ និង Realtime Sync ជាមួយ Telegram Mini App។
              </p>
            </div>
          </div>
        )}

        {isSupabaseConfigured && syncErrors.length > 0 && (
          <div
            role="alert"
            className="rounded-2xl bg-rose-50 border border-rose-200 p-4 flex items-start gap-3 shadow-xs"
          >
            <AlertCircle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
            <div className="space-y-1 text-xs min-w-0">
              <p className="font-bold text-rose-900">
                មានបញ្ហាក្នុងការទាញទិន្នន័យពី Supabase (Supabase Sync Error)
              </p>
              <ul className="list-disc pl-4 space-y-0.5 text-rose-800 font-mono text-[11px] break-all">
                {syncErrors.map((err, idx) => (
                  <li key={idx}>{err}</li>
                ))}
              </ul>
            </div>
          </div>
        )}

        {/* Summary KPI Strip */}
        <section
          aria-label="Platform summary KPIs"
          className="grid grid-cols-2 lg:grid-cols-4 gap-3"
        >
          <div className="rounded-2xl bg-white border border-zinc-200 shadow-sm p-4">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-medium text-slate-500">
                ជាងបច្ចេកទេសសរុប (Technicians)
              </p>
              {pendingTechnicians.length > 0 && (
                <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[10px] font-bold">
                  +{pendingTechnicians.length} រង់ចាំ
                </span>
              )}
            </div>
            <p className="mt-2 text-2xl font-bold text-slate-900 font-mono tabular-nums">
              {state.technicians.length}
            </p>
          </div>
          <div className="rounded-2xl bg-white border border-zinc-200 shadow-sm p-4">
            <p className="text-xs font-medium text-slate-500">ដំឡើងផ្ទៀងផ្ទាត់រួច (Verified)</p>
            <p className="mt-2 text-2xl font-bold text-emerald-700 font-mono tabular-nums">
              {verifiedInstallsCount}
            </p>
          </div>
          <div className="rounded-2xl bg-white border border-zinc-200 shadow-sm p-4">
            <p className="text-xs font-medium text-slate-500">សំណើរង្វាន់រង់ចាំ (Pending)</p>
            <p className="mt-2 text-2xl font-bold text-[#9E0B32] font-mono tabular-nums">
              {pendingRedemptionsCount}
            </p>
          </div>
          <div className="rounded-2xl bg-white border border-zinc-200 shadow-sm p-4">
            <p className="text-xs font-medium text-slate-500">វីដេអូបង្រៀន (Videos)</p>
            <p className="mt-2 text-2xl font-bold text-slate-900 font-mono tabular-nums">
              {state.trainingVideos.length}
            </p>
          </div>
        </section>

        {/* Mobile / Tablet Horizontal Tab Bar */}
        <nav
          aria-label="Admin sections"
          className="lg:hidden flex gap-2 overflow-x-auto pb-1"
        >
          {ADMIN_TABS.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            const badgeCount =
              tab.id === 'technicians' || tab.id === 'user_approvals'
                ? pendingTechnicians.length
                : tab.id === 'rewards'
                  ? pendingRedemptionsCount
                  : 0;

            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => handleSelectAdminTab(tab.id)}
                className={`min-h-[42px] px-3.5 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-2 whitespace-nowrap shrink-0 border transition-colors ${
                  active
                    ? 'bg-[#9E0B32] border-[#9E0B32] text-white shadow-sm'
                    : 'bg-white border-zinc-200 text-slate-600 hover:text-[#9E0B32] hover:bg-[#FDF2F4]'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{tab.labelKm}</span>
                {badgeCount > 0 && (
                  <span
                    className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold ${
                      active
                        ? 'bg-white text-[#9E0B32]'
                        : 'bg-amber-100 text-amber-800'
                    }`}
                  >
                    {badgeCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Main Workspace */}
        <div className="grid grid-cols-1 lg:grid-cols-[248px_minmax(0,1fr)] gap-6 items-start">
          {/* Desktop Sidebar */}
          <aside className="hidden lg:block sticky top-24 rounded-2xl bg-white border border-zinc-200 shadow-sm p-2.5 space-y-1">
            {ADMIN_TABS.map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.id;
              const badgeCount =
                tab.id === 'technicians' || tab.id === 'user_approvals'
                  ? pendingTechnicians.length
                  : tab.id === 'rewards'
                    ? pendingRedemptionsCount
                    : 0;

              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => handleSelectAdminTab(tab.id)}
                  className={`w-full text-left min-h-[46px] px-3 py-2.5 rounded-xl flex items-center justify-between gap-2 transition-colors ${
                    active
                      ? 'bg-[#FDF2F4] border border-[#F3C6D0] text-zinc-900'
                      : 'border border-transparent text-slate-700 hover:bg-[#f5f5f7] hover:text-slate-900'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <Icon
                      className={`w-4 h-4 shrink-0 ${
                        active ? 'text-[#9E0B32]' : 'text-slate-400'
                      }`}
                    />
                    <div className="min-w-0">
                      <p className="text-xs font-bold leading-tight truncate">
                        {tab.labelKm}
                      </p>
                      <p
                        className={`text-[10.5px] truncate mt-0.5 ${
                          active ? 'text-[#9E0B32]' : 'text-slate-500'
                        }`}
                      >
                        {tab.labelEn}
                      </p>
                    </div>
                  </div>
                  {badgeCount > 0 && (
                    <span className="px-1.5 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[10px] font-bold shrink-0">
                      {badgeCount}
                    </span>
                  )}
                </button>
              );
            })}
          </aside>

          {/* Content Area */}
          <main className="space-y-6 min-w-0">
            {/* TAB 1: PROMOTION SETUP & HISTORY */}
            {activeTab === 'promo' && (
              <div className="space-y-6">
                <section className="rounded-2xl bg-white border border-zinc-200 shadow-sm p-5 sm:p-6 space-y-5">
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-200 pb-4">
                    <div className="flex items-center gap-2.5">
                      <Sparkles className="w-5 h-5 text-[#9E0B32] shrink-0" />
                      <div>
                        <h2 className="text-base font-bold text-slate-900">
                          {editingPromoId
                            ? 'កែប្រែប្រូម៉ូសិនពិន្ទុបន្ថែម (Edit Promotion)'
                            : 'បង្កើតប្រូម៉ូសិនពិន្ទុបន្ថែម (Promotion Setup CMS)'}
                        </h2>
                        <p className="text-xs text-slate-500">
                          កំណត់ម៉ូដែល និង ពិន្ទុបន្ថែម (Sync ផ្ទាល់ទៅ{' '}
                          <code className="font-mono">rac_models.bonus_points</code>) ជាមួយម៉ោង{' '}
                          <code className="font-mono">Asia/Phnom_Penh</code>
                        </p>
                      </div>
                    </div>

                    {editingPromoId && (
                      <button
                        type="button"
                        onClick={() => resetPromoForm()}
                        className="min-h-[36px] px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 transition-colors"
                      >
                        <X className="w-3.5 h-3.5" />
                        <span>បោះបង់ការកែប្រែ</span>
                      </button>
                    )}
                  </div>

                  {promoFormAlert && (
                    <div
                      role="alert"
                      className={`rounded-xl px-3.5 py-2.5 text-xs font-medium border flex items-start gap-2 ${
                        promoFormAlert.type === 'success'
                          ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                          : 'bg-rose-50 border-rose-200 text-rose-800'
                      }`}
                    >
                      {promoFormAlert.type === 'success' ? (
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                      ) : (
                        <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                      )}
                      <span className="flex-1">{promoFormAlert.message}</span>
                      <button
                        type="button"
                        onClick={() => setPromoFormAlert(null)}
                        aria-label="Close alert"
                        className="opacity-70 hover:opacity-100 shrink-0"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}

                  <form onSubmit={handleSavePromo} className="space-y-4">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div className="space-y-1.5">
                        <label className="block text-xs font-semibold text-slate-700">
                          ស្លាកកាលបរិច្ឆេទ / ព្រឹត្តិការណ៍ (Badge)
                        </label>
                        <input
                          type="text"
                          value={promoBadgeKm}
                          onChange={(e) => setPromoBadgeKm(e.target.value)}
                          placeholder="ឧ. ប្រូម៉ូសិនពិសេស / Double Points"
                          className="w-full min-h-[42px] rounded-xl bg-slate-50 border border-slate-300 focus:bg-white focus:border-[#9E0B32] focus:outline-none px-3 py-2 text-xs text-slate-900"
                        />
                      </div>

                      <div className="space-y-1.5">
                        <label className="block text-xs font-semibold text-slate-700">
                          ស្លាកពិន្ទុបន្ថែម (Multiplier Badge · Synced to bonus_points) *
                        </label>
                        <input
                          type="text"
                          value={promoMultiplierBadgeKm}
                          onChange={(e) => setPromoMultiplierBadgeKm(e.target.value)}
                          placeholder="ឧ. 15ពិន្ទុបន្ថែម ឬ 15"
                          required
                          className="w-full min-h-[42px] rounded-xl bg-slate-50 border border-slate-300 focus:bg-white focus:border-[#9E0B32] focus:outline-none px-3 py-2 text-xs font-mono text-slate-900"
                        />
                        <p className="text-[11px] font-medium">
                          {extractedPromoBonusPoints > 0 ? (
                            <span className="text-emerald-700">
                              ✓ តម្លៃ{' '}
                              <code className="font-mono font-bold">
                                bonus_points = +{formatPointsValue(extractedPromoBonusPoints)} Pts
                              </code>{' '}
                              នឹងត្រូវអនុវត្តលើម៉ូដែលដែលបានជ្រើសរើស
                            </span>
                          ) : (
                            <span className="text-rose-600">
                              សូមបញ្ចូលលេខពិន្ទុបន្ថែម (ឧ. 15 ឬ 15ពិន្ទុបន្ថែម)
                            </span>
                          )}
                        </p>
                      </div>
                    </div>

                    {/* Multi-Select + Manual Input Model Selector */}
                    <PromoModelSelector
                      racModels={displayedRacModels}
                      selectedCodes={promoSelectedModels}
                      onChange={setPromoSelectedModels}
                      disabled={isSavingPromo}
                    />

                    {/* Asia/Phnom_Penh Start & End Date/Time Pickers */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div className="space-y-1.5">
                        <label className="block text-xs font-semibold text-slate-700">
                          ចាប់ផ្តើមប្រូម៉ូសិន (Start Date/Time · Asia/Phnom_Penh) *
                        </label>
                        <input
                          type="datetime-local"
                          value={promoStartLocal}
                          onChange={(e) => setPromoStartLocal(e.target.value)}
                          required
                          className="w-full min-h-[42px] rounded-xl bg-slate-50 border border-slate-300 focus:bg-white focus:border-[#9E0B32] focus:outline-none px-3 py-2 text-xs font-mono text-slate-900"
                        />
                      </div>

                      <div className="space-y-1.5">
                        <label className="block text-xs font-semibold text-slate-700">
                          បញ្ចប់ប្រូម៉ូសិន (End Date/Time · Asia/Phnom_Penh) *
                        </label>
                        <input
                          type="datetime-local"
                          value={promoEndLocal}
                          onChange={(e) => setPromoEndLocal(e.target.value)}
                          required
                          className="w-full min-h-[42px] rounded-xl bg-slate-50 border border-slate-300 focus:bg-white focus:border-[#9E0B32] focus:outline-none px-3 py-2 text-xs font-mono text-slate-900"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div className="space-y-1.5">
                        <label className="block text-xs font-semibold text-slate-700">
                          ចំណងជើងធំ (Title · Optional)
                        </label>
                        <input
                          type="text"
                          value={promoTitleKm}
                          onChange={(e) => setPromoTitleKm(e.target.value)}
                          placeholder={previewPromoSummaryKm}
                          className="w-full min-h-[42px] rounded-xl bg-slate-50 border border-slate-300 focus:bg-white focus:border-[#9E0B32] focus:outline-none px-3 py-2 text-xs font-bold text-slate-900"
                        />
                      </div>

                      <div className="space-y-1.5">
                        <label className="block text-xs font-semibold text-slate-700">
                          សេចក្តីពិពណ៌នា (Subtitle · Optional)
                        </label>
                        <input
                          type="text"
                          value={promoSubtitleKm}
                          onChange={(e) => setPromoSubtitleKm(e.target.value)}
                          placeholder="កំណត់សម្គាល់ផ្ទៃក្នុង ឬ លក្ខខណ្ឌប្រូម៉ូសិន..."
                          className="w-full min-h-[42px] rounded-xl bg-slate-50 border border-slate-300 focus:bg-white focus:border-[#9E0B32] focus:outline-none px-3 py-2 text-xs text-slate-900"
                        />
                      </div>
                    </div>

                    {/* Live Khmer Summary Preview */}
                    <div className="rounded-xl bg-[#FDF2F4] border border-[#F3C6D0] p-3.5 space-y-1">
                      <p className="text-[11px] font-bold text-[#9E0B32]">
                        សេចក្តីសង្ខេបប្រូម៉ូសិន (Promotion Summary Preview)
                      </p>
                      <p className="text-xs font-bold text-slate-900">
                        {previewPromoSummaryKm}
                      </p>
                      {previewPromoStartIso && previewPromoEndIso && (
                        <p className="text-[11px] text-slate-600 font-mono flex items-center gap-1.5 pt-0.5">
                          <Calendar className="w-3.5 h-3.5 text-[#9E0B32] shrink-0" />
                          <span>
                            {formatPhnomPenhDateRange(
                              previewPromoStartIso,
                              previewPromoEndIso
                            )}
                          </span>
                        </p>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center justify-end gap-2">
                      {editingPromoId && (
                        <button
                          type="button"
                          onClick={() => resetPromoForm()}
                          disabled={isSavingPromo}
                          className="min-h-[42px] px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold transition-colors"
                        >
                          បោះបង់
                        </button>
                      )}
                      <button
                        type="submit"
                        disabled={isSavingPromo}
                        className="min-h-[42px] px-4 py-2 rounded-xl bg-[#9E0B32] hover:bg-[#7F0827] text-white text-xs font-bold inline-flex items-center gap-2 transition-colors disabled:opacity-60"
                      >
                        {isSavingPromo ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                          <Save className="w-4 h-4" />
                        )}
                        <span>
                          {editingPromoId
                            ? 'រក្សាទុកការកែប្រែប្រូម៉ូសិន'
                            : 'រក្សាទុកប្រូម៉ូសិន'}
                        </span>
                      </button>
                    </div>
                  </form>
                </section>

                {/* Promotion History Card */}
                <section className="rounded-2xl bg-white border border-zinc-200 shadow-sm p-5 sm:p-6 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-200 pb-3">
                    <div>
                      <h3 className="text-sm sm:text-base font-bold text-slate-900">
                        ប្រវត្តិប្រូម៉ូសិន (Promotion History · {displayedPromotions.length})
                      </h3>
                      <p className="text-xs text-slate-500">
                        ប្រូម៉ូសិនដែលផុតកំណត់នឹងត្រូវ Reset <code className="font-mono">bonus_points</code> ទៅ <code className="font-mono">0</code> ដោយស្វ័យប្រវត្តិ
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() => void handleSyncPromotionStatus()}
                      disabled={isLoadingPromotions}
                      className="min-h-[36px] px-3 py-1.5 rounded-lg border border-zinc-200 hover:bg-[#FDF2F4] text-[#9E0B32] text-xs font-semibold inline-flex items-center gap-1.5 transition-colors disabled:opacity-60"
                    >
                      <RefreshCw
                        className={`w-3.5 h-3.5 ${
                          isLoadingPromotions ? 'animate-spin' : ''
                        }`}
                      />
                      <span>Sync Status</span>
                    </button>
                  </div>

                  {promoHistoryAlert && (
                    <div
                      role="alert"
                      className={`rounded-xl px-3.5 py-2.5 text-xs font-medium border flex items-start gap-2 ${
                        promoHistoryAlert.type === 'success'
                          ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                          : 'bg-rose-50 border-rose-200 text-rose-800'
                      }`}
                    >
                      {promoHistoryAlert.type === 'success' ? (
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                      ) : (
                        <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                      )}
                      <span className="flex-1">{promoHistoryAlert.message}</span>
                      <button
                        type="button"
                        onClick={() => setPromoHistoryAlert(null)}
                        aria-label="Close history alert"
                        className="opacity-70 hover:opacity-100 shrink-0"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}

                  {displayedPromotions.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-slate-200 py-8 px-4 text-center space-y-1.5">
                      <p className="text-xs font-semibold text-slate-700">
                        មិនទាន់មានប្រវត្តិប្រូម៉ូសិននៅឡើយទេ
                      </p>
                      <p className="text-[11px] text-slate-500">
                        សូមបង្កើតប្រូម៉ូសិនថ្មីខាងលើ ដើម្បីផ្តល់ពិន្ទុបន្ថែមលើម៉ូដែលដែលបានជ្រើសរើស។
                      </p>
                    </div>
                  ) : (
                    <div className="divide-y divide-zinc-200">
                      {displayedPromotions.map((promo) => {
                        const effectiveStatus: PromotionStatus =
                          computeEffectivePromotionStatus(promo);
                        const summaryText =
                          promo.summaryKm ||
                          buildPromotionSummaryKm(
                            promo.modelCodes,
                            promo.bonusPoints,
                            promo.multiplierBadgeKm
                          );
                        const isBusy = promoActionId === promo.id;

                        return (
                          <div
                            key={promo.id}
                            className="py-4 first:pt-1 last:pb-1 flex flex-col lg:flex-row lg:items-center justify-between gap-3"
                          >
                            <div className="space-y-1.5 min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-2">
                                {effectiveStatus === 'active' ? (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 border border-emerald-200 text-[11px] font-bold text-emerald-700">
                                    <CheckCircle2 className="w-3 h-3" />
                                    <span>សកម្ម (Active)</span>
                                  </span>
                                ) : effectiveStatus === 'scheduled' ? (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-50 border border-amber-200 text-[11px] font-bold text-amber-800">
                                    <Clock className="w-3 h-3" />
                                    <span>កំណត់ពេល (Scheduled)</span>
                                  </span>
                                ) : effectiveStatus === 'ended' ? (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-rose-50 border border-rose-200 text-[11px] font-bold text-rose-700">
                                    <PowerOff className="w-3 h-3" />
                                    <span>បានបញ្ចប់មុន (Ended)</span>
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-zinc-100 border border-zinc-200 text-[11px] font-bold text-zinc-600">
                                    <XCircle className="w-3 h-3" />
                                    <span>ផុតកំណត់ (Expired)</span>
                                  </span>
                                )}

                                <span className="px-2 py-0.5 rounded-md bg-[#FDF2F4] border border-[#F3C6D0] text-[11px] font-bold text-[#9E0B32] font-mono">
                                  +{formatPointsValue(promo.bonusPoints)} Pts
                                </span>

                                {promo.badgeKm && (
                                  <span className="text-[11px] font-semibold text-slate-600">
                                    · {promo.badgeKm}
                                  </span>
                                )}
                              </div>

                              <p className="text-xs sm:text-sm font-bold text-slate-900">
                                {summaryText}
                              </p>

                              <div className="flex flex-wrap items-center gap-1.5">
                                {promo.modelCodes.slice(0, 6).map((code) => (
                                  <span
                                    key={code}
                                    className="px-2 py-0.5 rounded bg-slate-100 border border-slate-200 text-[10.5px] font-mono font-semibold text-slate-800"
                                  >
                                    {code}
                                  </span>
                                ))}
                                {promo.modelCodes.length > 6 && (
                                  <span className="text-[10.5px] font-semibold text-slate-500">
                                    +{promo.modelCodes.length - 6} more
                                  </span>
                                )}
                              </div>

                              <p className="text-[11px] text-slate-500 font-mono flex items-center gap-1.5">
                                <Calendar className="w-3.5 h-3.5 text-[#9E0B32] shrink-0" />
                                <span>
                                  {formatPhnomPenhDateRange(
                                    promo.startDate,
                                    promo.endDate
                                  )}
                                </span>
                              </p>
                            </div>

                            <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                onClick={() => setViewingPromotion(promo)}
                                className="min-h-[36px] px-2.5 py-1.5 rounded-lg border border-zinc-200 hover:bg-slate-50 text-slate-700 text-xs font-semibold inline-flex items-center gap-1 transition-colors"
                              >
                                <Eye className="w-3.5 h-3.5" />
                                <span>មើល</span>
                              </button>

                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => handleEditPromotion(promo)}
                                className="min-h-[36px] px-2.5 py-1.5 rounded-lg border border-zinc-200 hover:bg-[#FDF2F4] text-[#9E0B32] text-xs font-semibold inline-flex items-center gap-1 transition-colors disabled:opacity-50"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                                <span>កែប្រែ</span>
                              </button>

                              {(effectiveStatus === 'active' ||
                                effectiveStatus === 'scheduled') && (
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => void handleEndPromotionEarly(promo)}
                                  className="min-h-[36px] px-2.5 py-1.5 rounded-lg border border-amber-200 bg-amber-50 hover:bg-amber-100 text-amber-800 text-xs font-semibold inline-flex items-center gap-1 transition-colors disabled:opacity-50"
                                >
                                  {isBusy ? (
                                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                  ) : (
                                    <PowerOff className="w-3.5 h-3.5" />
                                  )}
                                  <span>បញ្ចប់ភ្លាម</span>
                                </button>
                              )}

                              {confirmDeletePromoId === promo.id ? (
                                <div className="flex items-center gap-1">
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() => void handleDeletePromotion(promo)}
                                    className="min-h-[36px] px-2.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold inline-flex items-center gap-1 disabled:opacity-50"
                                  >
                                    {isBusy ? (
                                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                    ) : (
                                      <Trash2 className="w-3.5 h-3.5" />
                                    )}
                                    <span>បញ្ជាក់លុប</span>
                                  </button>
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() => setConfirmDeletePromoId(null)}
                                    className="min-h-[36px] px-2 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold"
                                  >
                                    ទេ
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => setConfirmDeletePromoId(promo.id)}
                                  className="min-h-[36px] px-2.5 py-1.5 rounded-lg border border-rose-200 hover:bg-rose-50 text-rose-600 text-xs font-semibold inline-flex items-center gap-1 transition-colors disabled:opacity-50"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                  <span>លុប</span>
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </section>
              </div>
            )}

            {/* TAB 2: RAC MODELS, EXCEL/CSV BULK IMPORT & PRODUCT SERIALS */}
            {activeTab === 'models' && (
              <div className="space-y-6">
                {/* Excel / CSV Bulk Upload, Preview & Sync Card */}
                <section className="rounded-2xl bg-white border border-zinc-200 shadow-sm p-5 sm:p-6 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-xl bg-[#FDF2F4] border border-[#F3C6D0] flex items-center justify-center shrink-0">
                        <FileSpreadsheet className="w-5 h-5 text-[#9E0B32]" />
                      </div>
                      <div>
                        <h2 className="text-sm sm:text-base font-bold text-slate-900">
                          Import / Export RAC Models &amp; Product Serials (.xlsx / .csv)
                        </h2>
                        <p className="text-xs text-slate-500">
                          ភ្ជាប់ទិន្នន័យ <code className="font-mono">product_serials</code> ទៅ <code className="font-mono">rac_models</code> តាមរយៈ <code className="font-mono">model_code</code> និង <code className="font-mono">bonus_points</code>
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void handleExportModelsExcel()}
                        disabled={displayedRacModels.length === 0}
                        className="touch-manipulation min-h-[44px] px-3.5 py-2 rounded-xl bg-white hover:bg-[#FDF2F4] border border-[#F3C6D0] text-[#9E0B32] text-xs font-bold inline-flex items-center gap-2 transition-colors disabled:opacity-50 shadow-2xs whitespace-nowrap"
                      >
                        <Download className="w-4 h-4 shrink-0" />
                        <span>Export Excel (.xlsx)</span>
                      </button>

                      <input
                        ref={excelFileInputRef}
                        type="file"
                        accept=".xlsx,.xls,.csv"
                        onChange={(e) => void handleExcelUploadChange(e)}
                        className="hidden"
                      />
                      <button
                        type="button"
                        onClick={() => excelFileInputRef.current?.click()}
                        onDoubleClick={() => scrollMainViewToTop()}
                        disabled={isImportingExcel}
                        className="touch-manipulation min-h-[44px] px-4 py-2 rounded-xl bg-[#9E0B32] hover:bg-[#7F0827] text-white text-xs font-bold inline-flex items-center gap-2 transition-colors disabled:opacity-60 shadow-xs whitespace-nowrap"
                      >
                        <Upload className="w-4 h-4 shrink-0" />
                        <span>
                          {parsedPreview
                            ? 'ជ្រើសរើសឯកសារផ្សេងទៀត'
                            : 'ជ្រើសរើសឯកសារ (.xlsx / .csv)'}
                        </span>
                      </button>
                    </div>
                  </div>

                  {/* Parsed File Preview & Options */}
                  {parsedPreview && (
                    <div className="border-t border-slate-200 pt-4 space-y-4">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <div className="text-slate-700 font-semibold">
                          ឯកសារ៖{' '}
                          <span className="font-mono text-[#9E0B32]">
                            {parsedPreview.fileName}
                          </span>{' '}
                          <span className="text-slate-400 font-normal">
                            · Sheet: {parsedPreview.sheetName}
                          </span>
                        </div>
                        <span className="text-[11px] font-mono tabular-nums text-slate-500">
                          {parsedPreview.totalRows} rows parsed
                        </span>
                      </div>

                      {/* Summary Stats Strip */}
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                        <div className="rounded-xl bg-slate-50 border border-slate-200 px-3 py-2.5">
                          <p className="text-[11px] text-slate-500">
                            ម៉ូដែលក្នុងឯកសារ (Unique Codes)
                          </p>
                          <p className="text-base font-bold text-slate-900 font-mono tabular-nums">
                            {parsedPreview.uniqueModelsToSync.length}
                          </p>
                          {parsedPreview.duplicateModelCodeCount > 0 && (
                            <p className="text-[10px] text-slate-500 mt-0.5">
                              ស្ទួន {parsedPreview.duplicateModelCodeCount} ជួរ (យកចុងក្រោយ)
                            </p>
                          )}
                        </div>
                        <div className="rounded-xl bg-emerald-50/70 border border-emerald-200 px-3 py-2.5">
                          <p className="text-[11px] text-emerald-800">
                            កែប្រែម៉ូដែលមានស្រាប់ (Preserve ID)
                          </p>
                          <p className="text-base font-bold text-emerald-900 font-mono tabular-nums">
                            {parsedPreview.existingModelsToUpdate.length}
                          </p>
                        </div>
                        <div className="rounded-xl bg-[#FDF2F4]/70 border border-[#F3C6D0] px-3 py-2.5">
                          <p className="text-[11px] text-[#9E0B32]">
                            ម៉ូដែលថ្មី (New Models)
                          </p>
                          <p className="text-base font-bold text-[#9E0B32] font-mono tabular-nums">
                            {parsedPreview.newModelsToCreate.length}
                          </p>
                        </div>
                        <div
                          className={`rounded-xl border px-3 py-2.5 ${
                            parsedPreview.unmatchedCount +
                              parsedPreview.invalidCount >
                            0
                              ? 'bg-amber-50 border-amber-200'
                              : 'bg-slate-50 border-slate-200'
                          }`}
                        >
                          <p className="text-[11px] text-slate-600">
                            {parsedPreview.hasSerials
                              ? 'Serials (Unique / Skip)'
                              : 'ប្រភេទឯកសារ'}
                          </p>
                          <p className="text-base font-bold text-slate-900 font-mono tabular-nums">
                            {parsedPreview.hasSerials
                              ? `${parsedPreview.serialRows.length} / ${parsedPreview.unmatchedCount + parsedPreview.invalidCount}`
                              : 'Models Only'}
                          </p>
                        </div>
                      </div>

                      {/* Unmatched Models Warning */}
                      {(parsedPreview.unmatchedModelRefs.length > 0 ||
                        (!autoCreateMissingModels &&
                          parsedPreview.newModelsToCreate.length > 0)) && (
                        <div
                          role="alert"
                          className="rounded-xl bg-amber-50 border border-amber-200 px-3.5 py-2.5 text-xs text-amber-900 flex items-start gap-2"
                        >
                          <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                          <div className="space-y-1">
                            <p className="font-bold">
                              រកឃើញម៉ូដែលមិនទាន់មានក្នុង rac_models:
                            </p>
                            <p className="font-mono text-[11px]">
                              {[
                                ...parsedPreview.unmatchedModelRefs,
                                ...(!autoCreateMissingModels
                                  ? parsedPreview.newModelsToCreate.map(
                                      (m) => m.code
                                    )
                                  : []),
                              ].join(', ')}
                            </p>
                          </div>
                        </div>
                      )}

                      {/* Sync Options */}
                      <div className="space-y-2 rounded-xl bg-slate-50 border border-slate-200 p-3.5">
                        <label className="flex items-start gap-2.5 text-xs text-slate-700 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={autoCreateMissingModels}
                            onChange={(e) =>
                              setAutoCreateMissingModels(e.target.checked)
                            }
                            disabled={isImportingExcel}
                            className="mt-0.5 h-4 w-4 rounded border-slate-300 text-[#9E0B32] focus:ring-[#9E0B32]"
                          />
                          <span>
                            <span className="font-semibold text-slate-900">
                              បន្ថែមម៉ូដែលថ្មី និងកែប្រែម៉ូដែលមានស្រាប់ក្នុង{' '}
                              <code className="font-mono">rac_models</code> (upsert on code)
                            </span>{' '}
                            <span className="text-slate-500">
                              (រក្សា <code className="font-mono">id</code> ដើម មិនឱ្យស្ទួន)
                            </span>
                          </span>
                        </label>

                        {parsedPreview.hasSerials && (
                          <label className="flex items-start gap-2.5 text-xs text-slate-700 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={clearBeforeImport}
                              onChange={(e) =>
                                setClearBeforeImport(e.target.checked)
                              }
                              disabled={isImportingExcel}
                              className="mt-0.5 h-4 w-4 rounded border-slate-300 text-rose-600 focus:ring-rose-500"
                            />
                            <span>
                              <span className="font-semibold text-slate-900">
                                លុបទិន្នន័យ{' '}
                                <code className="font-mono">product_serials</code>{' '}
                                ចាស់ទាំងអស់មុន Import
                              </span>{' '}
                              <span className="text-slate-500">
                                (ជំនួសបញ្ជី Serial ទាំងស្រុង — រក្សាទុក{' '}
                                <code className="font-mono">rac_models</code>)
                              </span>
                            </span>
                          </label>
                        )}
                      </div>

                      {/* Deduplicated RAC Models Preview Table */}
                      {parsedPreview.uniqueModelsToSync.length > 0 && (
                        <div className="rounded-xl border border-slate-200 overflow-hidden">
                          <div className="bg-slate-50 border-b border-slate-200 px-3 py-1.5 text-[11px] font-bold text-slate-700">
                            RAC Models Upsert Preview ({parsedPreview.uniqueModelsToSync.length} unique codes)
                          </div>
                          <div className="max-h-56 overflow-auto">
                            <table className="w-full text-left border-collapse text-xs">
                              <thead className="bg-slate-100 text-slate-700 sticky top-0 z-10">
                                <tr className="border-b border-slate-200">
                                  <th className="py-2 px-3 font-semibold">Code</th>
                                  <th className="py-2 px-3 font-semibold">Name</th>
                                  <th className="py-2 px-3 font-semibold hidden md:table-cell">
                                    Display Name
                                  </th>
                                  <th className="py-2 px-3 font-semibold hidden sm:table-cell">
                                    Series
                                  </th>
                                  <th className="py-2 px-3 font-semibold">
                                    Base / Bonus
                                  </th>
                                  <th className="py-2 px-3 font-semibold">
                                    Upsert Action
                                  </th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-slate-100 bg-white">
                                {parsedPreview.uniqueModelsToSync
                                  .slice(0, 50)
                                  .map((m) => (
                                    <tr key={m.code} className="hover:bg-slate-50/80">
                                      <td className="py-2 px-3 font-mono font-semibold text-[#9E0B32]">
                                        {m.code}
                                      </td>
                                      <td className="py-2 px-3 text-slate-900 truncate max-w-[160px]">
                                        {m.name}
                                      </td>
                                      <td className="py-2 px-3 text-slate-600 hidden md:table-cell truncate max-w-[140px]">
                                        {m.displayName || '—'}
                                      </td>
                                      <td className="py-2 px-3 text-slate-600 hidden sm:table-cell">
                                        {m.series || '—'}
                                      </td>
                                      <td className="py-2 px-3 font-mono tabular-nums text-slate-800">
                                        {formatPointsValue(m.basePoints)} / +{formatPointsValue(m.bonusPoints)}
                                      </td>
                                      <td className="py-2 px-3">
                                        {m.isExistingModel ? (
                                          <span className="text-emerald-700 font-semibold">
                                            Update (Preserve ID)
                                          </span>
                                        ) : autoCreateMissingModels ? (
                                          <span className="text-[#9E0B32] font-semibold">
                                            Insert New
                                          </span>
                                        ) : (
                                          <span className="text-amber-700 font-semibold">
                                            Skip (New Model)
                                          </span>
                                        )}
                                      </td>
                                    </tr>
                                  ))}
                              </tbody>
                            </table>
                          </div>
                          {parsedPreview.uniqueModelsToSync.length > 50 && (
                            <div className="bg-slate-50 border-t border-slate-200 px-3 py-1.5 text-[11px] text-slate-500 font-mono tabular-nums">
                              Showing first 50 of{' '}
                              {parsedPreview.uniqueModelsToSync.length} unique models
                            </div>
                          )}
                        </div>
                      )}

                      {/* Parsed Serial Rows Preview Table (first 50 rows, when serials present) */}
                      {parsedPreview.rows.length > 0 && (
                        <div className="rounded-xl border border-slate-200 overflow-hidden">
                          <div className="bg-slate-50 border-b border-slate-200 px-3 py-1.5 text-[11px] font-bold text-slate-700">
                            Product Serials Preview ({parsedPreview.serialRows.length} unique serials)
                          </div>
                          <div className="max-h-56 overflow-auto">
                            <table className="w-full text-left border-collapse text-xs">
                              <thead className="bg-slate-100 text-slate-700 sticky top-0 z-10">
                                <tr className="border-b border-slate-200">
                                  <th className="py-2 px-3 font-semibold">#</th>
                                  <th className="py-2 px-3 font-semibold">
                                    Serial Number
                                  </th>
                                  <th className="py-2 px-3 font-semibold">
                                    Model Code
                                  </th>
                                  <th className="py-2 px-3 font-semibold hidden sm:table-cell">
                                    Model Name
                                  </th>
                                  <th className="py-2 px-3 font-semibold">
                                    Mapping Status
                                  </th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-slate-100 bg-white">
                                {parsedPreview.rows.slice(0, 50).map((row) => (
                                  <tr
                                    key={`${row.rowNumber}-${row.serialNumber}`}
                                    className="hover:bg-slate-50/80"
                                  >
                                    <td className="py-2 px-3 font-mono tabular-nums text-slate-500">
                                      {row.rowNumber}
                                    </td>
                                    <td className="py-2 px-3 font-mono font-semibold text-slate-900">
                                      {row.serialNumber}
                                    </td>
                                    <td className="py-2 px-3 font-mono text-[#9E0B32]">
                                      {row.modelCode}
                                    </td>
                                    <td className="py-2 px-3 text-slate-600 hidden sm:table-cell truncate max-w-[180px]">
                                      {row.modelName}
                                    </td>
                                    <td className="py-2 px-3">
                                      {row.matchStatus === 'matched_existing' ? (
                                        <span className="text-emerald-700 font-semibold">
                                          Matched
                                        </span>
                                      ) : row.matchStatus === 'new_model' ? (
                                        <span
                                          className={
                                            autoCreateMissingModels
                                              ? 'text-[#9E0B32] font-semibold'
                                              : 'text-amber-700 font-semibold'
                                          }
                                        >
                                          {autoCreateMissingModels
                                            ? 'New Model (Auto-create)'
                                            : 'Unmatched (Will skip)'}
                                        </span>
                                      ) : (
                                        <span className="text-rose-700 font-semibold">
                                          {row.reason ?? row.matchStatus}
                                        </span>
                                      )}
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                          {parsedPreview.rows.length > 50 && (
                            <div className="bg-slate-50 border-t border-slate-200 px-3 py-1.5 text-[11px] text-slate-500 font-mono tabular-nums">
                              Showing first 50 of {parsedPreview.rows.length} rows
                            </div>
                          )}
                        </div>
                      )}

                      {/* Progress Bar */}
                      {isImportingExcel && syncProgress && (
                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-semibold text-[#9E0B32] inline-flex items-center gap-1.5">
                              <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                              <span>{syncProgress.message}</span>
                            </span>
                            <span className="font-mono tabular-nums text-slate-600">
                              {syncProgress.percent}% ({syncProgress.processedRows}/
                              {syncProgress.totalRows})
                            </span>
                          </div>
                          <progress
                            value={Math.max(0, Math.min(100, syncProgress.percent))}
                            max={100}
                            aria-label={syncProgress.message}
                            className="block h-2 w-full rounded-full overflow-hidden appearance-none bg-slate-200 [&::-webkit-progress-bar]:bg-slate-200 [&::-webkit-progress-bar]:rounded-full [&::-webkit-progress-value]:bg-[#9E0B32] [&::-webkit-progress-value]:rounded-full [&::-webkit-progress-value]:transition-all [&::-webkit-progress-value]:duration-200 [&::-moz-progress-bar]:bg-[#9E0B32] [&::-moz-progress-bar]:rounded-full"
                          />
                        </div>
                      )}

                      {/* Confirm / Cancel Buttons */}
                      <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => {
                            setParsedPreview(null);
                            setSyncProgress(null);
                          }}
                          onDoubleClick={() => scrollMainViewToTop()}
                          disabled={isImportingExcel}
                          className="touch-manipulation min-h-[44px] px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold transition-colors disabled:opacity-50"
                        >
                          បោះបង់ (Cancel)
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleConfirmExcelImport()}
                          onDoubleClick={() => scrollMainViewToTop()}
                          disabled={isImportingExcel}
                          className="touch-manipulation min-h-[44px] px-4 py-2 rounded-xl bg-[#9E0B32] hover:bg-[#7F0827] text-white text-xs font-bold inline-flex items-center gap-2 transition-colors disabled:opacity-60 shadow-xs"
                        >
                          {isImportingExcel ? (
                            <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                          ) : (
                            <Database className="w-4 h-4 shrink-0" />
                          )}
                          <span>
                            {isImportingExcel
                              ? 'កំពុង Sync...'
                              : 'បញ្ជូន & Import ចូល Supabase'}
                          </span>
                        </button>
                      </div>
                    </div>
                  )}

                  {excelAlert && (
                    <div
                      role="alert"
                      className={`rounded-xl px-3.5 py-3 text-xs font-medium border space-y-2 ${
                        excelAlert.type === 'success'
                          ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                          : 'bg-rose-50 border-rose-200 text-rose-800'
                      }`}
                    >
                      <div className="flex items-start gap-2">
                        {excelAlert.type === 'success' ? (
                          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                        ) : (
                          <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                        )}
                        <span>{excelAlert.message}</span>
                      </div>

                      {importResult && importResult.errors.length > 0 && (
                        <div className="pt-1 border-t border-current/15 space-y-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              setShowImportErrors((prev) => !prev)
                            }
                            onDoubleClick={() => scrollMainViewToTop()}
                            className="touch-manipulation min-h-[36px] text-[11px] font-bold underline"
                          >
                            {showImportErrors
                              ? 'លាក់ព័ត៌មានលម្អិត'
                              : `មើលបញ្ជីជួរដែលរំលង / បញ្ហា (${importResult.errors.length})`}
                          </button>
                          {showImportErrors && (
                            <ul className="max-h-40 overflow-auto space-y-1 text-[11px] font-mono">
                              {importResult.errors.slice(0, 100).map((err, i) => (
                                <li key={`${i}-${err}`}>{err}</li>
                              ))}
                            </ul>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </section>

                {/* Add / Edit RAC Model Form & Connected List */}
                <section className="rounded-2xl bg-white border border-zinc-200 shadow-sm p-5 sm:p-6 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-200 pb-3">
                    <h3 className="text-sm font-bold text-slate-900">
                      {editingModelId
                        ? 'កែប្រែម៉ូដែលម៉ាស៊ីនត្រជាក់'
                        : `បន្ថែម / គ្រប់គ្រងម៉ូដែលម៉ាស៊ីនត្រជាក់ (${displayedRacModels.length})`}
                    </h3>
                    <div className="flex items-center gap-2">
                      {editingModelId && (
                        <button
                          type="button"
                          onClick={resetModelForm}
                          onDoubleClick={() => scrollMainViewToTop()}
                          className="touch-manipulation min-h-[36px] px-2.5 py-1 rounded-lg text-xs text-slate-500 hover:text-slate-900 inline-flex items-center gap-1"
                        >
                          <X className="w-3.5 h-3.5" />
                          <span>បោះបង់</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          void fetchAuthoritativeModelsAndSerials()
                        }
                        onDoubleClick={() => scrollMainViewToTop()}
                        disabled={isRefreshingModels}
                        className="touch-manipulation min-h-[36px] px-3 py-1 rounded-lg border border-zinc-200 hover:bg-[#FDF2F4] text-[#9E0B32] text-xs font-semibold inline-flex items-center gap-1.5 transition-colors disabled:opacity-60"
                      >
                        <RefreshCw
                          className={`w-3.5 h-3.5 ${
                            isRefreshingModels ? 'animate-spin' : ''
                          }`}
                        />
                        <span>Refresh</span>
                      </button>
                    </div>
                  </div>

                  <form onSubmit={handleSaveModel} className="space-y-4">
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div className="space-y-1">
                        <label className="block text-xs font-semibold text-slate-700">
                          Model Code *
                        </label>
                        <input
                          type="text"
                          value={modelCode}
                          onChange={(e) => setModelCode(e.target.value)}
                          placeholder="IEQ13E / HS-12IPX3"
                          required
                          className="w-full min-h-[42px] rounded-xl bg-slate-50 border border-slate-300 focus:bg-white focus:border-[#9E0B32] focus:outline-none px-3 py-2 text-xs font-mono text-slate-900"
                        />
                      </div>
                      <div className="space-y-1">
                        <label className="block text-xs font-semibold text-slate-700">
                          Product / Model Name *
                        </label>
                        <input
                          type="text"
                          value={modelName}
                          onChange={(e) => setModelName(e.target.value)}
                          placeholder="LG DualCool Inverter 1.5HP"
                          required
                          className="w-full min-h-[42px] rounded-xl bg-slate-50 border border-slate-300 focus:bg-white focus:border-[#9E0B32] focus:outline-none px-3 py-2 text-xs text-slate-900"
                        />
                      </div>
                      <div className="space-y-1">
                        <label className="block text-xs font-semibold text-slate-700">
                          Display Name (Optional)
                        </label>
                        <input
                          type="text"
                          value={modelDisplayName}
                          onChange={(e) => setModelDisplayName(e.target.value)}
                          placeholder="ឈ្មោះបង្ហាញក្នុង App"
                          className="w-full min-h-[42px] rounded-xl bg-slate-50 border border-slate-300 focus:bg-white focus:border-[#9E0B32] focus:outline-none px-3 py-2 text-xs text-slate-900"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                      <div className="space-y-1">
                        <label className="block text-xs font-semibold text-slate-700">
                          Series
                        </label>
                        <input
                          type="text"
                          value={modelSeries}
                          onChange={(e) => setModelSeries(e.target.value)}
                          className="w-full min-h-[42px] rounded-xl bg-slate-50 border border-slate-300 focus:bg-white focus:border-[#9E0B32] focus:outline-none px-3 py-2 text-xs text-slate-900"
                        />
                      </div>
                      <div className="space-y-1">
                        <label className="block text-xs font-semibold text-slate-700">
                          Capacity
                        </label>
                        <input
                          type="text"
                          value={modelCapacity}
                          onChange={(e) => setModelCapacity(e.target.value)}
                          className="w-full min-h-[42px] rounded-xl bg-slate-50 border border-slate-300 focus:bg-white focus:border-[#9E0B32] focus:outline-none px-3 py-2 text-xs text-slate-900"
                        />
                      </div>
                      <div className="space-y-1">
                        <label className="block text-xs font-semibold text-slate-700">
                          Base Points
                        </label>
                        <input
                          type="number"
                          step="any"
                          min="0"
                          value={modelBasePts}
                          onChange={(e) => setModelBasePts(e.target.value)}
                          className="w-full min-h-[42px] rounded-xl bg-slate-50 border border-slate-300 focus:bg-white focus:border-[#9E0B32] focus:outline-none px-3 py-2 text-xs font-mono tabular-nums text-slate-900"
                        />
                      </div>
                      <div className="space-y-1">
                        <label className="block text-xs font-semibold text-slate-700">
                          Bonus Points
                        </label>
                        <input
                          type="number"
                          step="any"
                          min="0"
                          value={modelBonusPts}
                          onChange={(e) => setModelBonusPts(e.target.value)}
                          className="w-full min-h-[42px] rounded-xl bg-slate-50 border border-slate-300 focus:bg-white focus:border-[#9E0B32] focus:outline-none px-3 py-2 text-xs font-mono tabular-nums text-slate-900"
                        />
                      </div>
                    </div>

                    <div className="flex flex-wrap items-end justify-between gap-3 pt-1">
                      <div className="w-44 space-y-1">
                        <label className="block text-xs font-semibold text-slate-700">
                          Serial Prefix
                        </label>
                        <input
                          type="text"
                          value={modelPrefix}
                          onChange={(e) => setModelPrefix(e.target.value)}
                          className="w-full min-h-[42px] rounded-xl bg-slate-50 border border-slate-300 focus:bg-white focus:border-[#9E0B32] focus:outline-none px-3 py-2 text-xs font-mono text-slate-900"
                        />
                      </div>

                      <button
                        type="submit"
                        disabled={isSavingModel}
                        onDoubleClick={() => scrollMainViewToTop()}
                        className="touch-manipulation min-h-[44px] px-4 py-2 rounded-xl bg-[#9E0B32] hover:bg-[#7F0827] text-white text-xs font-bold inline-flex items-center gap-2 transition-colors disabled:opacity-60"
                      >
                        {isSavingModel ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                          <Plus className="w-4 h-4" />
                        )}
                        <span>
                          {editingModelId ? 'រក្សាទុកការកែប្រែ' : 'បន្ថែមម៉ូដែល'}
                        </span>
                      </button>
                    </div>
                  </form>

                  {/* Models List with Linked product_serials Count */}
                  <div className="divide-y divide-zinc-200 border-t border-zinc-200 pt-3">
                    {displayedRacModels.length === 0 ? (
                      <div className="py-6 text-center text-xs text-slate-500">
                        មិនទាន់មានម៉ូដែលនៅក្នុង <code className="font-mono">rac_models</code> ទេ — សូមបន្ថែមខាងលើ ឬ Import ពី Excel / CSV។
                      </div>
                    ) : (
                      displayedRacModels.map((m) => {
                        const computedSerialCount =
                          m.serialCount ??
                          (modelSerialCounts.byId.get(m.id) ?? 0) +
                            (modelSerialCounts.byCode.get(
                              m.code.trim().toUpperCase()
                            ) ?? 0);

                        return (
                          <div
                            key={m.id}
                            className="py-3 flex flex-wrap items-center justify-between gap-3"
                          >
                            <div className="min-w-0 flex-1">
                              <p className="text-xs font-bold text-slate-900 font-mono truncate">
                                {m.code} ·{' '}
                                <span className="font-sans">
                                  {m.displayName || m.name}
                                </span>
                              </p>
                              <p className="text-[11px] text-slate-500 font-mono tabular-nums mt-0.5">
                                {m.series} ({m.capacity}) • Base {formatPointsValue(m.basePoints)} + Bonus {formatPointsValue(m.bonusPoints)} Pts • Prefix:{' '}
                                {m.serialPrefix}
                              </p>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                onClick={() =>
                                  setSelectedModelFilter((prev) =>
                                    prev === m.id || prev === m.code
                                      ? 'all'
                                      : m.code
                                  )
                                }
                                onDoubleClick={() => scrollMainViewToTop()}
                                className={`touch-manipulation min-h-[36px] px-2.5 py-1 rounded-lg border text-[11px] font-mono tabular-nums font-semibold inline-flex items-center gap-1 transition-colors ${
                                  selectedModelFilter === m.id ||
                                  selectedModelFilter === m.code
                                    ? 'bg-[#9E0B32] border-[#9E0B32] text-white'
                                    : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-[#FDF2F4]'
                                }`}
                                title="Filter product_serials by this model"
                              >
                                <Link2 className="w-3 h-3 shrink-0" />
                                <span>{computedSerialCount} Serials</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => handleEditModel(m)}
                                onDoubleClick={() => scrollMainViewToTop()}
                                className="touch-manipulation min-h-[36px] min-w-[36px] p-2 rounded-lg border border-zinc-200 hover:bg-[#FDF2F4] text-[#9E0B32] inline-flex items-center justify-center"
                                title="Edit model"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleDeleteModel(m.id)}
                                onDoubleClick={() => scrollMainViewToTop()}
                                className="touch-manipulation min-h-[36px] min-w-[36px] p-2 rounded-lg border border-rose-200 hover:bg-rose-50 text-rose-600 inline-flex items-center justify-center"
                                title="Delete model"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                </section>

                {/* Product Serials Inventory (`product_serials` linked to `rac_models`) */}
                <section className="rounded-2xl bg-white border border-zinc-200 shadow-sm p-5 sm:p-6 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h3 className="text-sm font-bold text-slate-900">
                        បញ្ជីលេខស៊េរីក្នុងប្រព័ន្ធ (Product Serials:{' '}
                        <span className="font-mono tabular-nums">
                          {filteredProductSerials.length}
                        </span>
                        )
                      </h3>
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        ទិន្នន័យ <code className="font-mono">product_serials</code> ដែលបានភ្ជាប់ទៅ <code className="font-mono">rac_models</code>
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {displayedProductSerials.length > 0 &&
                        (!showConfirmClearSerials ? (
                          <button
                            type="button"
                            onClick={() => setShowConfirmClearSerials(true)}
                            onDoubleClick={() => scrollMainViewToTop()}
                            className="touch-manipulation min-h-[40px] px-3 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700 text-xs font-bold inline-flex items-center gap-1.5 transition-colors"
                          >
                            <Trash2 className="w-3.5 h-3.5 shrink-0" />
                            <span>លុប Serial ទាំងអស់</span>
                          </button>
                        ) : (
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => void handleClearProductSerials()}
                              onDoubleClick={() => scrollMainViewToTop()}
                              disabled={isClearingSerials}
                              className="touch-manipulation min-h-[40px] px-3 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-60"
                            >
                              {isClearingSerials ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <Trash2 className="w-3.5 h-3.5" />
                              )}
                              <span>បញ្ជាក់ការលុប</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setShowConfirmClearSerials(false)}
                              onDoubleClick={() => scrollMainViewToTop()}
                              disabled={isClearingSerials}
                              className="touch-manipulation min-h-[40px] px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold"
                            >
                              បោះបង់
                            </button>
                          </div>
                        ))}
                    </div>
                  </div>

                  {/* Filter Controls */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div className="relative">
                      <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={inventoryQuery}
                        onChange={(e) => setInventoryQuery(e.target.value)}
                        placeholder="ស្វែងរក Serial ឬ Model Code..."
                        className="w-full min-h-[40px] rounded-xl bg-slate-50 border border-slate-300 focus:bg-white focus:border-[#9E0B32] focus:outline-none pl-8 pr-3 py-1.5 text-xs text-slate-900"
                      />
                    </div>
                    <select
                      value={selectedModelFilter}
                      onChange={(e) => setSelectedModelFilter(e.target.value)}
                      className="w-full min-h-[40px] rounded-xl bg-slate-50 border border-slate-300 focus:bg-white focus:border-[#9E0B32] focus:outline-none px-3 py-1.5 text-xs text-slate-900"
                    >
                      <option value="all">
                        ម៉ូដែលទាំងអស់ (All Models — {displayedProductSerials.length})
                      </option>
                      {displayedRacModels.map((m) => (
                        <option key={m.id} value={m.code}>
                          {m.code} — {m.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  {filteredProductSerials.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-slate-200 py-8 px-4 text-center space-y-2">
                      <p className="text-xs font-semibold text-slate-700">
                        មិនទាន់មានទិន្នន័យនៅក្នុង <code className="font-mono">product_serials</code> ទេ
                      </p>
                      <p className="text-[11px] text-slate-500">
                        សូម Upload ឯកសារ Excel (.xlsx) ឬ CSV ខាងលើ ដើម្បីបញ្ចូល Serial Numbers និងភ្ជាប់ទៅ rac_models។
                      </p>
                    </div>
                  ) : (
                    <div className="rounded-xl border border-slate-200 overflow-hidden">
                      <div className="max-h-80 overflow-auto">
                        <table className="w-full text-left border-collapse text-xs">
                          <thead className="bg-slate-100 text-slate-700 sticky top-0 z-10">
                            <tr className="border-b border-slate-200">
                              <th className="py-2 px-3 font-semibold">
                                Serial Number
                              </th>
                              <th className="py-2 px-3 font-semibold">
                                Model Code
                              </th>
                              <th className="py-2 px-3 font-semibold hidden sm:table-cell">
                                Model Name
                              </th>
                              <th className="py-2 px-3 font-semibold">
                                Relation
                              </th>
                              <th className="py-2 px-3 font-semibold">
                                Status
                              </th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100 bg-white">
                            {filteredProductSerials.slice(0, 200).map((ps) => {
                              const isLinked =
                                Boolean(ps.modelId) ||
                                racModelCodeSet.has(
                                  ps.modelCode.trim().toUpperCase()
                                );
                              return (
                                <tr key={ps.id} className="hover:bg-slate-50/80">
                                  <td className="py-2 px-3 font-mono font-semibold text-slate-900">
                                    {ps.serialNumber}
                                  </td>
                                  <td className="py-2 px-3 font-mono text-[#9E0B32]">
                                    {ps.modelCode || '—'}
                                  </td>
                                  <td className="py-2 px-3 text-slate-600 hidden sm:table-cell truncate max-w-[200px]">
                                    {ps.modelName || '—'}
                                  </td>
                                  <td className="py-2 px-3">
                                    {isLinked ? (
                                      <span className="text-emerald-700 font-semibold">
                                        Linked
                                      </span>
                                    ) : (
                                      <span className="text-amber-700 font-semibold">
                                        Unlinked
                                      </span>
                                    )}
                                  </td>
                                  <td className="py-2 px-3 text-slate-600 capitalize">
                                    {ps.status || 'available'}
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                      {filteredProductSerials.length > 200 && (
                        <div className="bg-slate-50 border-t border-slate-200 px-3 py-1.5 text-[11px] text-slate-500 font-mono tabular-nums">
                          Showing 200 of {filteredProductSerials.length} serials
                        </div>
                      )}
                    </div>
                  )}
                </section>

                {/* Claimed Serial Numbers / Installations Audit */}
                <section className="rounded-2xl bg-white border border-zinc-200 shadow-sm p-5 sm:p-6 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <h3 className="text-sm font-bold text-slate-900">
                      ប្រវត្តិស្កេន Serial Numbers ({filteredSerials.length})
                    </h3>
                    <div className="relative w-full sm:w-64">
                      <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={serialQuery}
                        onChange={(e) => setSerialQuery(e.target.value)}
                        placeholder="ស្វែងរក Serial ឬ ឈ្មោះជាង..."
                        className="w-full min-h-[38px] rounded-xl bg-slate-50 border border-slate-300 focus:bg-white focus:border-[#9E0B32] focus:outline-none pl-8 pr-3 py-1.5 text-xs text-slate-900"
                      />
                    </div>
                  </div>

                  <div className="divide-y divide-zinc-200">
                    {filteredSerials.map((inst) => (
                      <div
                        key={inst.id}
                        className="py-3 flex flex-wrap items-center justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-slate-900 font-mono truncate">
                            {inst.serialNumber}{' '}
                            <span className="text-[#9E0B32]">({inst.modelCode})</span>
                          </p>
                          <p className="text-[11px] text-slate-500 mt-0.5">
                            ជាង៖ {inst.technicianName} • {inst.installedAt} • +{formatPointsValue(inst.totalPoints)} Pts
                          </p>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          {inst.status === 'rejected' ? (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-50 border border-rose-200 text-[11px] font-semibold text-rose-700">
                              Rejected
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-[11px] font-semibold text-emerald-700">
                              <CheckCircle2 className="w-3 h-3" />
                              <span>Auto-Credited</span>
                            </span>
                          )}
                          {onDeleteInstallation && (
                            <button
                              type="button"
                              onClick={() => void onDeleteInstallation(inst.id, true)}
                              onDoubleClick={() => scrollMainViewToTop()}
                              title="លុបកំណត់ត្រា"
                              className="touch-manipulation min-h-[34px] px-2.5 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 border border-rose-200 text-[11px] font-semibold text-rose-700 inline-flex items-center gap-1"
                            >
                              <Trash2 className="w-3 h-3" />
                              <span>Delete</span>
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </section>
              </div>
            )}

            {/* TAB 2.2: POINTS TABLE MODELS CMS */}
            {activeTab === 'points_table' && (
              <AdminPointsTablePanel
                authToken={authToken}
                initialRows={state.pointsTableModels}
                onRefreshData={onRefreshData}
              />
            )}

            {/* TAB 2.5: PHOTO PROOF AUDIT & VERIFIED HISTORY */}
            {activeTab === 'verifications' && (
              <AdminSubmissionReview
                installations={state.installations}
                technicians={state.technicians}
                onUpdateInstallationStatus={onUpdateInstallationStatus}
                onDeleteInstallation={onDeleteInstallation}
              />
            )}

            {/* TAB 3: REWARDS & REDEMPTIONS */}
            {activeTab === 'rewards' && (
              <div className="space-y-6">
                <section className="rounded-2xl bg-white border border-zinc-200 shadow-sm p-5 sm:p-6 space-y-4">
                  <div className="flex items-center justify-between border-b border-zinc-200 pb-3">
                    <h2 className="text-sm font-bold text-slate-900">
                      {editingRewardId ? 'កែប្រែរង្វាន់' : 'បន្ថែមរង្វាន់ថ្មី (Reward CMS)'}
                    </h2>
                    {editingRewardId && (
                      <button
                        type="button"
                        onClick={resetRewardForm}
                        className="text-xs text-slate-500 hover:text-slate-900 inline-flex items-center gap-1"
                      >
                        <X className="w-3.5 h-3.5" />
                        <span>បោះបង់</span>
                      </button>
                    )}
                  </div>

                  <form onSubmit={handleSaveReward} className="space-y-4">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="space-y-1">
                        <label className="block text-xs font-semibold text-slate-700">
                          ឈ្មោះរង្វាន់ (Title) *
                        </label>
                        <input
                          type="text"
                          value={rewTitleKm}
                          onChange={(e) => setRewTitleKm(e.target.value)}
                          required
                          className="w-full min-h-[40px] rounded-xl bg-slate-50 border border-slate-300 focus:bg-white focus:border-[#9E0B32] focus:outline-none px-3 py-2 text-xs text-slate-900"
                        />
                      </div>
                      <div className="space-y-1">
                        <label className="block text-xs font-semibold text-slate-700">
                          ប្រភេទ (Category)
                        </label>
                        <select
                          value={rewCategory}
                          onChange={(e) =>
                            setRewCategory(
                              e.target.value as 'apparel' | 'voucher' | 'gear'
                            )
                          }
                          className="w-full min-h-[40px] rounded-xl bg-slate-50 border border-slate-300 focus:bg-white focus:border-[#9E0B32] focus:outline-none px-3 py-2 text-xs text-slate-900"
                        >
                          <option value="gear">Gear / Tool</option>
                          <option value="voucher">Voucher / Top-up</option>
                          <option value="apparel">Apparel / Polo</option>
                        </select>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div className="space-y-1">
                        <label className="block text-xs font-semibold text-slate-700">
                          ពិន្ទុដោះដូរ (Points Cost)
                        </label>
                        <input
                          type="number"
                          value={rewPoints}
                          onChange={(e) => setRewPoints(e.target.value)}
                          className="w-full min-h-[40px] rounded-xl bg-slate-50 border border-slate-300 focus:bg-white focus:border-[#9E0B32] focus:outline-none px-3 py-2 text-xs font-mono text-slate-900"
                        />
                      </div>
                      <div className="space-y-1">
                        <label className="block text-xs font-semibold text-slate-700">
                          តម្លៃសមមូល USD (Optional)
                        </label>
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          value={rewOptionPrice}
                          onChange={(e) => setRewOptionPrice(e.target.value)}
                          placeholder="ទុកទទេដើម្បីលាក់"
                          className="w-full min-h-[40px] rounded-xl bg-slate-50 border border-slate-300 focus:bg-white focus:border-[#9E0B32] focus:outline-none px-3 py-2 text-xs font-mono text-slate-900 placeholder:font-sans placeholder:text-slate-400"
                        />
                      </div>
                      <div className="space-y-1">
                        <label className="block text-xs font-semibold text-slate-700">
                          ស្តុក (Stock)
                        </label>
                        <input
                          type="number"
                          value={rewStock}
                          onChange={(e) => setRewStock(e.target.value)}
                          className="w-full min-h-[40px] rounded-xl bg-slate-50 border border-slate-300 focus:bg-white focus:border-[#9E0B32] focus:outline-none px-3 py-2 text-xs font-mono text-slate-900"
                        />
                      </div>
                    </div>

                    <div className="space-y-1">
                      <label className="block text-xs font-semibold text-slate-700">
                        ពិពណ៌នា (Description)
                      </label>
                      <input
                        type="text"
                        value={rewDescKm}
                        onChange={(e) => setRewDescKm(e.target.value)}
                        className="w-full min-h-[40px] rounded-xl bg-slate-50 border border-slate-300 focus:bg-white focus:border-[#9E0B32] focus:outline-none px-3 py-2 text-xs text-slate-900"
                      />
                    </div>

                    <div className="space-y-2">
                      <label className="block text-xs font-semibold text-slate-700">
                        រូបភាពរង្វាន់ (Upload Image ឬ URL)
                      </label>
                      <div className="flex flex-wrap items-center gap-3">
                        <input
                          ref={rewardFileInputRef}
                          type="file"
                          accept="image/*"
                          onChange={handleRewardFileChange}
                          className="hidden"
                        />
                        <button
                          type="button"
                          onClick={() => rewardFileInputRef.current?.click()}
                          className="min-h-[38px] px-3 py-1.5 rounded-xl bg-[#FDF2F4] border border-[#F3C6D0] text-xs font-semibold text-[#9E0B32] inline-flex items-center gap-1.5"
                        >
                          <ImagePlus className="w-4 h-4" />
                          <span>ជ្រើសរូបភាព</span>
                        </button>
                        <input
                          type="text"
                          value={rewImageUrl}
                          onChange={(e) => {
                            setRewImageUrl(e.target.value);
                            setRewImagePreview(e.target.value);
                          }}
                          placeholder="https://..."
                          className="flex-1 min-w-[200px] min-h-[38px] rounded-xl bg-slate-50 border border-slate-300 focus:bg-white focus:border-[#9E0B32] focus:outline-none px-3 py-1.5 text-xs font-mono text-slate-900"
                        />
                        {rewImagePreview && (
                          <Image
                            src={rewImagePreview}
                            alt="Preview"
                            width={40}
                            height={40}
                            unoptimized
                            referrerPolicy="no-referrer"
                            className="w-10 h-10 rounded-lg object-cover border border-zinc-200"
                          />
                        )}
                      </div>
                      {rewImageError && (
                        <p className="text-xs text-rose-600">{rewImageError}</p>
                      )}
                    </div>

                    <div className="flex justify-end">
                      <button
                        type="submit"
                        disabled={isSavingReward}
                        className="min-h-[42px] px-4 py-2 rounded-xl bg-[#9E0B32] hover:bg-[#7F0827] text-white text-xs font-bold inline-flex items-center gap-2 transition-colors disabled:opacity-60"
                      >
                        {isSavingReward ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                          <Save className="w-4 h-4" />
                        )}
                        <span>រក្សាទុករង្វាន់</span>
                      </button>
                    </div>
                  </form>

                  <div className="divide-y divide-zinc-200 border-t border-zinc-200 pt-3">
                    {state.rewards.map((rew) => {
                      const thumbSrc = resolveRewardImageString(rew.image);
                      const formattedOptionPrice = formatPositiveOptionPrice(
                        rew.optionPrice
                      );
                      return (
                        <div
                          key={rew.id}
                          className="py-3 flex items-center justify-between gap-3"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <div className="w-10 h-10 rounded-lg bg-[#FDF2F4] border border-[#F3C6D0] overflow-hidden shrink-0 flex items-center justify-center">
                              {thumbSrc ? (
                                <Image
                                  src={thumbSrc}
                                  alt={rew.titleKm}
                                  width={40}
                                  height={40}
                                  unoptimized
                                  referrerPolicy="no-referrer"
                                  className="w-10 h-10 object-cover"
                                />
                              ) : (
                                <Gift className="w-4 h-4 text-[#9E0B32]" />
                              )}
                            </div>
                            <div className="min-w-0">
                              <p className="text-xs font-bold text-slate-900 truncate">
                                {rew.titleKm}
                              </p>
                              <p className="text-[11px] text-slate-500 font-mono mt-0.5">
                                {rew.pointsCost} Pts
                                {formattedOptionPrice ? ` (≈ $${formattedOptionPrice})` : ''}{' '}
                                • ស្តុក៖ {rew.stock}
                              </p>
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => handleEditReward(rew)}
                              className="p-2 rounded-lg border border-zinc-200 hover:bg-[#FDF2F4] text-[#9E0B32]"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => void onDeleteReward(rew.id)}
                              className="p-2 rounded-lg border border-rose-200 hover:bg-rose-50 text-rose-600"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </section>

                {/* Redemption Requests */}
                <section className="rounded-2xl bg-white border border-zinc-200 shadow-sm p-5 sm:p-6 space-y-4">
                  <h3 className="text-sm font-bold text-slate-900">
                    សំណើដោះដូររង្វាន់ ({state.redemptions.length})
                  </h3>
                  <div className="divide-y divide-zinc-200">
                    {state.redemptions.map((red) => (
                      <div
                        key={red.id}
                        className="py-3 flex flex-wrap items-center justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-slate-900 truncate">
                            {red.rewardTitle}{' '}
                            <span className="font-mono text-[#9E0B32]">
                              ({red.referenceCode})
                            </span>
                          </p>
                          <p className="text-[11px] text-slate-500 mt-0.5">
                            ជាង៖ {red.technicianName} • {red.pointsCost} Pts • {red.redeemedAt}
                          </p>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <span className="px-2 py-0.5 rounded-md border border-zinc-200 text-[10.5px] font-semibold text-slate-700">
                            {red.status}
                          </span>
                          {red.status !== 'approved' && (
                            <button
                              type="button"
                              onClick={() =>
                                void onUpdateRedemptionStatus(red.id, 'approved')
                              }
                              className="px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-[11px] font-semibold text-emerald-700 hover:bg-emerald-100"
                            >
                              Approve
                            </button>
                          )}
                          {red.status !== 'rejected' && (
                            <button
                              type="button"
                              onClick={() =>
                                void onUpdateRedemptionStatus(red.id, 'rejected')
                              }
                              className="px-2.5 py-1 rounded-lg bg-rose-50 border border-rose-200 text-[11px] font-semibold text-rose-700 hover:bg-rose-100"
                            >
                              Reject
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </section>
              </div>
            )}

            {/* TAB 4: CHECKLIST & VIDEO CMS */}
            {activeTab === 'tech' && (
              <div className="space-y-6">
                {/* Training Videos CMS */}
                <section className="rounded-2xl bg-white border border-zinc-200 shadow-sm p-5 sm:p-6 space-y-4">
                  <div className="flex items-center justify-between border-b border-zinc-200 pb-3">
                    <div className="flex items-center gap-2">
                      <Video className="w-5 h-5 text-[#9E0B32]" />
                      <h2 className="text-sm font-bold text-slate-900">
                        គ្រប់គ្រងវីដេអូបង្រៀនបច្ចេកទេស (Training Video CMS)
                      </h2>
                    </div>
                    {editingVideoId && (
                      <button
                        type="button"
                        onClick={resetVideoForm}
                        className="text-xs text-slate-500 hover:text-slate-900 inline-flex items-center gap-1"
                      >
                        <X className="w-3.5 h-3.5" />
                        <span>បោះបង់</span>
                      </button>
                    )}
                  </div>

                  {videoAlert && (
                    <div
                      role="alert"
                      className={`rounded-xl px-3.5 py-2.5 text-xs font-medium border ${
                        videoAlert.type === 'success'
                          ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                          : 'bg-rose-50 border-rose-200 text-rose-800'
                      }`}
                    >
                      {videoAlert.message}
                    </div>
                  )}

                  <form onSubmit={handleSaveVideo} className="space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                      <div className="space-y-1">
                        <label className="block text-xs font-semibold text-slate-700">
                          ភាគ (Episode)
                        </label>
                        <input
                          type="number"
                          value={vidEpisode}
                          onChange={(e) => setVidEpisode(e.target.value)}
                          className="w-full min-h-[40px] rounded-xl bg-slate-50 border border-slate-300 focus:bg-white focus:border-[#9E0B32] focus:outline-none px-3 py-2 text-xs font-mono text-slate-900"
                        />
                      </div>
                      <div className="space-y-1 sm:col-span-2">
                        <label className="block text-xs font-semibold text-slate-700">
                          ចំណងជើងវីដេអូ *
                        </label>
                        <input
                          type="text"
                          value={vidTitleKm}
                          onChange={(e) => setVidTitleKm(e.target.value)}
                          required
                          className="w-full min-h-[40px] rounded-xl bg-slate-50 border border-slate-300 focus:bg-white focus:border-[#9E0B32] focus:outline-none px-3 py-2 text-xs text-slate-900"
                        />
                      </div>
                      <div className="space-y-1">
                        <label className="block text-xs font-semibold text-slate-700">
                          រយៈពេល (Duration)
                        </label>
                        <input
                          type="text"
                          value={vidDuration}
                          onChange={(e) => setVidDuration(e.target.value)}
                          className="w-full min-h-[40px] rounded-xl bg-slate-50 border border-slate-300 focus:bg-white focus:border-[#9E0B32] focus:outline-none px-3 py-2 text-xs text-slate-900"
                        />
                      </div>
                    </div>

                    <div className="space-y-1">
                      <label className="block text-xs font-semibold text-slate-700">
                        YouTube / Video URL *
                      </label>
                      <input
                        type="text"
                        value={vidUrl}
                        onChange={(e) => {
                          setVidUrl(e.target.value);
                          setVidUrlError(null);
                        }}
                        placeholder="https://www.youtube.com/watch?v=..."
                        required
                        className="w-full min-h-[40px] rounded-xl bg-slate-50 border border-slate-300 focus:bg-white focus:border-[#9E0B32] focus:outline-none px-3 py-2 text-xs font-mono text-slate-900"
                      />
                      {vidUrlError && (
                        <p className="text-xs text-rose-600">{vidUrlError}</p>
                      )}
                    </div>

                    <div className="space-y-1">
                      <label className="block text-xs font-semibold text-slate-700">
                        សង្ខេបខ្លឹមសារ (Summary)
                      </label>
                      <input
                        type="text"
                        value={vidSummaryKm}
                        onChange={(e) => setVidSummaryKm(e.target.value)}
                        className="w-full min-h-[40px] rounded-xl bg-slate-50 border border-slate-300 focus:bg-white focus:border-[#9E0B32] focus:outline-none px-3 py-2 text-xs text-slate-900"
                      />
                    </div>

                    <div className="flex justify-end">
                      <button
                        type="submit"
                        disabled={isSavingVideo}
                        className="min-h-[40px] px-4 py-2 rounded-xl bg-[#9E0B32] hover:bg-[#7F0827] text-white text-xs font-bold inline-flex items-center gap-2 transition-colors disabled:opacity-60"
                      >
                        {isSavingVideo ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                          <Save className="w-4 h-4" />
                        )}
                        <span>{editingVideoId ? 'កែប្រែវីដេអូ' : 'រក្សាទុកវីដេអូ'}</span>
                      </button>
                    </div>
                  </form>

                  <div className="divide-y divide-zinc-200 border-t border-zinc-200 pt-3">
                    {state.trainingVideos.map((vid) => (
                      <div
                        key={vid.id}
                        className="py-3 flex items-center justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-slate-900 truncate">
                            EP.{vid.episodeNumber} · {vid.titleKm}
                          </p>
                          <p className="text-[11px] text-slate-500 font-mono truncate mt-0.5">
                            {vid.durationLabel} • {vid.videoUrl}
                          </p>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleEditVideo(vid)}
                            className="p-2 rounded-lg border border-zinc-200 hover:bg-[#FDF2F4] text-[#9E0B32]"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={deletingVideoId === vid.id}
                            onClick={() => void handleDeleteVideo(vid.id)}
                            className="p-2 rounded-lg border border-rose-200 hover:bg-rose-50 text-rose-600 disabled:opacity-50"
                          >
                            {deletingVideoId === vid.id ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Trash2 className="w-3.5 h-3.5" />
                            )}
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </section>

                {/* Installation Checklist CMS */}
                <section className="rounded-2xl bg-white border border-zinc-200 shadow-sm p-5 sm:p-6 space-y-4">
                  <div className="flex items-center justify-between border-b border-zinc-200 pb-3">
                    <div className="flex items-center gap-2">
                      <ClipboardCheck className="w-5 h-5 text-[#9E0B32]" />
                      <h2 className="text-sm font-bold text-slate-900">
                        បញ្ជីត្រួតពិនិត្យស្តង់ដារដំឡើង (Checklist CMS)
                      </h2>
                    </div>
                    {editingCheckId && (
                      <button
                        type="button"
                        onClick={resetChecklistForm}
                        className="text-xs text-slate-500 hover:text-slate-900 inline-flex items-center gap-1"
                      >
                        <X className="w-3.5 h-3.5" />
                        <span>បោះបង់</span>
                      </button>
                    )}
                  </div>

                  <form onSubmit={handleSaveChecklist} className="space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <input
                        type="text"
                        value={checkTextKm}
                        onChange={(e) => setCheckTextKm(e.target.value)}
                        placeholder="ចំណុចត្រួតពិនិត្យ..."
                        required
                        className="w-full min-h-[40px] rounded-xl bg-slate-50 border border-slate-300 focus:bg-white focus:border-[#9E0B32] focus:outline-none px-3 py-2 text-xs text-slate-900"
                      />
                      <input
                        type="text"
                        value={checkSpecNote}
                        onChange={(e) => setCheckSpecNote(e.target.value)}
                        placeholder="កំណត់សម្គាល់បច្ចេកទេស..."
                        className="w-full min-h-[40px] rounded-xl bg-slate-50 border border-slate-300 focus:bg-white focus:border-[#9E0B32] focus:outline-none px-3 py-2 text-xs text-slate-900"
                      />
                    </div>
                    <div className="flex justify-end">
                      <button
                        type="submit"
                        disabled={isSavingChecklist}
                        className="min-h-[40px] px-4 py-2 rounded-xl bg-[#9E0B32] hover:bg-[#7F0827] text-white text-xs font-bold inline-flex items-center gap-2 transition-colors disabled:opacity-60"
                      >
                        {isSavingChecklist ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                          <Plus className="w-4 h-4" />
                        )}
                        <span>{editingCheckId ? 'កែប្រែចំណុច' : 'បន្ថែមចំណុច'}</span>
                      </button>
                    </div>
                  </form>

                  <div className="divide-y divide-zinc-200 border-t border-zinc-200 pt-3">
                    {state.checklistItems.map((item) => (
                      <div
                        key={item.id}
                        className="py-2.5 flex items-center justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-slate-900 truncate">
                            {item.textKm}
                          </p>
                          <p className="text-[11px] text-slate-500 truncate">
                            {item.specNote}
                          </p>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleEditChecklist(item)}
                            className="p-2 rounded-lg border border-zinc-200 hover:bg-[#FDF2F4] text-[#9E0B32]"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void onDeleteChecklistItem(item.id)}
                            className="p-2 rounded-lg border border-rose-200 hover:bg-rose-50 text-rose-600"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </section>
              </div>
            )}

            {/* TAB 4.5: USER REGISTRATION APPROVALS */}
            {activeTab === 'user_approvals' && (
              <AdminUserApprovals
                authToken={authToken}
                onRegistrationReviewed={onRefreshData}
              />
            )}

            {/* TAB 5: TECHNICIANS */}
            {activeTab === 'technicians' && (
              <div className="space-y-6">
                {techAlert && (
                  <div
                    role="alert"
                    className={`rounded-xl px-4 py-3 text-xs font-medium border ${
                      techAlert.type === 'success'
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                        : 'bg-rose-50 border-rose-200 text-rose-800'
                    }`}
                  >
                    {techAlert.message}
                  </div>
                )}

                {/* Pending Approval Queue */}
                {pendingTechnicians.length > 0 && (
                  <section className="rounded-2xl bg-white border border-amber-300 shadow-sm p-5 sm:p-6 space-y-4">
                    <div className="flex items-center gap-2">
                      <Clock className="w-5 h-5 text-amber-600" />
                      <h2 className="text-sm font-bold text-slate-900">
                        សំណើចុះឈ្មោះជាងថ្មីរង់ចាំអនុម័ត ({pendingTechnicians.length})
                      </h2>
                    </div>

                    <div className="divide-y divide-zinc-200">
                      {pendingTechnicians.map((tech) => (
                        <div
                          key={tech.id}
                          className="py-3 flex flex-wrap items-center justify-between gap-3"
                        >
                          <div>
                            <p className="text-xs font-bold text-slate-900">
                              {tech.displayName}
                            </p>
                            <p className="text-[11px] text-slate-500 font-mono">
                              {tech.phone}
                              {tech.username ? ` • @${tech.username}` : ''}
                            </p>
                          </div>

                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              disabled={updatingApprovalId === tech.id}
                              onClick={() =>
                                void handleTechnicianApproval(tech, 'approved')
                              }
                              className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1 disabled:opacity-50"
                            >
                              <UserCheck className="w-3.5 h-3.5" />
                              <span>អនុម័ត (Approve)</span>
                            </button>
                            <button
                              type="button"
                              disabled={updatingApprovalId === tech.id}
                              onClick={() =>
                                void handleTechnicianApproval(tech, 'rejected')
                              }
                              className="px-3 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700 text-xs font-bold inline-flex items-center gap-1 disabled:opacity-50"
                            >
                              <XCircle className="w-3.5 h-3.5" />
                              <span>បដិសេធ</span>
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </section>
                )}

                {/* Technicians Directory */}
                <section className="rounded-2xl bg-white border border-zinc-200 shadow-sm p-5 sm:p-6 space-y-5">
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-200 pb-4">
                    <div>
                      <h2 className="text-sm sm:text-base font-bold text-slate-900">
                        គណនីជាងបច្ចេកទេស ({filteredTechnicians.length})
                      </h2>
                      <p className="text-xs text-slate-500 mt-0.5">
                        ពិនិត្យព័ត៌មានលម្អិត កែប្រែពិន្ទុ កំណត់លេខសម្ងាត់ថ្មី និងគ្រប់គ្រងស្ថានភាពគណនី
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={isLoadingTechnicians}
                        onClick={() => void fetchAuthoritativeTechnicians()}
                        title="ផ្ទុកទិន្នន័យជាងឡើងវិញ"
                        className="min-h-[38px] px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 border border-slate-200 text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
                      >
                        <RefreshCw
                          className={`w-3.5 h-3.5 ${
                            isLoadingTechnicians ? 'animate-spin' : ''
                          }`}
                        />
                        <span className="hidden sm:inline">ធ្វើបច្ចុប្បន្នភាព</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setShowAddTechForm((prev) => !prev)}
                        className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-[#A51438] hover:bg-[#8A0D2B] text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors"
                      >
                        <UserPlus className="w-3.5 h-3.5" />
                        <span>បន្ថែមជាង</span>
                      </button>
                    </div>
                  </div>

                  {/* Search & Status Filter Bar */}
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="relative flex-1 min-w-[230px] max-w-md">
                      <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={techSearch}
                        onChange={(e) => setTechSearch(e.target.value)}
                        placeholder="ស្វែងរកឈ្មោះ, លេខទូរស័ព្ទ, LGM..., ទីតាំង, @username..."
                        className="w-full min-h-[40px] rounded-xl bg-slate-50 border border-slate-300 focus:bg-white focus:border-[#A51438] focus:outline-none pl-10 pr-3 py-1.5 text-xs text-slate-900"
                      />
                    </div>

                    <div className="flex items-center gap-1.5 bg-slate-100 p-1 rounded-xl border border-zinc-200">
                      <button
                        type="button"
                        onClick={() => setTechStatusFilter('all')}
                        className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                          techStatusFilter === 'all'
                            ? 'bg-[#A51438] text-white shadow-xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        ទាំងអស់ ({technicianCounts.all})
                      </button>
                      <button
                        type="button"
                        onClick={() => setTechStatusFilter('active')}
                        className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                          techStatusFilter === 'active'
                            ? 'bg-[#A51438] text-white shadow-xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        Active ({technicianCounts.active})
                      </button>
                      <button
                        type="button"
                        onClick={() => setTechStatusFilter('suspended')}
                        className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                          techStatusFilter === 'suspended'
                            ? 'bg-[#A51438] text-white shadow-xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        Suspended ({technicianCounts.suspended})
                      </button>
                    </div>
                  </div>

                  {showAddTechForm && (
                    <form
                      onSubmit={handleCreateTechnicianSubmit}
                      className="rounded-2xl bg-[#f5f5f7] border border-zinc-200 p-4 space-y-3.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                          <UserPlus className="w-4 h-4 text-[#A51438]" />
                          <span>បង្កើតគណនីជាងបច្ចេកទេសថ្មី</span>
                        </p>
                        <button
                          type="button"
                          onClick={() => setShowAddTechForm(false)}
                          className="text-xs text-slate-500 hover:text-slate-800"
                        >
                          បិទ
                        </button>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <input
                          type="text"
                          value={newTechName}
                          onChange={(e) => setNewTechName(e.target.value)}
                          placeholder="ឈ្មោះពេញជាង *"
                          required
                          className="w-full min-h-[38px] rounded-xl bg-white border border-slate-300 focus:border-[#A51438] focus:outline-none px-3 py-1.5 text-xs text-slate-900"
                        />
                        <input
                          type="text"
                          value={newTechPhone}
                          onChange={(e) => setNewTechPhone(e.target.value)}
                          placeholder="លេខទូរស័ព្ទ *"
                          required
                          className="w-full min-h-[38px] rounded-xl bg-white border border-slate-300 focus:border-[#A51438] focus:outline-none px-3 py-1.5 text-xs font-mono text-slate-900"
                        />
                        <input
                          type="text"
                          value={newTechDepartment}
                          onChange={(e) => setNewTechDepartment(e.target.value)}
                          placeholder="ទីតាំងហាង (Location)"
                          className="w-full min-h-[38px] rounded-xl bg-white border border-slate-300 focus:border-[#A51438] focus:outline-none px-3 py-1.5 text-xs text-slate-900"
                        />
                        <input
                          type="text"
                          value={newTechUsername}
                          onChange={(e) => setNewTechUsername(e.target.value)}
                          placeholder="ឈ្មោះគណនេយ្យ (@username)"
                          className="w-full min-h-[38px] rounded-xl bg-white border border-slate-300 focus:border-[#A51438] focus:outline-none px-3 py-1.5 text-xs text-slate-900"
                        />
                        <input
                          type="email"
                          value={newTechEmail}
                          onChange={(e) => setNewTechEmail(e.target.value)}
                          placeholder="អ៊ីមែល (Email)"
                          className="w-full min-h-[38px] rounded-xl bg-white border border-slate-300 focus:border-[#A51438] focus:outline-none px-3 py-1.5 text-xs text-slate-900"
                        />
                        <input
                          type="password"
                          value={newTechPassword}
                          onChange={(e) => setNewTechPassword(e.target.value)}
                          placeholder="លេខសម្ងាត់ដំបូង (Optional, 8+)"
                          minLength={8}
                          className="w-full min-h-[38px] rounded-xl bg-white border border-slate-300 focus:border-[#A51438] focus:outline-none px-3 py-1.5 text-xs text-slate-900"
                        />
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="flex items-center gap-2">
                          <select
                            value={newTechTier}
                            onChange={(e) =>
                              setNewTechTier(e.target.value as TechnicianTier)
                            }
                            className="min-h-[38px] rounded-xl bg-white border border-slate-300 px-3 py-1.5 text-xs text-slate-900"
                          >
                            <option value="Silver">Silver</option>
                            <option value="Gold">Gold</option>
                            <option value="VIP">VIP</option>
                          </select>
                          <input
                            type="number"
                            step="any"
                            min="0"
                            value={newTechPoints}
                            onChange={(e) => setNewTechPoints(e.target.value)}
                            placeholder="ពិន្ទុដំបូង"
                            className="w-28 min-h-[38px] rounded-xl bg-white border border-slate-300 px-3 py-1.5 text-xs font-mono text-slate-900"
                          />
                        </div>

                        <button
                          type="submit"
                          disabled={isCreatingTech}
                          className="min-h-[38px] px-4 py-1.5 rounded-xl bg-[#A51438] hover:bg-[#8A0D2B] text-white text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-50"
                        >
                          {isCreatingTech && (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          )}
                          <span>រក្សាទុកគណនីជាង</span>
                        </button>
                      </div>
                    </form>
                  )}

                  {filteredTechnicians.length === 0 ? (
                    <div className="rounded-2xl border border-dashed border-zinc-300 bg-slate-50/70 py-10 px-4 text-center space-y-1.5">
                      <Users className="w-7 h-7 text-slate-400 mx-auto" />
                      <p className="text-xs font-bold text-slate-700">
                        មិនមានគណនីជាងបច្ចេកទេសត្រូវនឹងការស្វែងរកទេ
                      </p>
                      <p className="text-[11px] text-slate-500">
                        សូមសាកល្បងស្វែងរកពាក្យគន្លឹះផ្សេង ឬផ្លាស់ប្តូរតម្រងស្ថានភាព។
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {filteredTechnicians.map((tech) => {
                        const draftPts =
                          pointsDrafts[tech.id] ?? String(tech.points);
                        const memberId = formatTechnicianMemberId(tech);
                        const displayEmail = formatDisplayEmail(tech.email);
                        const passwordUpdatedLabel = formatPasswordLastUpdated(
                          tech.passwordUpdatedAt
                        );
                        const isSuspended = tech.status === 'suspended';
                        const showPhoto = Boolean(
                          tech.photoUrl && !failedTechAvatarUrls[tech.photoUrl]
                        );

                        return (
                          <div
                            key={tech.id}
                            onClick={() => setManagingTechnician(tech)}
                            role="button"
                            tabIndex={0}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                setManagingTechnician(tech);
                              }
                            }}
                            className="group rounded-2xl bg-white hover:bg-[#FFF9FA] border border-zinc-200 hover:border-[#E8B4C1] p-4 transition-all cursor-pointer shadow-2xs"
                          >
                            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                              {/* Left: Avatar + Identity + Details Grid */}
                              <div className="flex items-start gap-3.5 min-w-0 flex-1">
                                <div className="w-11 h-11 rounded-2xl bg-[#FDF2F4] border border-[#F3C6D0] overflow-hidden flex items-center justify-center shrink-0">
                                  {showPhoto ? (
                                    /* eslint-disable-next-line @next/next/no-img-element */
                                    <img
                                      src={tech.photoUrl}
                                      alt={tech.displayName}
                                      className="w-full h-full object-cover"
                                      onError={() => {
                                        if (tech.photoUrl) {
                                          setFailedTechAvatarUrls((prev) => ({
                                            ...prev,
                                            [tech.photoUrl!]: true,
                                          }));
                                        }
                                      }}
                                    />
                                  ) : (
                                    <span className="text-sm font-extrabold text-[#A51438]">
                                      {getTechnicianInitial(tech.displayName)}
                                    </span>
                                  )}
                                </div>

                                <div className="min-w-0 flex-1 space-y-2">
                                  <div className="flex flex-wrap items-center gap-2">
                                    <p className="text-sm font-bold text-slate-900 truncate">
                                      {tech.displayName}
                                    </p>
                                    <span className="px-2 py-0.5 rounded-md bg-slate-900 text-white text-[10px] font-mono font-bold tracking-wide">
                                      {memberId}
                                    </span>
                                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#FDF2F4] border border-[#F3C6D0] text-[10px] font-bold text-[#A51438]">
                                      <Award className="w-3 h-3" />
                                      {tech.tierName}
                                    </span>
                                    <span
                                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[10px] font-bold ${
                                        isSuspended
                                          ? 'bg-rose-50 border-rose-200 text-rose-700'
                                          : 'bg-emerald-50 border-emerald-200 text-emerald-700'
                                      }`}
                                    >
                                      {isSuspended ? 'Suspended' : 'Active'}
                                    </span>
                                  </div>

                                  <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-x-4 gap-y-1.5 text-[11px] text-slate-600">
                                    <div className="flex items-center gap-1.5 min-w-0">
                                      <Phone className="w-3.5 h-3.5 text-[#A51438] shrink-0" />
                                      <span className="text-slate-400 shrink-0">
                                        លេខទូរស័ព្ទ:
                                      </span>
                                      <span className="font-mono font-semibold text-slate-800 truncate">
                                        {tech.phone || '—'}
                                      </span>
                                    </div>

                                    <div className="flex items-center gap-1.5 min-w-0">
                                      <MapPin className="w-3.5 h-3.5 text-[#A51438] shrink-0" />
                                      <span className="text-slate-400 shrink-0">
                                        ទីតាំងហាង:
                                      </span>
                                      <span className="font-medium text-slate-800 truncate">
                                        {tech.department || 'មិនទាន់កំណត់'}
                                      </span>
                                    </div>

                                    <div className="flex items-center gap-1.5 min-w-0">
                                      <Send className="w-3.5 h-3.5 text-[#A51438] shrink-0" />
                                      <span className="text-slate-400 shrink-0">
                                        ឈ្មោះគណនេយ្យ:
                                      </span>
                                      <span className="font-medium text-slate-800 truncate">
                                        {tech.username ? `@${tech.username}` : '—'}
                                      </span>
                                    </div>

                                    <div className="flex items-center gap-1.5 min-w-0">
                                      <Mail className="w-3.5 h-3.5 text-[#A51438] shrink-0" />
                                      <span className="text-slate-400 shrink-0">
                                        អ៊ីមែល:
                                      </span>
                                      <span className="font-medium text-slate-800 truncate">
                                        {displayEmail || '—'}
                                      </span>
                                    </div>

                                    <div className="flex items-center gap-1.5 min-w-0">
                                      <Lock className="w-3.5 h-3.5 text-[#A51438] shrink-0" />
                                      <span className="text-slate-400 shrink-0">
                                        Password (last update):
                                      </span>
                                      <span className="font-medium text-slate-800 truncate">
                                        {passwordUpdatedLabel}
                                      </span>
                                    </div>

                                    <div className="flex items-center gap-1.5 min-w-0">
                                      <Wrench className="w-3.5 h-3.5 text-[#A51438] shrink-0" />
                                      <span className="text-slate-400 shrink-0">
                                        តម្លើង / ប្តូររង្វាន់:
                                      </span>
                                      <span className="font-mono font-semibold text-slate-800 truncate">
                                        {tech.totalInstallations} គ្រឿង •{' '}
                                        {tech.totalRedeemed} រង្វាន់
                                      </span>
                                    </div>
                                  </div>
                                </div>
                              </div>

                              {/* Right: Points Quick Edit + Manage Action */}
                              <div
                                className="flex flex-wrap items-center gap-2 shrink-0 pt-2 lg:pt-0 border-t lg:border-t-0 border-zinc-100"
                                onClick={(e) => e.stopPropagation()}
                              >
                                <div className="flex items-center gap-1.5 bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-1">
                                  <span className="text-[10px] font-semibold text-slate-500">
                                    ពិន្ទុ:
                                  </span>
                                  <input
                                    type="number"
                                    step="any"
                                    min="0"
                                    value={draftPts}
                                    onChange={(e) =>
                                      setPointsDrafts((prev) => ({
                                        ...prev,
                                        [tech.id]: e.target.value,
                                      }))
                                    }
                                    className="w-20 min-h-[30px] rounded-lg bg-white border border-slate-300 focus:border-[#A51438] focus:outline-none px-2 py-0.5 text-xs font-mono font-bold text-slate-900"
                                  />
                                  <button
                                    type="button"
                                    onClick={async () => {
                                      const nextPoints = parsePointsValue(draftPts, 0);
                                      const res = await onUpdateTechnician(tech.id, {
                                        points: nextPoints,
                                      });
                                      if (res.success) {
                                        setLiveTechniciansSnapshot((prev) =>
                                          prev
                                            ? prev.map((item) =>
                                                item.id === tech.id
                                                  ? { ...item, points: nextPoints }
                                                  : item
                                              )
                                            : prev
                                        );
                                      }
                                    }}
                                    onDoubleClick={() => scrollMainViewToTop()}
                                    className="touch-manipulation min-h-[30px] px-2.5 py-1 rounded-lg bg-[#FDF2F4] hover:bg-[#FCE7EC] border border-[#F3C6D0] text-[11px] font-bold text-[#A51438]"
                                  >
                                    រក្សាទុក
                                  </button>
                                </div>

                                <button
                                  type="button"
                                  onClick={() => setManagingTechnician(tech)}
                                  className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-[#A51438] hover:bg-[#8A0D2B] text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors shadow-2xs"
                                >
                                  <Settings2 className="w-3.5 h-3.5" />
                                  <span>គ្រប់គ្រង</span>
                                </button>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </section>
              </div>
            )}
          </main>
        </div>
      </div>

      {/* View Promotion Details Modal */}
      {viewingPromotion && (() => {
        const modalStatus: PromotionStatus =
          computeEffectivePromotionStatus(viewingPromotion);
        const modalSummary =
          viewingPromotion.summaryKm ||
          buildPromotionSummaryKm(
            viewingPromotion.modelCodes,
            viewingPromotion.bonusPoints,
            viewingPromotion.multiplierBadgeKm
          );

        return (
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="promo-detail-modal-title"
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-zinc-950/60 backdrop-blur-xs"
            onClick={() => setViewingPromotion(null)}
          >
            <div
              className="w-full max-w-lg rounded-2xl bg-white border border-zinc-200 shadow-2xl overflow-hidden"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="px-5 py-4 border-b border-zinc-200 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-9 h-9 rounded-xl bg-[#FDF2F4] border border-[#F3C6D0] flex items-center justify-center shrink-0">
                    <Sparkles className="w-4 h-4 text-[#9E0B32]" />
                  </div>
                  <div className="min-w-0">
                    <h3
                      id="promo-detail-modal-title"
                      className="text-sm font-bold text-slate-900 truncate"
                    >
                      ព័ត៌មានលម្អិតប្រូម៉ូសិន (Promotion Details)
                    </h3>
                    <p className="text-[11px] text-slate-500 truncate">
                      {viewingPromotion.badgeKm || 'Promotion'}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setViewingPromotion(null)}
                  aria-label="Close modal"
                  className="w-8 h-8 rounded-lg border border-zinc-200 hover:bg-slate-50 text-slate-500 hover:text-slate-900 flex items-center justify-center transition-colors shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-5 space-y-4 max-h-[75vh] overflow-y-auto">
                <div className="flex flex-wrap items-center gap-2">
                  {modalStatus === 'active' ? (
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-emerald-50 border border-emerald-200 text-xs font-bold text-emerald-700">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>សកម្ម (Active)</span>
                    </span>
                  ) : modalStatus === 'scheduled' ? (
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-amber-50 border border-amber-200 text-xs font-bold text-amber-800">
                      <Clock className="w-3.5 h-3.5" />
                      <span>កំណត់ពេល (Scheduled)</span>
                    </span>
                  ) : modalStatus === 'ended' ? (
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-rose-50 border border-rose-200 text-xs font-bold text-rose-700">
                      <PowerOff className="w-3.5 h-3.5" />
                      <span>បានបញ្ចប់មុន (Ended Early)</span>
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-zinc-100 border border-zinc-200 text-xs font-bold text-zinc-600">
                      <XCircle className="w-3.5 h-3.5" />
                      <span>ផុតកំណត់ (Expired)</span>
                    </span>
                  )}

                  <span className="px-2.5 py-1 rounded-md bg-[#FDF2F4] border border-[#F3C6D0] text-xs font-bold text-[#9E0B32] font-mono">
                    +{formatPointsValue(viewingPromotion.bonusPoints)} Pts
                  </span>

                  {viewingPromotion.multiplierBadgeKm && (
                    <span className="bayon-regular text-sm text-slate-600">
                      ({viewingPromotion.multiplierBadgeKm})
                    </span>
                  )}
                </div>

                <div className="rounded-xl bg-[#FDF2F4] border border-[#F3C6D0] p-3.5 space-y-1">
                  <p className="text-[11px] font-bold text-[#9E0B32]">
                    សេចក្តីសង្ខេប (Summary)
                  </p>
                  <p className="text-xs sm:text-sm font-bold text-slate-900">
                    {modalSummary}
                  </p>
                  {viewingPromotion.titleKm &&
                    viewingPromotion.titleKm !== modalSummary && (
                      <p className="text-xs font-semibold text-slate-700 pt-1">
                        {viewingPromotion.titleKm}
                      </p>
                    )}
                  {viewingPromotion.subtitleKm && (
                    <p className="text-xs text-slate-600">
                      {viewingPromotion.subtitleKm}
                    </p>
                  )}
                </div>

                <div className="rounded-xl border border-zinc-200 divide-y divide-zinc-200 text-xs">
                  <div className="p-3 flex items-center justify-between gap-2">
                    <span className="text-slate-500 inline-flex items-center gap-1.5">
                      <Calendar className="w-3.5 h-3.5 text-[#9E0B32]" />
                      <span>ចាប់ផ្តើម (Start)</span>
                    </span>
                    <span className="font-mono font-semibold text-slate-900">
                      {formatPhnomPenhDateTime(viewingPromotion.startDate)}
                    </span>
                  </div>
                  <div className="p-3 flex items-center justify-between gap-2">
                    <span className="text-slate-500 inline-flex items-center gap-1.5">
                      <Calendar className="w-3.5 h-3.5 text-[#9E0B32]" />
                      <span>បញ្ចប់ (End)</span>
                    </span>
                    <span className="font-mono font-semibold text-slate-900">
                      {formatPhnomPenhDateTime(viewingPromotion.endDate)}
                    </span>
                  </div>
                  {viewingPromotion.endedAt && (
                    <div className="p-3 flex items-center justify-between gap-2">
                      <span className="text-slate-500">បញ្ចប់មុននៅ (Ended At)</span>
                      <span className="font-mono font-semibold text-rose-700">
                        {formatPhnomPenhDateTime(viewingPromotion.endedAt)}
                      </span>
                    </div>
                  )}
                  {viewingPromotion.createdBy && (
                    <div className="p-3 flex items-center justify-between gap-2">
                      <span className="text-slate-500">បង្កើតដោយ (Created By)</span>
                      <span className="font-semibold text-slate-900">
                        {viewingPromotion.createdBy}
                      </span>
                    </div>
                  )}
                </div>

                <div className="space-y-2">
                  <p className="text-xs font-bold text-slate-700">
                    ម៉ូដែលដែលបានអនុវត្ត ({viewingPromotion.modelCodes.length})
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {viewingPromotion.modelCodes.map((code) => (
                      <span
                        key={code}
                        className="px-2.5 py-1 rounded-lg bg-slate-100 border border-slate-200 text-xs font-mono font-semibold text-slate-900"
                      >
                        {code}
                      </span>
                    ))}
                  </div>
                </div>
              </div>

              <div className="px-5 py-3.5 border-t border-zinc-200 flex items-center justify-end gap-2 bg-slate-50">
                <button
                  type="button"
                  onClick={() => {
                    const target = viewingPromotion;
                    setViewingPromotion(null);
                    handleEditPromotion(target);
                  }}
                  className="min-h-[38px] px-3.5 py-1.5 rounded-xl border border-[#F3C6D0] bg-white hover:bg-[#FDF2F4] text-[#9E0B32] text-xs font-bold inline-flex items-center gap-1.5 transition-colors"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                  <span>កែប្រែប្រូម៉ូសិន</span>
                </button>
                <button
                  type="button"
                  onClick={() => setViewingPromotion(null)}
                  className="min-h-[38px] px-4 py-1.5 rounded-xl bg-[#9E0B32] hover:bg-[#7F0827] text-white text-xs font-bold transition-colors"
                >
                  បិទ
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Technician Detail & Manage Modal */}
      {managingTechnician && (
        <AdminTechnicianManageModal
          key={managingTechnician.id}
          technician={managingTechnician}
          authToken={authToken}
          onClose={() => setManagingTechnician(null)}
          onTechnicianUpdated={async (updated) => {
            if (updated) {
              setManagingTechnician(updated);
              setLiveTechniciansSnapshot((prev) =>
                prev
                  ? prev.map((item) => (item.id === updated.id ? updated : item))
                  : prev
              );
              setPointsDrafts((prev) => ({
                ...prev,
                [updated.id]: String(updated.points),
              }));
            }
            await fetchAuthoritativeTechnicians();
            await onRefreshData();
          }}
          onTechnicianDeleted={async (techId, action, updated) => {
            if (action === 'deleted') {
              setLiveTechniciansSnapshot((prev) =>
                prev ? prev.filter((item) => item.id !== techId) : prev
              );
              setTechAlert({
                type: 'success',
                message: 'បានលុបគណនីជាងបច្ចេកទេសចេញពីប្រព័ន្ធដោយជោគជ័យ!',
              });
            } else {
              if (updated) {
                setLiveTechniciansSnapshot((prev) =>
                  prev
                    ? prev.map((item) => (item.id === techId ? updated : item))
                    : prev
                );
              }
              setTechAlert({
                type: 'success',
                message: 'បានបិទដំណើរការគណនីជាងបច្ចេកទេស (Deactivated) រួចរាល់!',
              });
            }
            setManagingTechnician(null);
            await fetchAuthoritativeTechnicians();
            await onRefreshData();
          }}
        />
      )}
    </div>
  );
}