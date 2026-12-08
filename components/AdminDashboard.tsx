'use client';

import { useMemo, useRef, useState } from 'react';
import {
  AirVent,
  AlertCircle,
  AlertTriangle,
  Award,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Edit3,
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
  UserCheck,
  UserPlus,
  Users,
  Video,
  X,
  XCircle,
} from 'lucide-react';
import { createClient } from '@supabase/supabase-js';
import type { MutationResult } from '@/lib/supabaseClient';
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
    status: InstallationStatus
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
    id: 'technicians',
    labelKm: 'គណនីជាងបច្ចេកទេស',
    labelEn: 'Technicians',
    icon: Users,
  },
];

// Safely extract a string URL whether reward.image is a string URL or Next.js StaticImageData object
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

// Helper to upload reward image directly to Supabase Storage bucket 'rewards'
async function uploadRewardImageFile(file: File): Promise<string> {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseKey =
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!supabaseUrl || !supabaseKey) {
    throw new Error('Supabase environment keys are not configured.');
  }

  const supabase = createClient(supabaseUrl, supabaseKey);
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

export default function AdminDashboard({
  session,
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

  // --- Tab 2: RAC Models & Serials State ---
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

  // KPI metrics
  const pendingRedemptionsCount = useMemo(
    () => state.redemptions.filter((r) => r.status === 'pending').length,
    [state.redemptions]
  );
  const verifiedInstallsCount = useMemo(
    () => state.installations.filter((i) => i.status === 'verified').length,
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

  // --- Handlers: Tab 3 (Rewards + Direct Image Upload) ---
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
        finalImageUrl = await uploadRewardImageFile(rewImageFile);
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

  // --- Handlers: Tab 5 (Add Technician & Approve/Reject) ---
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
        {/* Missing Supabase Environment Keys Warning Banner */}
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

        {/* Live Supabase Query Errors Banner */}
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
              tab.id === 'technicians'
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

        {/* Main Workspace: Desktop Left Sidebar + Content Area */}
        <div className="grid grid-cols-1 lg:grid-cols-[248px_minmax(0,1fr)] gap-6 items-start">
          {/* Desktop Sidebar */}
          <aside className="hidden lg:block sticky top-24 rounded-2xl bg-white border border-[#d5e0ec] shadow-sm p-2.5 space-y-1">
            {ADMIN_TABS.map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.id;
              const badgeCount =
                tab.id === 'technicians'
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
                    <span className="px-2 py-0.5 rounded-full bg-amber-100 border border-amber-300 text-amber-900 text-[10px] font-bold shrink-0">
                      {badgeCount}
                    </span>
                  )}
                </button>
              );
            })}
          </aside>

          {/* Active Management Panel */}
          <main className="min-w-0 space-y-6">
            {/* =============================================================== */}
            {/* TAB 1: HOME & PROMO BANNER CMS                                  */}
            {/* =============================================================== */}
            {activeTab === 'promo' && (
              <div className="grid grid-cols-1 xl:grid-cols-2 gap-6 items-start">
                <form
                  onSubmit={handleSavePromo}
                  className="rounded-2xl bg-white border border-[#d5e0ec] shadow-sm p-5 space-y-4"
                >
                  <div>
                    <h2 className="text-base font-bold text-slate-900">
                      គ្រប់គ្រងទំព័រដើម (Home &amp; Promo Banner CMS)
                    </h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                      ការកែប្រែនឹងបង្ហាញភ្លាមៗនៅលើទំព័រដើមរបស់កម្មវិធីជាង
                    </p>
                  </div>

                  <div className="space-y-1.5">
                    <label className="block text-xs font-semibold text-slate-700">
                      អក្សរស្លាកប្រូម៉ូសិន (Badge Text)
                    </label>
                    <input
                      type="text"
                      value={promoForm.badgeKm}
                      onChange={(e) =>
                        setPromoForm({ ...promoForm, badgeKm: e.target.value })
                      }
                      className="w-full min-h-[44px] rounded-xl bg-slate-50 border border-slate-300 text-slate-900 focus:bg-white focus:border-[#2b5278] focus:outline-none focus:ring-1 focus:ring-[#2b5278] px-3.5 text-sm transition-colors"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="block text-xs font-semibold text-slate-700">
                      ចំណងជើងធំ (Promo Banner Title)
                    </label>
                    <input
                      type="text"
                      value={promoForm.titleKm}
                      onChange={(e) =>
                        setPromoForm({ ...promoForm, titleKm: e.target.value })
                      }
                      className="w-full min-h-[44px] rounded-xl bg-slate-50 border border-slate-300 text-slate-900 focus:bg-white focus:border-[#2b5278] focus:outline-none focus:ring-1 focus:ring-[#2b5278] px-3.5 text-sm transition-colors"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="block text-xs font-semibold text-slate-700">
                      ការពិពណ៌នា (Subtitle)
                    </label>
                    <textarea
                      rows={3}
                      value={promoForm.subtitleKm}
                      onChange={(e) =>
                        setPromoForm({ ...promoForm, subtitleKm: e.target.value })
                      }
                      className="w-full rounded-xl bg-slate-50 border border-slate-300 text-slate-900 focus:bg-white focus:border-[#2b5278] focus:outline-none focus:ring-1 focus:ring-[#2b5278] p-3.5 text-sm transition-colors"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <label className="block text-xs font-semibold text-slate-700">
                        កាលបរិច្ឆេទ (Date Range)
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
                        className="w-full min-h-[44px] rounded-xl bg-slate-50 border border-slate-300 text-slate-900 focus:bg-white focus:border-[#2b5278] focus:outline-none focus:ring-1 focus:ring-[#2b5278] px-3.5 text-sm transition-colors"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label className="block text-xs font-semibold text-slate-700">
                        អត្រាពិន្ទុគុណ (Points Multiplier Text)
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
                        className="w-full min-h-[44px] rounded-xl bg-slate-50 border border-slate-300 text-slate-900 focus:bg-white focus:border-[#2b5278] focus:outline-none focus:ring-1 focus:ring-[#2b5278] px-3.5 text-sm transition-colors"
                      />
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={isSavingPromo || !isSupabaseConfigured}
                    className="w-full min-h-[46px] rounded-xl bg-[#2b5278] hover:bg-[#224261] text-white text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors shadow-sm disabled:opacity-60"
                  >
                    {isSavingPromo ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Save className="w-4 h-4" />
                    )}
                    <span>
                      {isSavingPromo
                        ? 'កំពុងរក្សាទុកទៅ Supabase...'
                        : 'រក្សាទុកការផ្លាស់ប្តូរ (Save Promo Banner)'}
                    </span>
                  </button>
                </form>

                {/* Live Mobile Banner Preview */}
                <div className="rounded-2xl bg-white border border-[#d5e0ec] shadow-sm p-5 space-y-3">
                  <p className="text-xs font-semibold text-slate-500">
                    មើលជាមុនលើទូរស័ព្ទ (Live Technician App Preview)
                  </p>
                  <div className="rounded-2xl border border-[#b8c7d9] bg-[#e8eff5] p-4 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md bg-[#2b5278] text-[11px] font-semibold text-white">
                        <Sparkles className="w-3 h-3 text-white" />
                        <span>{promoForm.badgeKm}</span>
                      </span>
                      <span className="px-2 py-0.5 rounded-md bg-white border border-[#b8c7d9] text-[11px] font-bold text-[#1e293b] font-mono">
                        {promoForm.multiplierBadgeKm}
                      </span>
                    </div>
                    <h3 className="text-lg font-bold text-slate-900 leading-snug">
                      {promoForm.titleKm}
                    </h3>
                    <p className="text-[13px] text-slate-800 leading-relaxed">
                      {promoForm.subtitleKm}
                    </p>
                    <div className="pt-2 border-t border-[#b8c7d9] text-[11.5px] font-medium text-slate-800">
                      {promoForm.dateRangeKm}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* =============================================================== */}
            {/* TAB 2: RAC MODELS & SERIALS                                     */}
            {/* =============================================================== */}
            {activeTab === 'models' && (
              <div className="space-y-6">
                {/* Add / Edit RAC Model Form */}
                <form
                  onSubmit={handleSaveModel}
                  className="rounded-2xl bg-white border border-[#d5e0ec] shadow-sm p-5 space-y-4"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <h2 className="text-base font-bold text-slate-900">
                        {editingModelId
                          ? 'កែសម្រួលម៉ូដែលម៉ាស៊ីនត្រជាក់ (Edit RAC Model)'
                          : 'បន្ថែមម៉ូដែលម៉ាស៊ីនត្រជាក់ថ្មី (Add LG RAC Model)'}
                      </h2>
                      <p className="text-xs text-slate-500 mt-0.5">
                        កំណត់ពិន្ទុគោល និង ពិន្ទុបន្ថែមសម្រាប់ទំព័រស្កេនបាកូដ
                      </p>
                    </div>
                    {editingModelId && (
                      <button
                        type="button"
                        onClick={resetModelForm}
                        className="text-xs font-medium text-slate-600 hover:text-slate-900 px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 transition-colors"
                      >
                        បោះបង់ការកែ
                      </button>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                    <div className="space-y-1">
                      <label className="text-xs text-slate-700 font-semibold">
                        កូដម៉ូដែល (Model Code) *
                      </label>
                      <input
                        type="text"
                        required
                        value={modelCode}
                        onChange={(e) => setModelCode(e.target.value)}
                        placeholder="VM092C8.J0"
                        className="w-full min-h-[42px] rounded-xl bg-slate-50 border border-slate-300 text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-[#2b5278] focus:outline-none px-3 text-xs font-mono"
                      />
                    </div>
                    <div className="space-y-1 sm:col-span-2">
                      <label className="text-xs text-slate-700 font-semibold">
                        ឈ្មោះបង្ហាញ (Display Name) *
                      </label>
                      <input
                        type="text"
                        required
                        value={modelName}
                        onChange={(e) => setModelName(e.target.value)}
                        placeholder="LG Inverter VM Series 1HP (VM092C8.J0)"
                        className="w-full min-h-[42px] rounded-xl bg-slate-50 border border-slate-300 text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-[#2b5278] focus:outline-none px-3 text-xs"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs text-slate-700 font-semibold">
                        ស៊េរី (Series)
                      </label>
                      <input
                        type="text"
                        value={modelSeries}
                        onChange={(e) => setModelSeries(e.target.value)}
                        className="w-full min-h-[42px] rounded-xl bg-slate-50 border border-slate-300 text-slate-900 focus:bg-white focus:border-[#2b5278] focus:outline-none px-3 text-xs"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs text-slate-700 font-semibold">
                        ពិន្ទុគោល (Base Pts)
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={modelBasePts}
                        onChange={(e) => setModelBasePts(e.target.value)}
                        className="w-full min-h-[42px] rounded-xl bg-slate-50 border border-slate-300 text-slate-900 focus:bg-white focus:border-[#2b5278] focus:outline-none px-3 text-xs font-mono"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs text-slate-700 font-semibold">
                        ពិន្ទុបន្ថែម (Bonus Pts)
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={modelBonusPts}
                        onChange={(e) => setModelBonusPts(e.target.value)}
                        className="w-full min-h-[42px] rounded-xl bg-slate-50 border border-slate-300 text-slate-900 focus:bg-white focus:border-[#2b5278] focus:outline-none px-3 text-xs font-mono"
                      />
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={isSavingModel || !isSupabaseConfigured}
                    className="min-h-[44px] px-4 py-2 rounded-xl bg-[#2b5278] hover:bg-[#224261] text-white text-xs font-bold inline-flex items-center gap-2 transition-colors disabled:opacity-60"
                  >
                    {isSavingModel ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Plus className="w-4 h-4" />
                    )}
                    <span>
                      {isSavingModel
                        ? 'កំពុងរក្សាទុក...'
                        : editingModelId
                          ? 'រក្សាទុកម៉ូដែល (Update Model)'
                          : 'បន្ថែមម៉ូដែល (Add Model)'}
                    </span>
                  </button>
                </form>

                {/* RAC Models List */}
                <section className="rounded-2xl bg-white border border-[#d5e0ec] shadow-sm overflow-hidden">
                  <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
                    <h3 className="text-sm font-bold text-slate-900">
                      បញ្ជីម៉ូដែល LG RAC ({state.racModels.length})
                    </h3>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                          <th className="py-3 px-4 font-semibold">Code</th>
                          <th className="py-3 px-4 font-semibold">Model Name</th>
                          <th className="py-3 px-4 font-semibold text-right">Base</th>
                          <th className="py-3 px-4 font-semibold text-right">Bonus</th>
                          <th className="py-3 px-4 font-semibold text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {state.racModels.map((model) => (
                          <tr
                            key={model.id}
                            className="hover:bg-slate-50 transition-colors"
                          >
                            <td className="py-3 px-4 font-mono font-bold text-slate-900 whitespace-nowrap">
                              {model.code}
                            </td>
                            <td className="py-3 px-4 text-slate-700">{model.name}</td>
                            <td className="py-3 px-4 font-mono text-right text-slate-700 tabular-nums">
                              +{model.basePoints}
                            </td>
                            <td className="py-3 px-4 font-mono text-right text-[#2b5278] font-semibold tabular-nums">
                              +{model.bonusPoints}
                            </td>
                            <td className="py-3 px-4 text-right whitespace-nowrap">
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => handleEditModel(model)}
                                  aria-label={`Edit ${model.code}`}
                                  className="p-2 rounded-lg bg-slate-50 border border-slate-200 text-slate-600 hover:text-[#2b5278] hover:bg-[#e8eff5]"
                                >
                                  <Edit3 className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => onDeleteRacModel(model.id)}
                                  aria-label={`Delete ${model.code}`}
                                  className="p-2 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 hover:bg-rose-100"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </section>

                {/* Scanned Serial History Table */}
                <section className="rounded-2xl bg-white border border-[#d5e0ec] shadow-sm overflow-hidden">
                  <div className="px-5 py-3.5 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <h3 className="text-sm font-bold text-slate-900">
                      ប្រវត្តិស្កេនលេខស៊េរីទាំងអស់ (Scanned Serials)
                    </h3>
                    <div className="relative w-full sm:w-64">
                      <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400" />
                      <input
                        type="text"
                        value={serialQuery}
                        onChange={(e) => setSerialQuery(e.target.value)}
                        placeholder="ស្វែងរកលេខស៊េរី ឬ ឈ្មោះជាង..."
                        className="w-full min-h-[36px] rounded-xl bg-slate-50 border border-slate-300 pl-8 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-[#2b5278] focus:outline-none"
                      />
                    </div>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                          <th className="py-3 px-4 font-semibold">Serial</th>
                          <th className="py-3 px-4 font-semibold">Technician</th>
                          <th className="py-3 px-4 font-semibold">Model</th>
                          <th className="py-3 px-4 font-semibold text-right">Pts</th>
                          <th className="py-3 px-4 font-semibold">Status</th>
                          <th className="py-3 px-4 font-semibold text-right">Review</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {filteredSerials.map((inst) => (
                          <tr
                            key={inst.id}
                            className="hover:bg-slate-50 transition-colors"
                          >
                            <td className="py-3 px-4 font-mono font-semibold text-slate-900 whitespace-nowrap">
                              {inst.serialNumber}
                              <span className="block text-[10.5px] font-normal text-slate-500">
                                {inst.installedAt}
                              </span>
                            </td>
                            <td className="py-3 px-4 text-slate-700 whitespace-nowrap">
                              {inst.technicianName}
                            </td>
                            <td className="py-3 px-4 font-mono text-slate-600 whitespace-nowrap">
                              {inst.modelCode}
                            </td>
                            <td className="py-3 px-4 font-mono text-right text-[#2b5278] font-bold tabular-nums">
                              +{inst.totalPoints}
                            </td>
                            <td className="py-3 px-4 whitespace-nowrap">
                              {inst.status === 'verified' ? (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 border border-emerald-200 text-emerald-700 font-semibold">
                                  <CheckCircle2 className="w-3.5 h-3.5" />
                                  <span>Verified</span>
                                </span>
                              ) : inst.status === 'pending' ? (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#e8eff5] border border-[#b8c7d9] text-[#1e293b] font-semibold">
                                  <Clock className="w-3.5 h-3.5" />
                                  <span>Pending</span>
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-rose-50 border border-rose-200 text-rose-700 font-semibold">
                                  <XCircle className="w-3.5 h-3.5" />
                                  <span>Rejected</span>
                                </span>
                              )}
                            </td>
                            <td className="py-3 px-4 text-right whitespace-nowrap">
                              <div className="inline-flex items-center gap-1.5">
                                {inst.status !== 'verified' && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      onUpdateInstallationStatus(inst.id, 'verified')
                                    }
                                    className="px-2.5 py-1.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-700 hover:bg-emerald-100 font-semibold transition-colors"
                                  >
                                    Approve
                                  </button>
                                )}
                                {inst.status !== 'rejected' && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      onUpdateInstallationStatus(inst.id, 'rejected')
                                    }
                                    className="px-2.5 py-1.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 hover:bg-rose-100 font-semibold transition-colors"
                                  >
                                    Reject
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </section>
              </div>
            )}

            {/* =============================================================== */}
            {/* TAB 3: REWARDS & REDEMPTIONS (WITH CHOOSE IMAGE UPLOAD)         */}
            {/* =============================================================== */}
            {activeTab === 'rewards' && (
              <div className="space-y-6">
                {/* Redemption Requests Approval Queue */}
                <section className="rounded-2xl bg-white border border-[#d5e0ec] shadow-sm overflow-hidden">
                  <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-2">
                    <div>
                      <h2 className="text-base font-bold text-slate-900">
                        សំណើដោះដូររង្វាន់របស់ជាង (Redemption Requests)
                      </h2>
                      <p className="text-xs text-slate-500 mt-0.5">
                        អនុម័ត (Approved / Paid) ឬ បដិសេធសំណើដោះដូរ (សងពិន្ទុវិញដោយស្វ័យប្រវត្តិ)
                      </p>
                    </div>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                          <th className="py-3 px-4 font-semibold">Ref / Date</th>
                          <th className="py-3 px-4 font-semibold">Technician</th>
                          <th className="py-3 px-4 font-semibold">Reward &amp; Note</th>
                          <th className="py-3 px-4 font-semibold text-right">Points</th>
                          <th className="py-3 px-4 font-semibold">Status</th>
                          <th className="py-3 px-4 font-semibold text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {state.redemptions.map((req) => (
                          <tr
                            key={req.id}
                            className="hover:bg-slate-50 transition-colors"
                          >
                            <td className="py-3 px-4 font-mono font-semibold text-slate-900 whitespace-nowrap">
                              {req.referenceCode}
                              <span className="block text-[10.5px] font-normal text-slate-500">
                                {req.redeemedAt}
                              </span>
                            </td>
                            <td className="py-3 px-4 text-slate-700 whitespace-nowrap font-medium">
                              {req.technicianName}
                            </td>
                            <td className="py-3 px-4 text-slate-800">
                              <span className="font-semibold block">{req.rewardTitle}</span>
                              {req.fulfillmentNote && (
                                <span className="text-[11px] text-slate-500">
                                  {req.fulfillmentNote}
                                </span>
                              )}
                            </td>
                            <td className="py-3 px-4 font-mono text-right text-[#2b5278] font-bold tabular-nums whitespace-nowrap">
                              {req.pointsCost.toLocaleString('en-US')} Pts
                            </td>
                            <td className="py-3 px-4 whitespace-nowrap">
                              {req.status === 'approved' ? (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 border border-emerald-200 text-emerald-700 font-semibold">
                                  <CheckCircle2 className="w-3.5 h-3.5" />
                                  <span>Approved / Paid</span>
                                </span>
                              ) : req.status === 'rejected' ? (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-rose-50 border border-rose-200 text-rose-700 font-semibold">
                                  <XCircle className="w-3.5 h-3.5" />
                                  <span>Rejected</span>
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#e8eff5] border border-[#b8c7d9] text-[#1e293b] font-semibold">
                                  <Clock className="w-3.5 h-3.5" />
                                  <span>Pending</span>
                                </span>
                              )}
                            </td>
                            <td className="py-3 px-4 text-right whitespace-nowrap">
                              <div className="inline-flex items-center gap-1.5">
                                {req.status !== 'approved' && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      onUpdateRedemptionStatus(req.id, 'approved')
                                    }
                                    className="px-2.5 py-1.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-700 hover:bg-emerald-100 font-semibold transition-colors"
                                  >
                                    Approve / Paid
                                  </button>
                                )}
                                {req.status !== 'rejected' && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      onUpdateRedemptionStatus(req.id, 'rejected')
                                    }
                                    className="px-2.5 py-1.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 hover:bg-rose-100 font-semibold transition-colors"
                                  >
                                    Reject
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </section>

                {/* Add / Edit Reward Form */}
                <form
                  onSubmit={handleSaveReward}
                  className="rounded-2xl bg-white border border-[#d5e0ec] shadow-sm p-5 space-y-4"
                >
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-bold text-slate-900">
                      {editingRewardId
                        ? 'កែសម្រួលរង្វាន់ (Edit Reward)'
                        : 'បន្ថែមរង្វាន់ថ្មី (Add Reward to Catalog)'}
                    </h3>
                    {editingRewardId && (
                      <button
                        type="button"
                        onClick={resetRewardForm}
                        className="text-xs font-medium text-slate-600 hover:text-slate-900 px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 transition-colors"
                      >
                        បោះបង់
                      </button>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                    <div className="space-y-1 sm:col-span-2">
                      <label className="text-xs text-slate-700 font-semibold">
                        ឈ្មោះរង្វាន់ (Reward Title) *
                      </label>
                      <input
                        type="text"
                        required
                        value={rewTitleKm}
                        onChange={(e) => setRewTitleKm(e.target.value)}
                        placeholder="ឧ. កាស Bluetooth LG Tone Free"
                        className="w-full min-h-[42px] rounded-xl bg-slate-50 border border-slate-300 text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-[#2b5278] focus:outline-none px-3 text-xs"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs text-slate-700 font-semibold">
                        ពិន្ទុត្រូវការ (Points)
                      </label>
                      <input
                        type="number"
                        min={10}
                        value={rewPoints}
                        onChange={(e) => setRewPoints(e.target.value)}
                        className="w-full min-h-[42px] rounded-xl bg-slate-50 border border-slate-300 text-slate-900 focus:bg-white focus:border-[#2b5278] focus:outline-none px-3 text-xs font-mono"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs text-slate-700 font-semibold">
                        ចំនួនស្តុក (Stock)
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={rewStock}
                        onChange={(e) => setRewStock(e.target.value)}
                        className="w-full min-h-[42px] rounded-xl bg-slate-50 border border-slate-300 text-slate-900 focus:bg-white focus:border-[#2b5278] focus:outline-none px-3 text-xs font-mono"
                      />
                    </div>
                    <div className="space-y-1 sm:col-span-3">
                      <label className="text-xs text-slate-700 font-semibold">
                        ការពិពណ៌នា (Description)
                      </label>
                      <input
                        type="text"
                        value={rewDescKm}
                        onChange={(e) => setRewDescKm(e.target.value)}
                        placeholder="ផ្ទេរតាមគណនី ABA ឬ មកទទួលនៅសាខា GGear"
                        className="w-full min-h-[42px] rounded-xl bg-slate-50 border border-slate-300 text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-[#2b5278] focus:outline-none px-3 text-xs"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs text-slate-700 font-semibold">
                        ប្រភេទ (Category)
                      </label>
                      <select
                        value={rewCategory}
                        onChange={(e) =>
                          setRewCategory(
                            e.target.value as 'apparel' | 'voucher' | 'gear'
                          )
                        }
                        className="w-full min-h-[42px] rounded-xl bg-slate-50 border border-slate-300 text-slate-900 focus:bg-white focus:border-[#2b5278] focus:outline-none px-3 text-xs"
                      >
                        <option value="apparel">Apparel</option>
                        <option value="voucher">Cash Voucher</option>
                        <option value="gear">Tool / Gear</option>
                      </select>
                    </div>

                    {/* Choose Image File Input + Direct URL + Preview */}
                    <div className="space-y-1.5 sm:col-span-2 lg:col-span-4 pt-1">
                      <label className="block text-xs text-slate-700 font-semibold">
                        រូបភាពរង្វាន់ (Reward Image · Choose File ឬ ដាក់ Link URL)
                      </label>
                      <div className="flex flex-col sm:flex-row items-start sm:items-center gap-3 p-3 rounded-xl bg-[#f4f7fa] border border-[#b8c7d9]">
                        {/* Thumbnail Preview Box */}
                        <div className="relative w-16 h-16 rounded-xl bg-white border border-[#b8c7d9] overflow-hidden flex items-center justify-center shrink-0">
                          {rewImagePreview ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={rewImagePreview}
                              alt="Reward preview"
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <Gift className="w-6 h-6 text-[#2b5278]/50" />
                          )}
                        </div>

                        {/* Choose File Button + URL Input */}
                        <div className="flex-1 min-w-0 w-full space-y-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <input
                              ref={rewardFileInputRef}
                              type="file"
                              accept="image/*"
                              onChange={handleRewardFileChange}
                              className="hidden"
                              id="reward-image-file-input"
                            />
                            <label
                              htmlFor="reward-image-file-input"
                              className="cursor-pointer min-h-[36px] px-3 py-1.5 rounded-lg bg-[#e8eff5] hover:bg-[#dce6f0] border border-[#b8c7d9] text-xs font-bold text-[#1e293b] inline-flex items-center gap-1.5 transition-colors"
                            >
                              <ImagePlus className="w-3.5 h-3.5 text-[#2b5278]" />
                              <span>
                                {rewImageFile ? 'ប្តូររូបភាពផ្សេង' : 'Choose Image (រើសរូបភាព)'}
                              </span>
                            </label>

                            {rewImageFile && (
                              <span className="text-[11px] font-mono text-[#2b5278] truncate max-w-[200px]">
                                {rewImageFile.name}
                              </span>
                            )}

                            {(rewImagePreview || rewImageUrl) && (
                              <button
                                type="button"
                                onClick={() => {
                                  setRewImageFile(null);
                                  setRewImageUrl('');
                                  setRewImagePreview('');
                                  if (rewardFileInputRef.current) {
                                    rewardFileInputRef.current.value = '';
                                  }
                                }}
                                className="px-2 py-1 rounded-lg bg-rose-50 border border-rose-200 text-[11px] font-semibold text-rose-700 hover:bg-rose-100 inline-flex items-center gap-1"
                              >
                                <X className="w-3 h-3" />
                                <span>លុបរូប</span>
                              </button>
                            )}
                          </div>

                          <input
                            type="text"
                            value={rewImageUrl}
                            onChange={(e) => {
                              setRewImageUrl(e.target.value);
                              if (!rewImageFile) {
                                setRewImagePreview(e.target.value.trim());
                              }
                            }}
                            placeholder="ឬ បិទភ្ជាប់ Link រូបភាពផ្ទាល់ (https://...)"
                            className="w-full min-h-[36px] rounded-lg bg-white border border-slate-300 text-slate-900 placeholder:text-slate-400 focus:border-[#2b5278] focus:outline-none px-2.5 text-xs font-mono"
                          />
                        </div>
                      </div>

                      {rewImageError && (
                        <div
                          role="alert"
                          className="flex items-start gap-2 rounded-xl bg-rose-50 border border-rose-200 px-3 py-2 text-xs text-rose-800"
                        >
                          <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                          <span>{rewImageError}</span>
                        </div>
                      )}
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={isSavingReward || !isSupabaseConfigured}
                    className="min-h-[44px] px-4 py-2 rounded-xl bg-[#2b5278] hover:bg-[#224261] text-white text-xs font-bold inline-flex items-center gap-2 transition-colors shadow-sm disabled:opacity-60"
                  >
                    {isSavingReward ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Plus className="w-4 h-4" />
                    )}
                    <span>
                      {isSavingReward
                        ? 'កំពុង Upload & រក្សាទុក...'
                        : editingRewardId
                          ? 'រក្សាទុករង្វាន់ (Update Reward)'
                          : 'បន្ថែមរង្វាន់ (Add Reward)'}
                    </span>
                  </button>
                </form>

                {/* Rewards Catalog List */}
                <section className="rounded-2xl bg-white border border-[#d5e0ec] shadow-sm divide-y divide-slate-100">
                  {state.rewards.map((reward) => {
                    const thumbSrc = resolveRewardImageString(reward.image);
                    return (
                      <div
                        key={reward.id}
                        className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="w-12 h-12 rounded-xl bg-[#e8eff5] border border-[#b8c7d9] overflow-hidden flex items-center justify-center shrink-0">
                            {thumbSrc ? (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img
                                src={thumbSrc}
                                alt={reward.titleKm}
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              <Gift className="w-5 h-5 text-[#2b5278]" />
                            )}
                          </div>
                          <div className="min-w-0">
                            <p className="text-sm font-bold text-slate-900 truncate">
                              {reward.titleKm}
                            </p>
                            <p className="text-xs text-slate-600 mt-0.5 line-clamp-1">
                              {reward.descriptionKm}
                            </p>
                          </div>
                        </div>
                        <div className="flex items-center justify-end gap-4 shrink-0">
                          <div className="text-right font-mono tabular-nums">
                            <p className="text-sm font-bold text-[#2b5278]">
                              {reward.pointsCost.toLocaleString('en-US')} Pts
                            </p>
                            <p className="text-[11px] text-slate-500">
                              Stock: {reward.stock}
                            </p>
                          </div>
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => handleEditReward(reward)}
                              aria-label={`Edit ${reward.titleKm}`}
                              className="p-2 rounded-lg bg-slate-50 border border-slate-200 text-slate-600 hover:text-[#2b5278] hover:bg-[#e8eff5]"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onDeleteReward(reward.id)}
                              aria-label={`Delete ${reward.titleKm}`}
                              className="p-2 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 hover:bg-rose-100"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </section>
              </div>
            )}

            {/* =============================================================== */}
            {/* TAB 4: CHECKLIST & VIDEO TRAINING CMS                           */}
            {/* =============================================================== */}
            {activeTab === 'tech' && (
              <div className="space-y-6">
                {/* Training Videos CMS */}
                <div className="rounded-2xl bg-white border border-[#d5e0ec] shadow-sm p-5 space-y-5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Video className="w-5 h-5 text-[#2b5278]" />
                      <div>
                        <h2 className="text-base font-bold text-slate-900">
                          គ្រប់គ្រងវីដេអូបង្រៀន (LG RAC Video Training CMS)
                        </h2>
                        <p className="text-xs text-slate-500 mt-0.5">
                          បន្ថែម ឬ កែប្រែតំណភ្ជាប់ YouTube, Vimeo ឬ ឯកសារ HTTPS .mp4
                        </p>
                      </div>
                    </div>
                    {editingVideoId && (
                      <button
                        type="button"
                        onClick={resetVideoForm}
                        className="text-xs font-medium text-slate-600 hover:text-slate-900 px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 transition-colors"
                      >
                        បោះបង់
                      </button>
                    )}
                  </div>

                  <form onSubmit={handleSaveVideo} className="space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                      <div className="space-y-1">
                        <label className="text-xs text-slate-700 font-semibold">
                          ភាគទី (Episode #)
                        </label>
                        <input
                          type="number"
                          min={1}
                          value={vidEpisode}
                          onChange={(e) => setVidEpisode(e.target.value)}
                          className="w-full min-h-[42px] rounded-xl bg-slate-50 border border-slate-300 text-slate-900 focus:bg-white focus:border-[#2b5278] focus:outline-none px-3 text-xs font-mono"
                        />
                      </div>
                      <div className="space-y-1 sm:col-span-2">
                        <label className="text-xs text-slate-700 font-semibold">
                          ចំណងជើងវីដេអូ (Khmer Title) *
                        </label>
                        <input
                          type="text"
                          required
                          value={vidTitleKm}
                          onChange={(e) => setVidTitleKm(e.target.value)}
                          placeholder="Ep. 6 — ការសម្អាតម៉ាស៊ីនត្រជាក់ Inverter"
                          className="w-full min-h-[42px] rounded-xl bg-slate-50 border border-slate-300 text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-[#2b5278] focus:outline-none px-3 text-xs"
                        />
                      </div>
                      <div className="space-y-1">
                        <label className="text-xs text-slate-700 font-semibold">
                          រយៈពេល (Duration)
                        </label>
                        <input
                          type="text"
                          value={vidDuration}
                          onChange={(e) => setVidDuration(e.target.value)}
                          placeholder="22 Min"
                          className="w-full min-h-[42px] rounded-xl bg-slate-50 border border-slate-300 text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-[#2b5278] focus:outline-none px-3 text-xs"
                        />
                      </div>
                      <div className="space-y-1 sm:col-span-3">
                        <label className="text-xs text-slate-700 font-semibold">
                          តំណភ្ជាប់វីដេអូ (YouTube / Vimeo / HTTPS MP4 URL) *
                        </label>
                        <input
                          type="url"
                          required
                          value={vidUrl}
                          onChange={(e) => {
                            setVidUrl(e.target.value);
                            setVidUrlError(null);
                          }}
                          placeholder="https://www.youtube.com/watch?v=aqz-KE-bpKQ"
                          className="w-full min-h-[42px] rounded-xl bg-slate-50 border border-slate-300 text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-[#2b5278] focus:outline-none px-3 text-xs font-mono"
                        />
                      </div>
                      <div className="space-y-1">
                        <label className="text-xs text-slate-700 font-semibold">
                          ប្រភេទ (Category)
                        </label>
                        <input
                          type="text"
                          value={vidCategory}
                          onChange={(e) => setVidCategory(e.target.value)}
                          className="w-full min-h-[42px] rounded-xl bg-slate-50 border border-slate-300 text-slate-900 focus:bg-white focus:border-[#2b5278] focus:outline-none px-3 text-xs"
                        />
                      </div>
                      <div className="space-y-1 sm:col-span-2 lg:col-span-4">
                        <label className="text-xs text-slate-700 font-semibold">
                          សេចក្តីសង្ខេបបច្ចេកទេស (Technical Summary)
                        </label>
                        <input
                          type="text"
                          value={vidSummaryKm}
                          onChange={(e) => setVidSummaryKm(e.target.value)}
                          placeholder="ការណែនាំអំពីជំហានសុវត្ថិភាព និង ឧបករណ៍ស្តង់ដារ LG"
                          className="w-full min-h-[42px] rounded-xl bg-slate-50 border border-slate-300 text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-[#2b5278] focus:outline-none px-3 text-xs"
                        />
                      </div>
                    </div>

                    {vidUrlError && (
                      <div
                        role="alert"
                        className="flex items-center gap-2 rounded-xl bg-rose-50 border border-rose-200 px-3 py-2 text-xs text-rose-800"
                      >
                        <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                        <span>{vidUrlError}</span>
                      </div>
                    )}

                    {videoAlert && (
                      <div
                        role={videoAlert.type === 'error' ? 'alert' : 'status'}
                        className={`flex items-start gap-2 rounded-xl px-3 py-2.5 text-xs border ${
                          videoAlert.type === 'success'
                            ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                            : 'bg-rose-50 border-rose-200 text-rose-800'
                        }`}
                      >
                        {videoAlert.type === 'success' ? (
                          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                        ) : (
                          <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                        )}
                        <span>{videoAlert.message}</span>
                      </div>
                    )}

                    <button
                      type="submit"
                      disabled={isSavingVideo || !isSupabaseConfigured}
                      className="min-h-[44px] px-4 py-2 rounded-xl bg-[#2b5278] hover:bg-[#224261] text-white text-xs font-bold inline-flex items-center gap-2 transition-colors disabled:opacity-60"
                    >
                      {isSavingVideo ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <Plus className="w-4 h-4" />
                      )}
                      <span>
                        {isSavingVideo
                          ? 'កំពុងរក្សាទុកទៅ Supabase...'
                          : editingVideoId
                            ? 'រក្សាទុកវីដេអូ (Update Video)'
                            : 'បន្ថែមវីដេអូបង្រៀន (Add Video)'}
                      </span>
                    </button>
                  </form>

                  <div className="divide-y divide-slate-100 border-t border-slate-200 pt-2">
                    {state.trainingVideos.length === 0 ? (
                      <p className="py-4 text-center text-xs text-slate-500">
                        មិនទាន់មានវីដេអូក្នុងតារាង training_videos នៅឡើយទេ
                      </p>
                    ) : (
                      state.trainingVideos.map((vid) => {
                        const isDeletingThis = deletingVideoId === vid.id;
                        return (
                          <div
                            key={vid.id}
                            className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                          >
                            <div className="min-w-0">
                              <p className="text-xs font-bold text-slate-900">
                                {vid.titleKm}
                              </p>
                              <p className="text-[11px] text-slate-500 mt-0.5">
                                Ep. {vid.episodeNumber} · {vid.durationLabel} ·{' '}
                                {vid.categoryLabel}
                              </p>
                              <p className="text-[11px] font-mono text-slate-400 truncate mt-0.5">
                                {vid.videoUrl}
                              </p>
                            </div>
                            <div className="inline-flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                onClick={() => handleEditVideo(vid)}
                                disabled={isDeletingThis}
                                aria-label={`Edit ${vid.titleKm}`}
                                className="p-2 rounded-lg bg-slate-50 border border-slate-200 text-slate-600 hover:text-[#2b5278] hover:bg-[#e8eff5] disabled:opacity-50"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleDeleteVideo(vid.id)}
                                disabled={isDeletingThis || !isSupabaseConfigured}
                                aria-label={`Delete ${vid.titleKm}`}
                                className="p-2 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 hover:bg-rose-100 disabled:opacity-50"
                              >
                                {isDeletingThis ? (
                                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                ) : (
                                  <Trash2 className="w-3.5 h-3.5" />
                                )}
                              </button>
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>

                {/* R32 Installation Checklist CMS */}
                <div className="rounded-2xl bg-white border border-[#d5e0ec] shadow-sm p-5 space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <ClipboardCheck className="w-5 h-5 text-emerald-600" />
                      <h3 className="text-sm font-bold text-slate-900">
                        គ្រប់គ្រងបញ្ជីត្រួតពិនិត្យស្តង់ដារដំឡើង R32 (Checklist CMS)
                      </h3>
                    </div>
                    {editingCheckId && (
                      <button
                        type="button"
                        onClick={resetChecklistForm}
                        className="text-xs font-medium text-slate-600 hover:text-slate-900 px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 transition-colors"
                      >
                        បោះបង់
                      </button>
                    )}
                  </div>

                  <form
                    onSubmit={handleSaveChecklist}
                    className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end"
                  >
                    <div className="space-y-1 sm:col-span-2">
                      <label className="text-xs text-slate-700 font-semibold">
                        ចំណុចត្រួតពិនិត្យ (Checklist Text) *
                      </label>
                      <input
                        type="text"
                        required
                        value={checkTextKm}
                        onChange={(e) => setCheckTextKm(e.target.value)}
                        placeholder="៤. ត្រួតពិនិត្យការលេចធ្លាយទុយោបង្ហូរទឹក (Drainage Test)"
                        className="w-full min-h-[42px] rounded-xl bg-slate-50 border border-slate-300 text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-[#2b5278] focus:outline-none px-3 text-xs"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs text-slate-700 font-semibold">
                        កំណត់សម្គាល់បច្ចេកទេស (Spec Note)
                      </label>
                      <input
                        type="text"
                        value={checkSpecNote}
                        onChange={(e) => setCheckSpecNote(e.target.value)}
                        placeholder="Gravity slope >= 1/100"
                        className="w-full min-h-[42px] rounded-xl bg-slate-50 border border-slate-300 text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-[#2b5278] focus:outline-none px-3 text-xs font-mono"
                      />
                    </div>
                    <div className="sm:col-span-3">
                      <button
                        type="submit"
                        disabled={isSavingChecklist || !isSupabaseConfigured}
                        className="min-h-[42px] px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors disabled:opacity-60"
                      >
                        {isSavingChecklist ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                          <Plus className="w-4 h-4" />
                        )}
                        <span>
                          {isSavingChecklist
                            ? 'កំពុងរក្សាទុក...'
                            : editingCheckId
                              ? 'រក្សាទុកចំណុចត្រួតពិនិត្យ'
                              : 'បន្ថែមចំណុចត្រួតពិនិត្យ'}
                        </span>
                      </button>
                    </div>
                  </form>

                  <div className="divide-y divide-slate-100 border-t border-slate-200 pt-2">
                    {state.checklistItems.map((item) => (
                      <div
                        key={item.id}
                        className="py-3 flex items-center justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-slate-900">
                            {item.textKm}
                          </p>
                          <p className="text-[11px] font-mono text-slate-500 mt-0.5">
                            {item.specNote}
                          </p>
                        </div>
                        <div className="inline-flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleEditChecklist(item)}
                            aria-label={`Edit ${item.textKm}`}
                            className="p-2 rounded-lg bg-slate-50 border border-slate-200 text-slate-600 hover:text-[#2b5278] hover:bg-[#e8eff5]"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteChecklistItem(item.id)}
                            aria-label={`Delete ${item.textKm}`}
                            className="p-2 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 hover:bg-rose-100"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* =============================================================== */}
            {/* TAB 5: TECHNICIANS MANAGEMENT (ADD + PENDING APPROVAL + LIST)   */}
            {/* =============================================================== */}
            {activeTab === 'technicians' && (
              <div className="space-y-6">
                {techAlert && (
                  <div
                    role={techAlert.type === 'error' ? 'alert' : 'status'}
                    className={`flex items-start gap-2.5 rounded-2xl px-4 py-3 text-xs border shadow-2xs ${
                      techAlert.type === 'success'
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                        : 'bg-rose-50 border-rose-200 text-rose-900'
                    }`}
                  >
                    {techAlert.type === 'success' ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                    ) : (
                      <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                    )}
                    <span className="font-medium">{techAlert.message}</span>
                  </div>
                )}

                {/* Pending Registration Approval Queue */}
                {pendingTechnicians.length > 0 && (
                  <section className="rounded-2xl bg-white border-2 border-amber-300 shadow-sm overflow-hidden">
                    <div className="px-5 py-3.5 bg-amber-50 border-b border-amber-200 flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <UserCheck className="w-5 h-5 text-amber-700" />
                        <div>
                          <h2 className="text-sm font-bold text-amber-950">
                            សំណើចុះឈ្មោះជាងថ្មីរង់ចាំការអនុម័ត ({pendingTechnicians.length})
                          </h2>
                          <p className="text-[11px] text-amber-800">
                            ពិនិត្យព័ត៌មានជាងដែលបាន Register ហើយចុច Approve ដើម្បីអនុញ្ញាតឱ្យប្រើប្រាស់កម្មវិធី
                          </p>
                        </div>
                      </div>
                    </div>

                    <div className="divide-y divide-amber-100">
                      {pendingTechnicians.map((tech) => {
                        const isBusy = updatingApprovalId === tech.id;
                        return (
                          <div
                            key={tech.id}
                            className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-amber-50/30"
                          >
                            <div className="min-w-0">
                              <div className="flex items-center gap-2">
                                <p className="text-sm font-bold text-slate-900">
                                  {tech.displayName}
                                </p>
                                <span className="px-2 py-0.5 rounded-md bg-amber-100 border border-amber-300 text-[10.5px] font-bold text-amber-900">
                                  Pending Approval
                                </span>
                              </div>
                              <p className="text-xs text-slate-600 font-mono mt-1">
                                លេខទូរស័ព្ទ៖ {tech.phone}{' '}
                                {tech.username ? `· @${tech.username}` : ''}
                              </p>
                            </div>

                            <div className="flex items-center gap-2 shrink-0">
                              <button
                                type="button"
                                disabled={isBusy || !isSupabaseConfigured}
                                onClick={() =>
                                  void handleTechnicianApproval(tech, 'approved')
                                }
                                className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors disabled:opacity-60"
                              >
                                {isBusy ? (
                                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                ) : (
                                  <CheckCircle2 className="w-3.5 h-3.5" />
                                )}
                                <span>Approve (អនុម័ត)</span>
                              </button>

                              <button
                                type="button"
                                disabled={isBusy || !isSupabaseConfigured}
                                onClick={() =>
                                  void handleTechnicianApproval(tech, 'rejected')
                                }
                                className="min-h-[38px] px-3 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors disabled:opacity-60"
                              >
                                <XCircle className="w-3.5 h-3.5" />
                                <span>Reject</span>
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </section>
                )}

                {/* Direct Add Technician Collapsible Form */}
                {showAddTechForm && (
                  <form
                    onSubmit={handleCreateTechnicianSubmit}
                    className="rounded-2xl bg-white border border-[#2b5278] shadow-sm p-5 space-y-4"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <UserPlus className="w-5 h-5 text-[#2b5278]" />
                        <div>
                          <h3 className="text-sm font-bold text-slate-900">
                            បន្ថែមគណនីជាងថ្មីដោយផ្ទាល់ (Add New Technician)
                          </h3>
                          <p className="text-xs text-slate-500">
                            គណនីដែលបង្កើតដោយ Admin នឹងត្រូវបានអនុម័ត (Approved) និងរក្សាទុកក្នុង Supabase ភ្លាមៗ
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setShowAddTechForm(false)}
                        className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-600"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                      <div className="space-y-1 sm:col-span-2">
                        <label className="text-xs text-slate-700 font-semibold">
                          ឈ្មោះពេញរបស់ជាង (Full Name) *
                        </label>
                        <input
                          type="text"
                          required
                          value={newTechName}
                          onChange={(e) => setNewTechName(e.target.value)}
                          placeholder="ឧ. សុខា ម៉ាស៊ីនត្រជាក់ (Sokha Aircon)"
                          className="w-full min-h-[42px] rounded-xl bg-slate-50 border border-slate-300 text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-[#2b5278] focus:outline-none px-3 text-xs"
                        />
                      </div>

                      <div className="space-y-1">
                        <label className="text-xs text-slate-700 font-semibold">
                          លេខទូរស័ព្ទ (Phone) *
                        </label>
                        <input
                          type="tel"
                          required
                          value={newTechPhone}
                          onChange={(e) => setNewTechPhone(e.target.value)}
                          placeholder="012345678"
                          className="w-full min-h-[42px] rounded-xl bg-slate-50 border border-slate-300 text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-[#2b5278] focus:outline-none px-3 text-xs font-mono"
                        />
                      </div>

                      <div className="space-y-1">
                        <label className="text-xs text-slate-700 font-semibold">
                          Telegram Username
                        </label>
                        <input
                          type="text"
                          value={newTechUsername}
                          onChange={(e) => setNewTechUsername(e.target.value)}
                          placeholder="@sokha_tech"
                          className="w-full min-h-[42px] rounded-xl bg-slate-50 border border-slate-300 text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-[#2b5278] focus:outline-none px-3 text-xs font-mono"
                        />
                      </div>

                      <div className="space-y-1">
                        <label className="text-xs text-slate-700 font-semibold">
                          កម្រិត Tier &amp; ពិន្ទុដើម
                        </label>
                        <div className="flex gap-1.5">
                          <select
                            value={newTechTier}
                            onChange={(e) =>
                              setNewTechTier(e.target.value as TechnicianTier)
                            }
                            className="min-h-[42px] rounded-xl bg-[#e8eff5] border border-[#b8c7d9] px-2 text-xs font-bold text-[#1e293b] focus:bg-white focus:border-[#2b5278] focus:outline-none"
                          >
                            <option value="Silver">Silver</option>
                            <option value="Gold">Gold</option>
                            <option value="VIP">VIP</option>
                          </select>
                          <input
                            type="number"
                            min={0}
                            value={newTechPoints}
                            onChange={(e) => setNewTechPoints(e.target.value)}
                            placeholder="0 Pts"
                            className="w-full min-h-[42px] rounded-xl bg-slate-50 border border-slate-300 px-2.5 text-xs font-mono text-right text-slate-900 focus:bg-white focus:border-[#2b5278] focus:outline-none"
                          />
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setShowAddTechForm(false)}
                        className="min-h-[40px] px-3.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-slate-700"
                      >
                        បោះបង់
                      </button>
                      <button
                        type="submit"
                        disabled={isCreatingTech || !isSupabaseConfigured}
                        className="min-h-[40px] px-4 rounded-xl bg-[#2b5278] hover:bg-[#224261] text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors disabled:opacity-60"
                      >
                        {isCreatingTech ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                          <Save className="w-4 h-4" />
                        )}
                        <span>
                          {isCreatingTech
                            ? 'កំពុងរក្សាទុក...'
                            : 'រក្សាទុកគណនីជាង (Save to Supabase)'}
                        </span>
                      </button>
                    </div>
                  </form>
                )}

                {/* Approved / Existing Technicians Directory */}
                <section className="rounded-2xl bg-white border border-[#d5e0ec] shadow-sm overflow-hidden">
                  <div className="px-5 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <h2 className="text-base font-bold text-slate-900">
                        គ្រប់គ្រងគណនីជាង (Technicians Management)
                      </h2>
                      <p className="text-xs text-slate-500 mt-0.5">
                        កែសម្រួលពិន្ទុ និង តំឡើង/បន្ថយកម្រិតសមាជិក (Silver / Gold / VIP)
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <div className="relative w-full sm:w-56">
                        <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400" />
                        <input
                          type="text"
                          value={techSearch}
                          onChange={(e) => setTechSearch(e.target.value)}
                          placeholder="ស្វែងរកឈ្មោះ ឬ លេខទូរស័ព្ទ..."
                          className="w-full min-h-[38px] rounded-xl bg-slate-50 border border-slate-300 pl-8 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-[#2b5278] focus:outline-none"
                        />
                      </div>

                      {!showAddTechForm && (
                        <button
                          type="button"
                          onClick={() => {
                            setTechAlert(null);
                            setShowAddTechForm(true);
                          }}
                          className="min-h-[38px] px-3.5 py-2 rounded-xl bg-[#2b5278] hover:bg-[#224261] text-white text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
                        >
                          <UserPlus className="w-3.5 h-3.5" />
                          <span>បន្ថែមជាងថ្មី (Add Technician)</span>
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="divide-y divide-slate-100">
                    {filteredTechnicians.length === 0 ? (
                      <p className="py-8 text-center text-xs text-slate-500">
                        មិនមានគណនីជាងដែលត្រូវនឹងការស្វែងរកទេ
                      </p>
                    ) : (
                      filteredTechnicians.map((tech) => {
                        const draftValue =
                          pointsDrafts[tech.id] ?? String(tech.points);

                        return (
                          <div
                            key={tech.id}
                            className="p-4 flex flex-col md:flex-row md:items-center justify-between gap-4 hover:bg-slate-50/70 transition-colors"
                          >
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-2">
                                <p className="text-sm font-bold text-slate-900">
                                  {tech.displayName}
                                </p>
                                <span className="px-2 py-0.5 rounded-md bg-[#e8eff5] border border-[#b8c7d9] text-[11px] font-mono font-semibold text-[#1e293b] inline-flex items-center gap-1">
                                  <Award className="w-3 h-3 text-[#2b5278]" />
                                  {tech.tierName}
                                </span>
                                {tech.status === 'rejected' && (
                                  <span className="px-2 py-0.5 rounded-md bg-rose-50 border border-rose-200 text-[10.5px] font-semibold text-rose-700">
                                    Rejected
                                  </span>
                                )}
                              </div>
                              <p className="text-xs text-slate-500 font-mono mt-1">
                                {tech.phone} · @{tech.username || 'technician'} ·{' '}
                                {tech.totalInstallations} installs ·{' '}
                                {tech.totalRedeemed} redeemed
                              </p>
                            </div>

                            <div className="flex flex-wrap items-center gap-2.5">
                              {/* Tier Selector */}
                              <select
                                aria-label={`Tier for ${tech.displayName}`}
                                value={tech.tierName}
                                onChange={(e) =>
                                  onUpdateTechnician(tech.id, {
                                    tierName: e.target.value as TechnicianTier,
                                  })
                                }
                                className="min-h-[38px] rounded-xl bg-[#e8eff5] border border-[#b8c7d9] px-2.5 text-xs font-bold text-[#1e293b] focus:bg-white focus:border-[#2b5278] focus:outline-none"
                              >
                                <option value="Silver">Silver</option>
                                <option value="Gold">Gold</option>
                                <option value="VIP">VIP</option>
                              </select>

                              {/* Quick Adjust & Exact Points Input */}
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => {
                                    const next = Math.max(0, tech.points - 100);
                                    setPointsDrafts((prev) => ({
                                      ...prev,
                                      [tech.id]: String(next),
                                    }));
                                    onUpdateTechnician(tech.id, { points: next });
                                  }}
                                  className="min-h-[38px] px-2.5 rounded-xl bg-rose-50 border border-rose-200 text-xs font-mono font-semibold text-rose-700 hover:bg-rose-100 transition-colors"
                                >
                                  -100
                                </button>

                                <input
                                  type="number"
                                  min={0}
                                  aria-label={`Points for ${tech.displayName}`}
                                  value={draftValue}
                                  onChange={(e) =>
                                    setPointsDrafts((prev) => ({
                                      ...prev,
                                      [tech.id]: e.target.value,
                                    }))
                                  }
                                  className="w-24 min-h-[38px] rounded-xl bg-slate-50 border border-slate-300 px-2.5 text-xs font-mono font-bold text-[#2b5278] text-right tabular-nums focus:bg-white focus:border-[#2b5278] focus:outline-none"
                                />

                                <button
                                  type="button"
                                  onClick={() => {
                                    const next = tech.points + 100;
                                    setPointsDrafts((prev) => ({
                                      ...prev,
                                      [tech.id]: String(next),
                                    }));
                                    onUpdateTechnician(tech.id, { points: next });
                                  }}
                                  className="min-h-[38px] px-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-mono font-semibold text-emerald-700 hover:bg-emerald-100 transition-colors"
                                >
                                  +100
                                </button>

                                <button
                                  type="button"
                                  onClick={() =>
                                    onUpdateTechnician(tech.id, {
                                      points: Math.max(0, Number(draftValue) || 0),
                                    })
                                  }
                                  className="min-h-[38px] px-3 rounded-xl bg-[#2b5278] hover:bg-[#224261] text-white text-xs font-bold transition-colors"
                                >
                                  Save
                                </button>
                              </div>
                            </div>
                          </div>
                        );
                      })
                    )}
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
