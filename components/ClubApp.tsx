'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ShieldCheck } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import AdminDashboard from '@/components/AdminDashboard';
import BottomNav from '@/components/BottomNav';
import HeaderProfile from '@/components/HeaderProfile';
import HomeTab from '@/components/HomeTab';
import LoginForm, { type LoginSubmitOutcome } from '@/components/LoginForm';
import RewardsTab from '@/components/RewardsTab';
import ScanTab from '@/components/ScanTab';
import TechHubTab from '@/components/TechHubTab';
import ToastStack from '@/components/ToastStack';
import { useTelegram } from '@/hooks/useTelegram';
import { getTierLabelKm } from '@/lib/clubData';
import {
  claimInitialRolePassword,
  claimSerialNumber,
  createEmptyClubState,
  createTechnicianInSupabase,
  deleteChecklistItemFromSupabase,
  deleteRacModelFromSupabase,
  deleteRewardFromSupabase,
  deleteTrainingVideoFromSupabase,
  fetchAuthSession,
  fetchLiveClubState,
  isSupabaseConfigured,
  redeemReward,
  resetChecklistForTechnicianState,
  saveChecklistItemToSupabase,
  savePromoBannerToSupabase,
  saveRacModelToSupabase,
  saveRewardToSupabase,
  saveTrainingVideoToSupabase,
  signInAdmin,
  signInTechnician,
  signOutSession,
  subscribeToClubRealtime,
  toggleChecklistForTechnicianState,
  updateInstallationStatusInSupabase,
  updateRedemptionStatusInSupabase,
  updateTechnicianAccountInSupabase,
  type MutationResult,
} from '@/lib/supabaseClient';
import type {
  AuthConfigStatus,
  AuthRole,
  AuthSession,
  ChecklistItem,
  ClubState,
  InstallationStatus,
  PromoBannerConfig,
  RacModel,
  RedemptionStatus,
  RewardItem,
  TabId,
  TechnicianProfile,
  TechnicianStatus,
  TechnicianTier,
  ToastMessage,
} from '@/types/club';

export default function ClubApp() {
  const {
    hapticImpact,
    hapticNotification,
    hapticSelection,
    openNativeQrScanner,
  } = useTelegram();

  // Strictly live Supabase state (no localStorage fallback persistence)
  const [clubState, setClubState] = useState<ClubState>(() =>
    createEmptyClubState()
  );
  const [isSyncing, setIsSyncing] = useState(false);
  const [syncErrors, setSyncErrors] = useState<string[]>([]);

  // Always start unauthenticated (currentUser = null) — never auto-login
  const [currentUser, setCurrentUser] = useState<AuthSession | null>(null);
  const [authToken, setAuthToken] = useState<string | null>(null);
  const [authStatus, setAuthStatus] = useState<AuthConfigStatus | null>(null);
  const [isAdminPreviewingTech, setIsAdminPreviewingTech] = useState(false);
  const [activeTab, setActiveTab] = useState<TabId>('home');
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const checkedChecklistRef = useRef<Record<string, string[]>>({});
  const realtimeDebounceRef = useRef<number | null>(null);

  useEffect(() => {
    checkedChecklistRef.current = clubState.checkedChecklistByTech;
  }, [clubState.checkedChecklistByTech]);

  const pushToast = useCallback(
    (type: ToastMessage['type'], title: string, subtitle?: string) => {
      const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      setToasts((prev) => [...prev.slice(-2), { id, type, title, subtitle }]);
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 4500);
    },
    []
  );

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  // Fetch fresh live data directly from Supabase tables
  const refreshLiveData = useCallback(async () => {
    setIsSyncing(true);
    try {
      const result = await fetchLiveClubState(checkedChecklistRef.current);
      setClubState(result.state);
      setSyncErrors(result.errors);
    } finally {
      setIsSyncing(false);
    }
  }, []);

  // Restore existing explicitly-authenticated session on mount + fetch live Supabase data
  useEffect(() => {
    let isMounted = true;

    void fetchAuthSession().then(({ session, authStatus: nextStatus }) => {
      if (!isMounted) return;
      if (nextStatus) {
        setAuthStatus(nextStatus);
      }
      if (session) {
        setCurrentUser(session);
      }
    });

    void fetchLiveClubState(checkedChecklistRef.current).then((result) => {
      if (!isMounted) return;
      setClubState(result.state);
      setSyncErrors(result.errors);
    });

    return () => {
      isMounted = false;
    };
  }, []);

  // Automatic Supabase Realtime subscription so Admin changes sync immediately to Telegram Mini App
  useEffect(() => {
    if (!isSupabaseConfigured) return;

    const unsubscribe = subscribeToClubRealtime(() => {
      if (realtimeDebounceRef.current !== null) {
        window.clearTimeout(realtimeDebounceRef.current);
      }
      realtimeDebounceRef.current = window.setTimeout(() => {
        void refreshLiveData();
      }, 250);
    });

    return () => {
      if (realtimeDebounceRef.current !== null) {
        window.clearTimeout(realtimeDebounceRef.current);
      }
      unsubscribe();
    };
  }, [refreshLiveData]);

  // Active technician profile derived from live Supabase technicians list (safe fallback when list is empty)
  const activeTechnician: TechnicianProfile = useMemo(() => {
    const targetId = currentUser?.technicianId;
    const found =
      (targetId
        ? clubState.technicians.find((t) => t.id === targetId)
        : undefined) ?? clubState.technicians[0];

    if (found) {
      return found;
    }

    return {
      id: targetId ?? 'unlinked-technician',
      telegramId: 0,
      phone: '',
      displayName: currentUser?.displayName || 'Technician',
      roleBadgeKm: 'ជាង',
      tierName: 'Silver',
      tierLabelKm: getTierLabelKm('Silver'),
      points: 0,
      totalInstallations: 0,
      totalRedeemed: 0,
    };
  }, [clubState.technicians, currentUser]);

  const technicianInstallations = useMemo(
    () =>
      clubState.installations.filter(
        (inst) => inst.technicianId === activeTechnician.id
      ),
    [clubState.installations, activeTechnician.id]
  );

  const technicianRedemptions = useMemo(
    () =>
      clubState.redemptions.filter(
        (red) => red.technicianId === activeTechnician.id
      ),
    [clubState.redemptions, activeTechnician.id]
  );

  const checkedChecklistIds =
    clubState.checkedChecklistByTech[activeTechnician.id] ?? [];

  // --- Auth Handlers ---
  const handleTechnicianSubmit = async (
    identifier: string,
    password: string
  ): Promise<LoginSubmitOutcome> => {
    const res = await signInTechnician({
      identifier,
      password,
      technicians: clubState.technicians,
    });
    if (!res.success || !res.session) {
      hapticNotification('error');
      return {
        error:
          res.error ??
          'លេខទូរស័ព្ទ/លេខសម្គាល់ជាង ឬ ពាក្យសម្ងាត់មិនត្រឹមត្រូវទេ (Invalid phone/ID or password).',
        setupRequired: res.setupRequired,
        approvalStatus: res.approvalStatus,
        canSetPassword: res.canSetPassword,
        email: res.email,
      };
    }
    hapticNotification('success');
    setCurrentUser(res.session);
    setAuthToken(res.token ?? null);
    setIsAdminPreviewingTech(false);
    setActiveTab('home');
    void refreshLiveData();
    return { error: null };
  };

  const handleRegistrationAuthSuccess = (
    session: AuthSession,
    token?: string
  ) => {
    hapticNotification('success');
    setCurrentUser(session);
    setAuthToken(token ?? null);
    setIsAdminPreviewingTech(false);
    setActiveTab('home');
    void refreshLiveData();
    pushToast(
      'success',
      'សូមស្វាគមន៍មកកាន់ LG Master Club!',
      `${session.displayName} • គណនីសកម្មហើយ`
    );
  };

  const handleTechnicianRegister = async (payload: {
    displayName: string;
    phone: string;
    username?: string;
    telegramId?: number;
  }): Promise<MutationResult<TechnicianProfile>> => {
    const res = await createTechnicianInSupabase({
      ...payload,
      tierName: 'Silver',
      initialPoints: 0,
      status: 'pending',
    });
    if (!res.success) {
      hapticNotification('error');
      return { success: false, error: res.error };
    }
    hapticNotification('success');
    await refreshLiveData();
    pushToast(
      'success',
      'បានបញ្ជូនការចុះឈ្មោះ!',
      'សូមរង់ចាំ Admin អនុម័តគណនីរបស់អ្នក'
    );
    return { success: true, data: res.data };
  };

  const handleAdminSubmit = async (
    emailOrUsername: string,
    password: string
  ): Promise<LoginSubmitOutcome> => {
    const res = await signInAdmin({ emailOrUsername, password });
    if (!res.success || !res.session) {
      hapticNotification('error');
      return {
        error:
          res.error ??
          'អ៊ីមែល/ឈ្មោះអ្នកគ្រប់គ្រង ឬ ពាក្យសម្ងាត់មិនត្រឹមត្រូវទេ (Invalid email/username or password).',
        setupRequired: res.setupRequired,
      };
    }
    hapticNotification('success');
    setCurrentUser(res.session);
    setAuthToken(res.token ?? null);
    setIsAdminPreviewingTech(false);
    void refreshLiveData();
    return { error: null };
  };

  const handleClaimInitialPassword = async (params: {
    role: AuthRole;
    adminEmail?: string;
    password: string;
  }) => {
    const res = await claimInitialRolePassword(params);
    if (res.success && res.authStatus) {
      setAuthStatus(res.authStatus);
    }
    return { success: res.success, error: res.error };
  };

  const handleLogout = async () => {
    hapticImpact('light');
    await signOutSession();
    setCurrentUser(null);
    setAuthToken(null);
    setIsAdminPreviewingTech(false);
    setActiveTab('home');
    void fetchAuthSession(null).then(({ authStatus: refreshed }) => {
      if (refreshed) setAuthStatus(refreshed);
    });
  };

  // --- Technician App Handlers (Live Supabase Fetch on Every Tab Switch) ---
  const handleTabChange = (nextTab: TabId) => {
    if (nextTab === activeTab) {
      void refreshLiveData();
      return;
    }
    hapticSelection();
    setActiveTab(nextTab);
    void refreshLiveData();
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const handleClaimSerial = async (payload: {
    modelCode: string;
    modelName: string;
    serialNumber: string;
    basePoints: number;
    bonusPoints: number;
    referenceImageUrl?: string;
    pendingPoints?: number;
    submissionStatus?: InstallationStatus;
  }) => {
    const result = await claimSerialNumber(clubState, {
      technicianId: activeTechnician.id,
      ...payload,
    });

    if (!result.success || !result.record) {
      hapticNotification('error');
      return { success: false, error: result.error };
    }

    hapticNotification('success');
    await refreshLiveData();

    if (payload.submissionStatus === 'pending') {
      pushToast(
        'success',
        'បានបញ្ជូនសំណើរង់ចាំ Admin អនុម័ត!',
        `${result.record.serialNumber} • +${payload.pendingPoints ?? 150} Pts (Pending)`
      );
    }

    return {
      success: true,
      record: result.record,
      newBalance: result.newBalance ?? activeTechnician.points,
    };
  };

  const handleRedeemReward = async (payload: {
    rewardId: string;
    fulfillmentNote?: string;
  }) => {
    const result = await redeemReward(clubState, {
      technicianId: activeTechnician.id,
      ...payload,
    });

    if (!result.success || !result.redemption) {
      hapticNotification('error');
      return { success: false, error: result.error };
    }

    hapticNotification('success');
    await refreshLiveData();
    pushToast(
      'success',
      'ដោះដូររង្វាន់ជោគជ័យ! (Request Sent)',
      `${result.redemption.rewardTitle} • Ref: ${result.redemption.referenceCode}`
    );

    return { success: true, redemption: result.redemption };
  };

  const handleToggleChecklist = (itemId: string) => {
    setClubState((prev) =>
      toggleChecklistForTechnicianState(prev, activeTechnician.id, itemId)
    );
  };

  const handleResetChecklist = () => {
    setClubState((prev) =>
      resetChecklistForTechnicianState(prev, activeTechnician.id)
    );
  };

  // --- Admin CMS Handlers (Direct Supabase CRUD) ---
  const handleUpdatePromoBanner = async (
    banner: PromoBannerConfig
  ): Promise<MutationResult> => {
    const res = await savePromoBannerToSupabase(banner);
    if (!res.success) {
      pushToast('error', 'មិនអាចរក្សាទុកប្រូម៉ូសិនបានទេ', res.error);
      return { success: false, error: res.error };
    }
    await refreshLiveData();
    pushToast('success', 'បានរក្សាទុកប្រូម៉ូសិនទៅ Supabase!', 'Synced live');
    return { success: true };
  };

  const handleUpsertRacModel = async (
    model: Omit<RacModel, 'id'> & { id?: string | null }
  ): Promise<MutationResult> => {
    const res = await saveRacModelToSupabase(model);
    if (!res.success) {
      pushToast('error', 'មិនអាចរក្សាទុកម៉ូដែល RAC បានទេ', res.error);
      return { success: false, error: res.error };
    }
    await refreshLiveData();
    pushToast('success', 'បានរក្សាទុកម៉ូដែល RAC ទៅ Supabase!', model.code);
    return { success: true };
  };

  const handleDeleteRacModel = async (modelId: string): Promise<MutationResult> => {
    const res = await deleteRacModelFromSupabase(modelId);
    if (!res.success) {
      pushToast('error', 'មិនអាចលុបម៉ូដែល RAC បានទេ', res.error);
      return { success: false, error: res.error };
    }
    await refreshLiveData();
    pushToast('info', 'បានលុបម៉ូដែល RAC ចេញពី Supabase');
    return { success: true };
  };

  const handleUpdateInstallationStatus = async (
    installationId: string,
    status: InstallationStatus,
    rejectionReason?: string
  ): Promise<MutationResult> => {
    const res = await updateInstallationStatusInSupabase(
      clubState,
      installationId,
      status,
      rejectionReason
    );
    if (!res.success) {
      pushToast('error', 'មិនអាចធ្វើបច្ចុប្បន្នភាពលេខស៊េរីបានទេ', res.error);
      return { success: false, error: res.error };
    }
    await refreshLiveData();
    const statusLabel =
      status === 'successed' || status === 'verified'
        ? 'Successed (+150 Pts Credited)'
        : status === 'rejected'
          ? 'Rejected (0 Pts)'
          : 'Pending';
    pushToast(
      status === 'rejected' ? 'info' : 'success',
      'បានធ្វើបច្ចុប្បន្នភាពស្ថានភាពសំណើ',
      statusLabel
    );
    return { success: true };
  };

  const handleUpsertReward = async (
    reward: Omit<RewardItem, 'id'> & { id?: string | null }
  ): Promise<MutationResult> => {
    const res = await saveRewardToSupabase(reward);
    if (!res.success) {
      pushToast('error', 'មិនអាចរក្សាទុករង្វាន់បានទេ', res.error);
      return { success: false, error: res.error };
    }
    await refreshLiveData();
    pushToast('success', 'បានរក្សាទុករង្វាន់ទៅ Supabase!', reward.titleKm);
    return { success: true };
  };

  const handleDeleteReward = async (rewardId: string): Promise<MutationResult> => {
    const res = await deleteRewardFromSupabase(rewardId);
    if (!res.success) {
      pushToast('error', 'មិនអាចលុបរង្វាន់បានទេ', res.error);
      return { success: false, error: res.error };
    }
    await refreshLiveData();
    pushToast('info', 'បានលុបរង្វាន់ចេញពី Supabase');
    return { success: true };
  };

  const handleUpdateRedemptionStatus = async (
    redemptionId: string,
    status: RedemptionStatus
  ): Promise<MutationResult> => {
    const res = await updateRedemptionStatusInSupabase(
      clubState,
      redemptionId,
      status
    );
    if (!res.success) {
      pushToast('error', 'មិនអាចធ្វើបច្ចុប្បន្នភាពសំណើដោះដូរបានទេ', res.error);
      return { success: false, error: res.error };
    }
    await refreshLiveData();
    pushToast(
      'success',
      status === 'approved'
        ? 'បានអនុម័តសំណើដោះដូរ (Approved / Paid)'
        : 'បានបដិសេធសំណើ និង សងពិន្ទុវិញ',
      `Status: ${status}`
    );
    return { success: true };
  };

  const handleUpsertChecklistItem = async (
    item: Omit<ChecklistItem, 'id'> & { id?: string | null }
  ): Promise<MutationResult> => {
    const res = await saveChecklistItemToSupabase(item);
    if (!res.success) {
      pushToast('error', 'មិនអាចរក្សាទុកបញ្ជីត្រួតពិនិត្យបានទេ', res.error);
      return { success: false, error: res.error };
    }
    await refreshLiveData();
    pushToast('success', 'បានរក្សាទុកបញ្ជីត្រួតពិនិត្យ R32 ទៅ Supabase');
    return { success: true };
  };

  const handleDeleteChecklistItem = async (
    itemId: string
  ): Promise<MutationResult> => {
    const res = await deleteChecklistItemFromSupabase(itemId);
    if (!res.success) {
      pushToast('error', 'មិនអាចលុបចំណុចត្រួតពិនិត្យបានទេ', res.error);
      return { success: false, error: res.error };
    }
    await refreshLiveData();
    pushToast('info', 'បានលុបចំណុចត្រួតពិនិត្យចេញពី Supabase');
    return { success: true };
  };

  const handleUpsertTrainingVideo = async (payload: {
    id?: string | null;
    episode: number;
    title: string;
    duration: string;
    youtubeUrl: string;
    summary: string;
  }): Promise<MutationResult> => {
    const res = await saveTrainingVideoToSupabase(payload);
    if (!res.success) {
      pushToast('error', 'Supabase training_videos Error', res.error);
      return { success: false, error: res.error };
    }
    await refreshLiveData();
    pushToast('success', 'បានរក្សាទុកវីដេអូទៅ Supabase!', payload.title);
    return { success: true };
  };

  const handleDeleteTrainingVideo = async (
    videoId: string
  ): Promise<MutationResult> => {
    const res = await deleteTrainingVideoFromSupabase(videoId);
    if (!res.success) {
      pushToast('error', 'Supabase Delete Video Error', res.error);
      return { success: false, error: res.error };
    }
    await refreshLiveData();
    pushToast('info', 'បានលុបវីដេអូចេញពី Supabase');
    return { success: true };
  };

  const handleCreateTechnician = async (payload: {
    displayName: string;
    phone: string;
    username?: string;
    tierName: TechnicianTier;
    initialPoints?: number;
  }): Promise<MutationResult<TechnicianProfile>> => {
    const res = await createTechnicianInSupabase({
      ...payload,
      status: 'approved',
    });
    if (!res.success) {
      pushToast('error', 'មិនអាចបង្កើតគណនីជាងថ្មីបានទេ', res.error);
      return { success: false, error: res.error };
    }
    await refreshLiveData();
    pushToast('success', 'បានបន្ថែមគណនីជាងថ្មីក្នុង Supabase!', payload.displayName);
    return { success: true, data: res.data };
  };

  const handleUpdateTechnicianApproval = async (
    technicianId: string,
    status: TechnicianStatus
  ): Promise<MutationResult> => {
    const res = await updateTechnicianAccountInSupabase(
      clubState,
      technicianId,
      { status }
    );
    if (!res.success) {
      pushToast('error', 'មិនអាចធ្វើបច្ចុប្បន្នភាពស្ថានភាពជាងបានទេ', res.error);
      return { success: false, error: res.error };
    }
    await refreshLiveData();
    pushToast(
      'success',
      status === 'approved' ? 'បានអនុម័តគណនីជាង!' : 'បានបដិសេធគណនីជាង'
    );
    return { success: true };
  };

  const handleUpdateTechnician = async (
    technicianId: string,
    updates: {
      points?: number;
      tierName?: TechnicianTier;
      status?: TechnicianStatus;
    }
  ): Promise<MutationResult> => {
    const res = await updateTechnicianAccountInSupabase(
      clubState,
      technicianId,
      updates
    );
    if (!res.success) {
      pushToast('error', 'មិនអាចធ្វើបច្ចុប្បន្នភាពគណនីជាងបានទេ', res.error);
      return { success: false, error: res.error };
    }
    await refreshLiveData();
    pushToast('success', 'បានធ្វើបច្ចុប្បន្នភាពគណនីជាងក្នុង Supabase');
    return { success: true };
  };

  // --- Render Views ---
  if (!currentUser) {
    return (
      <>
        <ToastStack toasts={toasts} onDismiss={dismissToast} />
        <LoginForm
          authStatus={authStatus}
          onTechnicianSubmit={handleTechnicianSubmit}
          onTechnicianRegister={handleTechnicianRegister}
          onRegistrationAuthSuccess={handleRegistrationAuthSuccess}
          onAdminSubmit={handleAdminSubmit}
          onClaimInitialPassword={handleClaimInitialPassword}
        />
      </>
    );
  }

  if (currentUser.role === 'admin' && !isAdminPreviewingTech) {
    return (
      <>
        <ToastStack toasts={toasts} onDismiss={dismissToast} />
        <AdminDashboard
          session={currentUser}
          authToken={authToken}
          state={clubState}
          isSupabaseConfigured={isSupabaseConfigured}
          isSyncing={isSyncing}
          syncErrors={syncErrors}
          onRefreshData={refreshLiveData}
          onUpdatePromoBanner={handleUpdatePromoBanner}
          onUpsertRacModel={handleUpsertRacModel}
          onDeleteRacModel={handleDeleteRacModel}
          onUpdateInstallationStatus={handleUpdateInstallationStatus}
          onUpsertReward={handleUpsertReward}
          onDeleteReward={handleDeleteReward}
          onUpdateRedemptionStatus={handleUpdateRedemptionStatus}
          onUpsertChecklistItem={handleUpsertChecklistItem}
          onDeleteChecklistItem={handleDeleteChecklistItem}
          onUpsertTrainingVideo={handleUpsertTrainingVideo}
          onDeleteTrainingVideo={handleDeleteTrainingVideo}
          onCreateTechnician={handleCreateTechnician}
          onUpdateTechnicianApproval={handleUpdateTechnicianApproval}
          onUpdateTechnician={handleUpdateTechnician}
          onSwitchToTechnicianView={() => {
            hapticImpact('light');
            setIsAdminPreviewingTech(true);
            setActiveTab('home');
            void refreshLiveData();
          }}
          onLogout={handleLogout}
        />
      </>
    );
  }

  return (
    <div className="min-h-screen bg-[#f4f7fa] text-slate-900">
      <ToastStack toasts={toasts} onDismiss={dismissToast} />

      <div className="max-w-md mx-auto min-h-screen flex flex-col bg-white border-x border-[#d5e0ec] shadow-sm">
        {currentUser.role === 'admin' && isAdminPreviewingTech && (
          <div className="px-4 py-2 bg-[#e8eff5] border-b border-[#b8c7d9] flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-[11px] font-bold text-[#1e293b]">
              <ShieldCheck className="w-3.5 h-3.5 text-[#2b5278] shrink-0" />
              <span>Admin Preview Mode</span>
            </div>
            <button
              type="button"
              onClick={() => {
                setIsAdminPreviewingTech(false);
                void refreshLiveData();
              }}
              className="px-2.5 py-1 rounded-lg bg-[#2b5278] hover:bg-[#1e3a5f] text-[11px] font-bold text-white shadow-xs transition-all"
            >
              ត្រឡប់ទៅ Admin CMS
            </button>
          </div>
        )}

        <HeaderProfile
          profile={activeTechnician}
          isSyncing={isSyncing}
          onRefresh={() => void refreshLiveData()}
          onLogout={handleLogout}
        />

        <main className="flex-1 px-4 pt-4 pb-24">
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={activeTab}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
            >
              {activeTab === 'home' && (
                <HomeTab
                  profile={activeTechnician}
                  promoBanner={clubState.promoBanner}
                  installations={technicianInstallations}
                  onNavigateToScan={() => handleTabChange('scan')}
                  onNavigateToRewards={() => handleTabChange('rewards')}
                />
              )}

              {activeTab === 'scan' && (
                <ScanTab
                  racModels={clubState.racModels}
                  existingSerials={clubState.installations.map(
                    (i) => i.serialNumber
                  )}
                  installations={technicianInstallations}
                  onClaimSerial={handleClaimSerial}
                  onTriggerNativeScanner={openNativeQrScanner}
                  onHapticImpact={hapticImpact}
                  onNavigateHome={() => handleTabChange('home')}
                />
              )}

              {activeTab === 'rewards' && (
                <RewardsTab
                  currentPoints={activeTechnician.points}
                  rewards={clubState.rewards}
                  redemptions={technicianRedemptions}
                  onRedeemReward={handleRedeemReward}
                  onHapticImpact={hapticImpact}
                />
              )}

              {activeTab === 'tech' && (
                <TechHubTab
                  checklistItems={clubState.checklistItems}
                  checkedChecklistIds={checkedChecklistIds}
                  onToggleChecklist={handleToggleChecklist}
                  onResetChecklist={handleResetChecklist}
                  trainingVideos={clubState.trainingVideos}
                  isSyncing={isSyncing}
                  onHapticSelection={hapticSelection}
                />
              )}
            </motion.div>
          </AnimatePresence>
        </main>

        <BottomNav activeTab={activeTab} onSelectTab={handleTabChange} />
      </div>
    </div>
  );
}