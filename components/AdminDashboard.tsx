'use client';

import { useMemo, useRef, useState } from 'react';
import {
  AirVent,
  AlertCircle,
  AlertTriangle,
  Award,
  Camera,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Edit3,
  FileSpreadsheet,
  Gift,
  ImagePlus,
  LayoutDashboard,
  Loader2,
  LogOut,
  Plus,
  RefreshCw,
  Save,
  Search,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Trash2,
  Upload,
  UserCheck,
  UserPlus,
  Users,
  Video,
  X,
  XCircle,
} from 'lucide-react';
import Image from 'next/image';
import AdminSubmissionReview from '@/components/AdminSubmissionReview';
import AdminUserApprovals from '@/components/AdminUserApprovals';
import {
  importSerialsFromExcelFile,
  uploadRewardImageToSupabase,
  type MutationResult,
} from '@/lib/supabaseClient';
import { parseSafeVideoUrl } from '@/lib/videoUtils';
import type {
  AdminTabId,
  AuthSession,
  ChecklistItem,
  ClubState,
  InstallationStatus,
  PromoBannerConfig,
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
  onUpdatePromoBanner: (banner: PromoBannerConfig) => Promise<MutationResult>;
  onUpsertRacModel: (
    model: Omit<RacModel, 'id'> & { id?: string | null }
  ) => Promise<MutationResult>;
  onDeleteRacModel: (modelId: string) => Promise<MutationResult>;
  onUpdateInstallationStatus: (
    installationId: string,
    status: InstallationStatus,
    rejectionReason?: string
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
    username?: string;
    tierName: TechnicianTier;
    initialPoints?: number;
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
    id: 'verifications',
    labelKm: 'ផ្ទៀងផ្ទាត់រូបភាព',
    labelEn: 'Submission Verification',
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
  onUpdatePromoBanner,
  onUpsertRacModel,
  onDeleteRacModel,
  onUpdateInstallationStatus,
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

  // --- Tab 1: Promo Banner Form State ---
  const [promoDraft, setPromoDraft] = useState<PromoBannerConfig | null>(null);
  const promoForm = promoDraft ?? state.promoBanner;
  const setPromoForm = (next: PromoBannerConfig) => setPromoDraft(next);
  const [isSavingPromo, setIsSavingPromo] = useState(false);

  // --- Tab 2: RAC Models, Excel Bulk Import & Serials State ---
  const [editingModelId, setEditingModelId] = useState<string | null>(null);
  const [modelCode, setModelCode] = useState('');
  const [modelName, setModelName] = useState('');
  const [modelSeries, setModelSeries] = useState('VM Series');
  const [modelCapacity, setModelCapacity] = useState('1.0 HP');
  const [modelBasePts, setModelBasePts] = useState('150');
  const [modelBonusPts, setModelBonusPts] = useState('150');
  const [modelPrefix, setModelPrefix] = useState('LG-VM');
  const [serialQuery, setSerialQuery] = useState('');
  const [isSavingModel, setIsSavingModel] = useState(false);

  const excelFileInputRef = useRef<HTMLInputElement | null>(null);
  const [isImportingExcel, setIsImportingExcel] = useState(false);
  const [excelAlert, setExcelAlert] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  // --- Tab 3: Rewards & Redemptions State ---
  const [editingRewardId, setEditingRewardId] = useState<string | null>(null);
  const [rewTitleKm, setRewTitleKm] = useState('');
  const [rewDescKm, setRewDescKm] = useState('');
  const [rewPoints, setRewPoints] = useState('300');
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
  const [pointsDrafts, setPointsDrafts] = useState<Record<string, string>>({});
  const [showAddTechForm, setShowAddTechForm] = useState(false);
  const [newTechName, setNewTechName] = useState('');
  const [newTechPhone, setNewTechPhone] = useState('');
  const [newTechUsername, setNewTechUsername] = useState('');
  const [newTechTier, setNewTechTier] = useState<TechnicianTier>('Silver');
  const [newTechPoints, setNewTechPoints] = useState('0');
  const [isCreatingTech, setIsCreatingTech] = useState(false);
  const [updatingApprovalId, setUpdatingApprovalId] = useState<string | null>(null);
  const [techAlert, setTechAlert] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  const handleSelectAdminTab = (nextTab: AdminTabId) => {
    setActiveTab(nextTab);
    void onRefreshData();
  };

  const pendingRedemptionsCount = useMemo(
    () => state.redemptions.filter((r) => r.status === 'pending').length,
    [state.redemptions]
  );
  const pendingInstallationsCount = useMemo(
    () => state.installations.filter((i) => i.status === 'pending').length,
    [state.installations]
  );
  const verifiedInstallsCount = useMemo(
    () =>
      state.installations.filter(
        (i) => i.status === 'verified' || i.status === 'successed'
      ).length,
    [state.installations]
  );
  const pendingTechnicians = useMemo(
    () => state.technicians.filter((t) => t.status === 'pending'),
    [state.technicians]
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

  const filteredTechnicians = useMemo(() => {
    const q = techSearch.trim().toLowerCase();
    const list = state.technicians.filter((t) => t.status !== 'pending');
    if (!q) return list;
    return list.filter(
      (t) =>
        t.displayName.toLowerCase().includes(q) ||
        t.phone.toLowerCase().includes(q) ||
        t.tierName.toLowerCase().includes(q)
    );
  }, [state.technicians, techSearch]);

  // --- Handlers: Tab 1 ---
  const handleSavePromo = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSavingPromo(true);
    const res = await onUpdatePromoBanner({
      id: promoForm.id,
      badgeKm: promoForm.badgeKm.trim(),
      titleKm: promoForm.titleKm.trim(),
      subtitleKm: promoForm.subtitleKm.trim(),
      dateRangeKm: promoForm.dateRangeKm.trim(),
      multiplierBadgeKm: promoForm.multiplierBadgeKm.trim(),
    });
    setIsSavingPromo(false);
    if (res.success) {
      setPromoDraft(null);
    }
  };

  // --- Handlers: Tab 2 ---
  const resetModelForm = () => {
    setEditingModelId(null);
    setModelCode('');
    setModelName('');
    setModelSeries('VM Series');
    setModelCapacity('1.0 HP');
    setModelBasePts('150');
    setModelBonusPts('150');
    setModelPrefix('LG-VM');
  };

  const handleEditModel = (model: RacModel) => {
    setEditingModelId(model.id);
    setModelCode(model.code);
    setModelName(model.name);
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

    const basePoints = Math.max(0, Math.min(10000, Number(modelBasePts) || 0));
    const bonusPoints = Math.max(0, Math.min(10000, Number(modelBonusPts) || 0));

    setIsSavingModel(true);
    const res = await onUpsertRacModel({
      id: editingModelId,
      code: cleanCode,
      name: cleanName,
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
    setIsImportingExcel(true);
    const res = await importSerialsFromExcelFile(file);
    setIsImportingExcel(false);

    if (!res.success) {
      setExcelAlert({
        type: 'error',
        message: res.error ?? 'មិនអាច Import ឯកសារ Excel បានទេ។',
      });
      return;
    }

    setExcelAlert({
      type: 'success',
      message: `Import ជោគជ័យ! បានបញ្ចូល ${res.importedModels ?? 0} ម៉ូដែល និង ${res.importedSerials ?? 0} លេខស៊េរីចូល Supabase រួចរាល់។`,
    });
    void onRefreshData();
  };

  // --- Handlers: Tab 3 ---
  const resetRewardForm = () => {
    setEditingRewardId(null);
    setRewTitleKm('');
    setRewDescKm('');
    setRewPoints('300');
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

    const res = await onUpsertReward({
      id: editingRewardId,
      titleKm: rewTitleKm.trim(),
      titleEn: existing?.titleEn ?? rewTitleKm.trim(),
      descriptionKm: rewDescKm.trim() || 'រង្វាន់ផ្លូវការ LG Master Installation Club',
      pointsCost: Math.max(10, Math.min(100000, Number(rewPoints) || 100)),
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

    setIsCreatingTech(true);
    const res = await onCreateTechnician({
      displayName: cleanName,
      phone: cleanPhone,
      username: newTechUsername.trim() || undefined,
      tierName: newTechTier,
      initialPoints: Math.max(0, Number(newTechPoints) || 0),
    });
    setIsCreatingTech(false);

    if (!res.success) {
      setTechAlert({
        type: 'error',
        message: res.error ?? 'មិនអាចបន្ថែមគណនីជាងថ្មីបានទេ។',
      });
      return;
    }

    setTechAlert({
      type: 'success',
      message: `បានបន្ថែមគណនីជាង "${cleanName}" ទៅក្នុង Supabase ដោយជោគជ័យ!`,
    });
    setNewTechName('');
    setNewTechPhone('');
    setNewTechUsername('');
    setNewTechTier('Silver');
    setNewTechPoints('0');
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

    setTechAlert({
      type: 'success',
      message:
        nextStatus === 'approved'
          ? `បានអនុម័តគណនីជាង "${technician.displayName}" រួចរាល់!`
          : `បានបដិសេធសំណើរបស់ "${technician.displayName}" រួចរាល់។`,
    });
  };

  return (
    <div className="min-h-screen bg-[#f4f7fa] text-slate-900">
      {/* Top Admin Bar */}
      <header className="sticky top-0 z-30 bg-white border-b border-[#d5e0ec] shadow-2xs">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[#2b5278] flex items-center justify-center shrink-0 shadow-xs">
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
              className="min-h-[40px] px-3 py-2 rounded-xl bg-white hover:bg-[#e8eff5] border border-[#b8c7d9] text-xs font-semibold text-[#2b5278] inline-flex items-center gap-1.5 whitespace-nowrap transition-colors disabled:opacity-60 shadow-2xs"
            >
              <RefreshCw
                className={`w-4 h-4 text-[#2b5278] shrink-0 ${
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
              className="min-h-[40px] px-3 py-2 rounded-xl bg-[#e8eff5] hover:bg-[#dce6f0] border border-[#b8c7d9] text-xs font-bold text-[#1e293b] inline-flex items-center gap-1.5 whitespace-nowrap transition-colors shadow-2xs"
            >
              <Smartphone className="w-4 h-4 text-[#2b5278] shrink-0" />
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
          <div className="rounded-2xl bg-white border border-[#d5e0ec] shadow-sm p-4">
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
          <div className="rounded-2xl bg-white border border-[#d5e0ec] shadow-sm p-4">
            <p className="text-xs font-medium text-slate-500">ដំឡើងផ្ទៀងផ្ទាត់រួច (Verified)</p>
            <p className="mt-2 text-2xl font-bold text-emerald-700 font-mono tabular-nums">
              {verifiedInstallsCount}
            </p>
          </div>
          <div className="rounded-2xl bg-white border border-[#d5e0ec] shadow-sm p-4">
            <p className="text-xs font-medium text-slate-500">សំណើរង្វាន់រង់ចាំ (Pending)</p>
            <p className="mt-2 text-2xl font-bold text-[#2b5278] font-mono tabular-nums">
              {pendingRedemptionsCount}
            </p>
          </div>
          <div className="rounded-2xl bg-white border border-[#d5e0ec] shadow-sm p-4">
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
                  : tab.id === 'verifications'
                    ? pendingInstallationsCount
                    : 0;

            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => handleSelectAdminTab(tab.id)}
                className={`min-h-[42px] px-3.5 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-2 whitespace-nowrap shrink-0 border transition-colors ${
                  active
                    ? 'bg-[#2b5278] border-[#2b5278] text-white shadow-sm'
                    : 'bg-white border-[#d5e0ec] text-slate-600 hover:text-[#2b5278] hover:bg-[#e8eff5]'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{tab.labelKm}</span>
                {badgeCount > 0 && (
                  <span
                    className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold ${
                      active
                        ? 'bg-white text-[#2b5278]'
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
          <aside className="hidden lg:block sticky top-24 rounded-2xl bg-white border border-[#d5e0ec] shadow-sm p-2.5 space-y-1">
            {ADMIN_TABS.map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.id;
              const badgeCount =
                tab.id === 'technicians' || tab.id === 'user_approvals'
                  ? pendingTechnicians.length
                  : tab.id === 'rewards'
                    ? pendingRedemptionsCount
                    : tab.id === 'verifications'
                      ? pendingInstallationsCount
                      : 0;

              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => handleSelectAdminTab(tab.id)}
                  className={`w-full text-left min-h-[46px] px-3 py-2.5 rounded-xl flex items-center justify-between gap-2 transition-colors ${
                    active
                      ? 'bg-[#e8eff5] border border-[#b8c7d9] text-[#1e293b]'
                      : 'border border-transparent text-slate-700 hover:bg-[#f4f7fa] hover:text-slate-900'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <Icon
                      className={`w-4 h-4 shrink-0 ${
                        active ? 'text-[#2b5278]' : 'text-slate-400'
                      }`}
                    />
                    <div className="min-w-0">
                      <p className="text-xs font-bold leading-tight truncate">
                        {tab.labelKm}
                      </p>
                      <p
                        className={`text-[10.5px] truncate mt-0.5 ${
                          active ? 'text-[#2b5278]' : 'text-slate-500'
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
            {/* TAB 1: PROMO BANNER */}
            {activeTab === 'promo' && (
              <section className="rounded-2xl bg-white border border-[#d5e0ec] shadow-sm p-5 sm:p-6 space-y-5">
                <div className="flex items-center justify-between gap-3 border-b border-[#e2e8f0] pb-4">
                  <div className="flex items-center gap-2.5">
                    <Sparkles className="w-5 h-5 text-[#2b5278]" />
                    <div>
                      <h2 className="text-base font-bold text-slate-900">
                        កំណត់បដាប្រូម៉ូសិនទំព័រដើម (Promo Banner CMS)
                      </h2>
                      <p className="text-xs text-slate-500">
                        កែប្រែភ្លាមៗ និងបង្ហាញទៅកាន់ជាងបច្ចេកទេសទាំងអស់តាម Realtime
                      </p>
                    </div>
                  </div>
                </div>

                <form onSubmit={handleSavePromo} className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                      <label className="block text-xs font-semibold text-slate-700">
                        ស្លាកកាលបរិច្ឆេទ / ព្រឹត្តិការណ៍ (Badge)
                      </label>
                      <input
                        type="text"
                        value={promoForm.badgeKm}
                        onChange={(e) =>
                          setPromoForm({ ...promoForm, badgeKm: e.target.value })
                        }
                        className="w-full min-h-[42px] rounded-xl bg-slate-50 border border-slate-300 focus:bg-white focus:border-[#2b5278] focus:outline-none px-3 py-2 text-xs text-slate-900"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label className="block text-xs font-semibold text-slate-700">
                        ស្លាកពិន្ទុបន្ថែម (Multiplier Badge)
                      </label>
                      <input
                        type="text"
                        value={promoForm.multiplierBadgeKm}
                        onChange={(e) =>
                          setPromoForm({
                            ...promoForm,
                            multiplierBadgeKm: e.target.value,
                          })
                        }
                        className="w-full min-h-[42px] rounded-xl bg-slate-50 border border-slate-300 focus:bg-white focus:border-[#2b5278] focus:outline-none px-3 py-2 text-xs font-mono text-slate-900"
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label className="block text-xs font-semibold text-slate-700">
                      ចំណងជើងធំ (Title)
                    </label>
                    <input
                      type="text"
                      value={promoForm.titleKm}
                      onChange={(e) =>
                        setPromoForm({ ...promoForm, titleKm: e.target.value })
                      }
                      className="w-full min-h-[42px] rounded-xl bg-slate-50 border border-slate-300 focus:bg-white focus:border-[#2b5278] focus:outline-none px-3 py-2 text-xs font-bold text-slate-900"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="block text-xs font-semibold text-slate-700">
                      សេចក្តីពិពណ៌នា (Subtitle)
                    </label>
                    <textarea
                      rows={2}
                      value={promoForm.subtitleKm}
                      onChange={(e) =>
                        setPromoForm({ ...promoForm, subtitleKm: e.target.value })
                      }
                      className="w-full rounded-xl bg-slate-50 border border-slate-300 focus:bg-white focus:border-[#2b5278] focus:outline-none px-3 py-2 text-xs text-slate-900"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="block text-xs font-semibold text-slate-700">
                      កាលបរិច្ឆេទប្រូម៉ូសិន (Date Range)
                    </label>
                    <input
                      type="text"
                      value={promoForm.dateRangeKm}
                      onChange={(e) =>
                        setPromoForm({
                          ...promoForm,
                          dateRangeKm: e.target.value,
                        })
                      }
                      className="w-full min-h-[42px] rounded-xl bg-slate-50 border border-slate-300 focus:bg-white focus:border-[#2b5278] focus:outline-none px-3 py-2 text-xs text-slate-900"
                    />
                  </div>

                  <div className="flex justify-end">
                    <button
                      type="submit"
                      disabled={isSavingPromo}
                      className="min-h-[42px] px-4 py-2 rounded-xl bg-[#2b5278] hover:bg-[#1e3a5f] text-white text-xs font-bold inline-flex items-center gap-2 transition-colors disabled:opacity-60"
                    >
                      {isSavingPromo ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <Save className="w-4 h-4" />
                      )}
                      <span>រក្សាទុកប្រូម៉ូសិន</span>
                    </button>
                  </div>
                </form>
              </section>
            )}

            {/* TAB 2: RAC MODELS, EXCEL BULK IMPORT & SERIALS */}
            {activeTab === 'models' && (
              <div className="space-y-6">
                {/* Excel Bulk Upload Card */}
                <section className="rounded-2xl bg-white border border-[#d5e0ec] shadow-sm p-5 sm:p-6 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-xl bg-[#e8eff5] border border-[#b8c7d9] flex items-center justify-center shrink-0">
                        <FileSpreadsheet className="w-5 h-5 text-[#2b5278]" />
                      </div>
                      <div>
                        <h2 className="text-sm sm:text-base font-bold text-slate-900">
                          Import បញ្ជី Product &amp; Serial Numbers ពី Excel
                        </h2>
                        <p className="text-xs text-slate-500">
                          ១ ម៉ូដែល (<code className="font-mono">model_code</code>) អាចមាន Serial Number (<code className="font-mono">serial_number</code>) ច្រើនជួរ (.xlsx, .xls, .csv)
                        </p>
                      </div>
                    </div>

                    <div>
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
                        disabled={isImportingExcel}
                        className="min-h-[42px] px-4 py-2 rounded-xl bg-[#2b5278] hover:bg-[#1e3a5f] text-white text-xs font-bold inline-flex items-center gap-2 transition-colors disabled:opacity-60 shadow-xs"
                      >
                        {isImportingExcel ? (
                          <>
                            <Loader2 className="w-4 h-4 animate-spin" />
                            <span>កំពុង Upload &amp; Import...</span>
                          </>
                        ) : (
                          <>
                            <Upload className="w-4 h-4" />
                            <span>Upload Excel (.xlsx / .csv)</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>

                  {excelAlert && (
                    <div
                      role="alert"
                      className={`rounded-xl px-3.5 py-2.5 text-xs font-medium border ${
                        excelAlert.type === 'success'
                          ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                          : 'bg-rose-50 border-rose-200 text-rose-800'
                      }`}
                    >
                      {excelAlert.message}
                    </div>
                  )}
                </section>

                {/* Add / Edit RAC Model Form */}
                <section className="rounded-2xl bg-white border border-[#d5e0ec] shadow-sm p-5 sm:p-6 space-y-4">
                  <div className="flex items-center justify-between gap-2 border-b border-[#e2e8f0] pb-3">
                    <h3 className="text-sm font-bold text-slate-900">
                      {editingModelId
                        ? 'កែប្រែម៉ូដែលម៉ាស៊ីនត្រជាក់'
                        : 'បន្ថែមម៉ូដែលម៉ាស៊ីនត្រជាក់ថ្មី (RAC Model)'}
                    </h3>
                    {editingModelId && (
                      <button
                        type="button"
                        onClick={resetModelForm}
                        className="text-xs text-slate-500 hover:text-slate-900 inline-flex items-center gap-1"
                      >
                        <X className="w-3.5 h-3.5" />
                        <span>បោះបង់</span>
                      </button>
                    )}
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
                          placeholder="S3-Q12JA3AA"
                          required
                          className="w-full min-h-[40px] rounded-xl bg-slate-50 border border-slate-300 focus:bg-white focus:border-[#2b5278] focus:outline-none px-3 py-2 text-xs font-mono text-slate-900"
                        />
                      </div>
                      <div className="space-y-1 sm:col-span-2">
                        <label className="block text-xs font-semibold text-slate-700">
                          Product / Model Name *
                        </label>
                        <input
                          type="text"
                          value={modelName}
                          onChange={(e) => setModelName(e.target.value)}
                          placeholder="LG DualCool Inverter 1.5HP"
                          required
                          className="w-full min-h-[40px] rounded-xl bg-slate-50 border border-slate-300 focus:bg-white focus:border-[#2b5278] focus:outline-none px-3 py-2 text-xs text-slate-900"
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
                          className="w-full min-h-[40px] rounded-xl bg-slate-50 border border-slate-300 focus:bg-white focus:border-[#2b5278] focus:outline-none px-3 py-2 text-xs text-slate-900"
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
                          className="w-full min-h-[40px] rounded-xl bg-slate-50 border border-slate-300 focus:bg-white focus:border-[#2b5278] focus:outline-none px-3 py-2 text-xs text-slate-900"
                        />
                      </div>
                      <div className="space-y-1">
                        <label className="block text-xs font-semibold text-slate-700">
                          Base Points
                        </label>
                        <input
                          type="number"
                          value={modelBasePts}
                          onChange={(e) => setModelBasePts(e.target.value)}
                          className="w-full min-h-[40px] rounded-xl bg-slate-50 border border-slate-300 focus:bg-white focus:border-[#2b5278] focus:outline-none px-3 py-2 text-xs font-mono text-slate-900"
                        />
                      </div>
                      <div className="space-y-1">
                        <label className="block text-xs font-semibold text-slate-700">
                          Bonus Points
                        </label>
                        <input
                          type="number"
                          value={modelBonusPts}
                          onChange={(e) => setModelBonusPts(e.target.value)}
                          className="w-full min-h-[40px] rounded-xl bg-slate-50 border border-slate-300 focus:bg-white focus:border-[#2b5278] focus:outline-none px-3 py-2 text-xs font-mono text-slate-900"
                        />
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-3 pt-1">
                      <div className="w-44 space-y-1">
                        <label className="block text-xs font-semibold text-slate-700">
                          Serial Prefix
                        </label>
                        <input
                          type="text"
                          value={modelPrefix}
                          onChange={(e) => setModelPrefix(e.target.value)}
                          className="w-full min-h-[40px] rounded-xl bg-slate-50 border border-slate-300 focus:bg-white focus:border-[#2b5278] focus:outline-none px-3 py-2 text-xs font-mono text-slate-900"
                        />
                      </div>

                      <button
                        type="submit"
                        disabled={isSavingModel}
                        className="min-h-[42px] px-4 py-2 rounded-xl bg-[#2b5278] hover:bg-[#1e3a5f] text-white text-xs font-bold inline-flex items-center gap-2 transition-colors disabled:opacity-60"
                      >
                        {isSavingModel ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                          <Plus className="w-4 h-4" />
                        )}
                        <span>{editingModelId ? 'រក្សាទុកការកែប្រែ' : 'បន្ថែមម៉ូដែល'}</span>
                      </button>
                    </div>
                  </form>

                  {/* Models List */}
                  <div className="divide-y divide-[#e2e8f0] border-t border-[#e2e8f0] pt-3">
                    {state.racModels.map((m) => (
                      <div
                        key={m.id}
                        className="py-3 flex items-center justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-slate-900 font-mono truncate">
                            {m.code} · <span className="font-sans">{m.name}</span>
                          </p>
                          <p className="text-[11px] text-slate-500 font-mono mt-0.5">
                            {m.series} ({m.capacity}) • +{m.basePoints + m.bonusPoints} Pts
                          </p>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleEditModel(m)}
                            className="p-2 rounded-lg border border-[#d5e0ec] hover:bg-[#e8eff5] text-[#2b5278]"
                            title="Edit model"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void onDeleteRacModel(m.id)}
                            className="p-2 rounded-lg border border-rose-200 hover:bg-rose-50 text-rose-600"
                            title="Delete model"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </section>

                {/* Claimed Serial Numbers / Installations Audit */}
                <section className="rounded-2xl bg-white border border-[#d5e0ec] shadow-sm p-5 sm:p-6 space-y-4">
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
                        className="w-full min-h-[38px] rounded-xl bg-slate-50 border border-slate-300 focus:bg-white focus:border-[#2b5278] focus:outline-none pl-8 pr-3 py-1.5 text-xs text-slate-900"
                      />
                    </div>
                  </div>

                  <div className="divide-y divide-[#e2e8f0]">
                    {filteredSerials.map((inst) => (
                      <div
                        key={inst.id}
                        className="py-3 flex flex-wrap items-center justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-slate-900 font-mono truncate">
                            {inst.serialNumber}{' '}
                            <span className="text-[#2b5278]">({inst.modelCode})</span>
                          </p>
                          <p className="text-[11px] text-slate-500 mt-0.5">
                            ជាង៖ {inst.technicianName} • {inst.installedAt} • +{inst.totalPoints} Pts
                          </p>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          {inst.status !== 'verified' &&
                            inst.status !== 'successed' && (
                              <button
                                type="button"
                                onClick={() =>
                                  void onUpdateInstallationStatus(
                                    inst.id,
                                    'successed'
                                  )
                                }
                                className="px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-[11px] font-semibold text-emerald-700 hover:bg-emerald-100"
                              >
                                Approve
                              </button>
                            )}
                          {inst.status !== 'rejected' && (
                            <button
                              type="button"
                              onClick={() =>
                                void onUpdateInstallationStatus(
                                  inst.id,
                                  'rejected'
                                )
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

            {/* TAB 2.5: SUBMISSION VERIFICATION */}
            {activeTab === 'verifications' && (
              <AdminSubmissionReview
                installations={state.installations}
                technicians={state.technicians}
                onReviewSubmission={onUpdateInstallationStatus}
              />
            )}

            {/* TAB 3: REWARDS & REDEMPTIONS */}
            {activeTab === 'rewards' && (
              <div className="space-y-6">
                <section className="rounded-2xl bg-white border border-[#d5e0ec] shadow-sm p-5 sm:p-6 space-y-4">
                  <div className="flex items-center justify-between border-b border-[#e2e8f0] pb-3">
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
                          className="w-full min-h-[40px] rounded-xl bg-slate-50 border border-slate-300 focus:bg-white focus:border-[#2b5278] focus:outline-none px-3 py-2 text-xs text-slate-900"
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
                          className="w-full min-h-[40px] rounded-xl bg-slate-50 border border-slate-300 focus:bg-white focus:border-[#2b5278] focus:outline-none px-3 py-2 text-xs text-slate-900"
                        >
                          <option value="gear">Gear / Tool</option>
                          <option value="voucher">Voucher / Top-up</option>
                          <option value="apparel">Apparel / Polo</option>
                        </select>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <div className="space-y-1">
                        <label className="block text-xs font-semibold text-slate-700">
                          ពិន្ទុដោះដូរ (Points Cost)
                        </label>
                        <input
                          type="number"
                          value={rewPoints}
                          onChange={(e) => setRewPoints(e.target.value)}
                          className="w-full min-h-[40px] rounded-xl bg-slate-50 border border-slate-300 focus:bg-white focus:border-[#2b5278] focus:outline-none px-3 py-2 text-xs font-mono text-slate-900"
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
                          className="w-full min-h-[40px] rounded-xl bg-slate-50 border border-slate-300 focus:bg-white focus:border-[#2b5278] focus:outline-none px-3 py-2 text-xs font-mono text-slate-900"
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
                        className="w-full min-h-[40px] rounded-xl bg-slate-50 border border-slate-300 focus:bg-white focus:border-[#2b5278] focus:outline-none px-3 py-2 text-xs text-slate-900"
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
                          className="min-h-[38px] px-3 py-1.5 rounded-xl bg-[#e8eff5] border border-[#b8c7d9] text-xs font-semibold text-[#2b5278] inline-flex items-center gap-1.5"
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
                          className="flex-1 min-w-[200px] min-h-[38px] rounded-xl bg-slate-50 border border-slate-300 focus:bg-white focus:border-[#2b5278] focus:outline-none px-3 py-1.5 text-xs font-mono text-slate-900"
                        />
                        {rewImagePreview && (
                          <Image
                            src={rewImagePreview}
                            alt="Preview"
                            width={40}
                            height={40}
                            unoptimized
                            referrerPolicy="no-referrer"
                            className="w-10 h-10 rounded-lg object-cover border border-[#d5e0ec]"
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
                        className="min-h-[42px] px-4 py-2 rounded-xl bg-[#2b5278] hover:bg-[#1e3a5f] text-white text-xs font-bold inline-flex items-center gap-2 transition-colors disabled:opacity-60"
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

                  <div className="divide-y divide-[#e2e8f0] border-t border-[#e2e8f0] pt-3">
                    {state.rewards.map((rew) => {
                      const thumbSrc = resolveRewardImageString(rew.image);
                      return (
                        <div
                          key={rew.id}
                          className="py-3 flex items-center justify-between gap-3"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <div className="w-10 h-10 rounded-lg bg-[#e8eff5] border border-[#b8c7d9] overflow-hidden shrink-0 flex items-center justify-center">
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
                                <Gift className="w-4 h-4 text-[#2b5278]" />
                              )}
                            </div>
                            <div className="min-w-0">
                              <p className="text-xs font-bold text-slate-900 truncate">
                                {rew.titleKm}
                              </p>
                              <p className="text-[11px] text-slate-500 font-mono mt-0.5">
                                {rew.pointsCost} Pts • ស្តុក៖ {rew.stock}
                              </p>
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => handleEditReward(rew)}
                              className="p-2 rounded-lg border border-[#d5e0ec] hover:bg-[#e8eff5] text-[#2b5278]"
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
                <section className="rounded-2xl bg-white border border-[#d5e0ec] shadow-sm p-5 sm:p-6 space-y-4">
                  <h3 className="text-sm font-bold text-slate-900">
                    សំណើដោះដូររង្វាន់ ({state.redemptions.length})
                  </h3>
                  <div className="divide-y divide-[#e2e8f0]">
                    {state.redemptions.map((red) => (
                      <div
                        key={red.id}
                        className="py-3 flex flex-wrap items-center justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-slate-900 truncate">
                            {red.rewardTitle}{' '}
                            <span className="font-mono text-[#2b5278]">
                              ({red.referenceCode})
                            </span>
                          </p>
                          <p className="text-[11px] text-slate-500 mt-0.5">
                            ជាង៖ {red.technicianName} • {red.pointsCost} Pts • {red.redeemedAt}
                          </p>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <span className="px-2 py-0.5 rounded-md border border-[#d5e0ec] text-[10.5px] font-semibold text-slate-700">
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
                <section className="rounded-2xl bg-white border border-[#d5e0ec] shadow-sm p-5 sm:p-6 space-y-4">
                  <div className="flex items-center justify-between border-b border-[#e2e8f0] pb-3">
                    <div className="flex items-center gap-2">
                      <Video className="w-5 h-5 text-[#2b5278]" />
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
                          className="w-full min-h-[40px] rounded-xl bg-slate-50 border border-slate-300 focus:bg-white focus:border-[#2b5278] focus:outline-none px-3 py-2 text-xs font-mono text-slate-900"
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
                          className="w-full min-h-[40px] rounded-xl bg-slate-50 border border-slate-300 focus:bg-white focus:border-[#2b5278] focus:outline-none px-3 py-2 text-xs text-slate-900"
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
                          className="w-full min-h-[40px] rounded-xl bg-slate-50 border border-slate-300 focus:bg-white focus:border-[#2b5278] focus:outline-none px-3 py-2 text-xs text-slate-900"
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
                        className="w-full min-h-[40px] rounded-xl bg-slate-50 border border-slate-300 focus:bg-white focus:border-[#2b5278] focus:outline-none px-3 py-2 text-xs font-mono text-slate-900"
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
                        className="w-full min-h-[40px] rounded-xl bg-slate-50 border border-slate-300 focus:bg-white focus:border-[#2b5278] focus:outline-none px-3 py-2 text-xs text-slate-900"
                      />
                    </div>

                    <div className="flex justify-end">
                      <button
                        type="submit"
                        disabled={isSavingVideo}
                        className="min-h-[40px] px-4 py-2 rounded-xl bg-[#2b5278] hover:bg-[#1e3a5f] text-white text-xs font-bold inline-flex items-center gap-2 transition-colors disabled:opacity-60"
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

                  <div className="divide-y divide-[#e2e8f0] border-t border-[#e2e8f0] pt-3">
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
                            className="p-2 rounded-lg border border-[#d5e0ec] hover:bg-[#e8eff5] text-[#2b5278]"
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
                <section className="rounded-2xl bg-white border border-[#d5e0ec] shadow-sm p-5 sm:p-6 space-y-4">
                  <div className="flex items-center justify-between border-b border-[#e2e8f0] pb-3">
                    <div className="flex items-center gap-2">
                      <ClipboardCheck className="w-5 h-5 text-[#2b5278]" />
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
                        className="w-full min-h-[40px] rounded-xl bg-slate-50 border border-slate-300 focus:bg-white focus:border-[#2b5278] focus:outline-none px-3 py-2 text-xs text-slate-900"
                      />
                      <input
                        type="text"
                        value={checkSpecNote}
                        onChange={(e) => setCheckSpecNote(e.target.value)}
                        placeholder="កំណត់សម្គាល់បច្ចេកទេស..."
                        className="w-full min-h-[40px] rounded-xl bg-slate-50 border border-slate-300 focus:bg-white focus:border-[#2b5278] focus:outline-none px-3 py-2 text-xs text-slate-900"
                      />
                    </div>
                    <div className="flex justify-end">
                      <button
                        type="submit"
                        disabled={isSavingChecklist}
                        className="min-h-[40px] px-4 py-2 rounded-xl bg-[#2b5278] hover:bg-[#1e3a5f] text-white text-xs font-bold inline-flex items-center gap-2 transition-colors disabled:opacity-60"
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

                  <div className="divide-y divide-[#e2e8f0] border-t border-[#e2e8f0] pt-3">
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
                            className="p-2 rounded-lg border border-[#d5e0ec] hover:bg-[#e8eff5] text-[#2b5278]"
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

                    <div className="divide-y divide-[#e2e8f0]">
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

                {/* Approved Technicians Directory */}
                <section className="rounded-2xl bg-white border border-[#d5e0ec] shadow-sm p-5 sm:p-6 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#e2e8f0] pb-4">
                    <div>
                      <h2 className="text-sm font-bold text-slate-900">
                        បញ្ជីគណនីជាងបច្ចេកទេស ({filteredTechnicians.length})
                      </h2>
                      <p className="text-xs text-slate-500">
                        កែប្រែពិន្ទុ និង Tier របស់ជាងបច្ចេកទេស
                      </p>
                    </div>

                    <div className="flex items-center gap-2">
                      <div className="relative w-48 sm:w-56">
                        <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                        <input
                          type="text"
                          value={techSearch}
                          onChange={(e) => setTechSearch(e.target.value)}
                          placeholder="ស្វែងរកឈ្មោះ ឬ លេខ..."
                          className="w-full min-h-[38px] rounded-xl bg-slate-50 border border-slate-300 focus:bg-white focus:border-[#2b5278] focus:outline-none pl-8 pr-3 py-1.5 text-xs text-slate-900"
                        />
                      </div>

                      <button
                        type="button"
                        onClick={() => setShowAddTechForm((prev) => !prev)}
                        className="min-h-[38px] px-3 py-1.5 rounded-xl bg-[#2b5278] hover:bg-[#1e3a5f] text-white text-xs font-bold inline-flex items-center gap-1.5"
                      >
                        <UserPlus className="w-3.5 h-3.5" />
                        <span>បន្ថែមជាង</span>
                      </button>
                    </div>
                  </div>

                  {showAddTechForm && (
                    <form
                      onSubmit={handleCreateTechnicianSubmit}
                      className="rounded-xl bg-[#f8fafc] border border-[#d5e0ec] p-4 space-y-3"
                    >
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <input
                          type="text"
                          value={newTechName}
                          onChange={(e) => setNewTechName(e.target.value)}
                          placeholder="ឈ្មោះពេញជាង *"
                          required
                          className="w-full min-h-[38px] rounded-xl bg-white border border-slate-300 px-3 py-1.5 text-xs text-slate-900"
                        />
                        <input
                          type="text"
                          value={newTechPhone}
                          onChange={(e) => setNewTechPhone(e.target.value)}
                          placeholder="លេខទូរស័ព្ទ *"
                          required
                          className="w-full min-h-[38px] rounded-xl bg-white border border-slate-300 px-3 py-1.5 text-xs font-mono text-slate-900"
                        />
                        <input
                          type="text"
                          value={newTechUsername}
                          onChange={(e) => setNewTechUsername(e.target.value)}
                          placeholder="Telegram username (Optional)"
                          className="w-full min-h-[38px] rounded-xl bg-white border border-slate-300 px-3 py-1.5 text-xs text-slate-900"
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
                            value={newTechPoints}
                            onChange={(e) => setNewTechPoints(e.target.value)}
                            placeholder="ពិន្ទុដំបូង"
                            className="w-28 min-h-[38px] rounded-xl bg-white border border-slate-300 px-3 py-1.5 text-xs font-mono text-slate-900"
                          />
                        </div>

                        <button
                          type="submit"
                          disabled={isCreatingTech}
                          className="min-h-[38px] px-4 py-1.5 rounded-xl bg-[#2b5278] text-white text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-50"
                        >
                          {isCreatingTech && (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          )}
                          <span>រក្សាទុកគណនីជាង</span>
                        </button>
                      </div>
                    </form>
                  )}

                  <div className="divide-y divide-[#e2e8f0]">
                    {filteredTechnicians.map((tech) => {
                      const draftPts =
                        pointsDrafts[tech.id] ?? String(tech.points);

                      return (
                        <div
                          key={tech.id}
                          className="py-3.5 flex flex-wrap items-center justify-between gap-3"
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <p className="text-xs font-bold text-slate-900 truncate">
                                {tech.displayName}
                              </p>
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-[#b8c7d9] text-[10px] font-bold text-[#2b5278]">
                                <Award className="w-3 h-3" />
                                {tech.tierName}
                              </span>
                            </div>
                            <p className="text-[11px] text-slate-500 font-mono mt-0.5">
                              {tech.phone} • ដំឡើង៖ {tech.totalInstallations} គ្រឿង
                            </p>
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            <input
                              type="number"
                              value={draftPts}
                              onChange={(e) =>
                                setPointsDrafts((prev) => ({
                                  ...prev,
                                  [tech.id]: e.target.value,
                                }))
                              }
                              className="w-24 min-h-[36px] rounded-xl bg-slate-50 border border-slate-300 px-2.5 py-1 text-xs font-mono text-slate-900"
                            />
                            <button
                              type="button"
                              onClick={() =>
                                void onUpdateTechnician(tech.id, {
                                  points: Math.max(0, Number(draftPts) || 0),
                                })
                              }
                              className="min-h-[36px] px-3 py-1 rounded-xl bg-[#e8eff5] hover:bg-[#dce6f0] border border-[#b8c7d9] text-xs font-bold text-[#2b5278]"
                            >
                              Save Pts
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </section>
              </div>
            )}
          </main>
        </div>
      </div>
    </div>
  );
}