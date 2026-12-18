'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import { ShieldCheck } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import BottomNav from '@/components/BottomNav';

const AdminDashboard = dynamic(() => import('@/components/AdminDashboard'), {
  ssr: false,
  loading: () => (
    <div className="min-h-screen bg-[#f5f5f7] flex items-center justify-center p-6">
      <div className="w-full max-w-md rounded-2xl bg-white border border-zinc-200 p-6 space-y-3 shadow-sm">
        <div className="h-5 w-44 rounded bg-zinc-200 animate-pulse" />
        <div className="h-24 rounded-xl bg-zinc-100 animate-pulse" />
      </div>
    </div>
  ),
});
import AccountSettingsView from '@/components/AccountSettingsView';
import HeaderProfile from '@/components/HeaderProfile';
import HomeTab from '@/components/HomeTab';
import LoginForm, { type LoginSubmitOutcome } from '@/components/LoginForm';
import RewardsTab from '@/components/RewardsTab';
import ScanHistoryView from '@/components/ScanHistoryView';
import ScanTab from '@/components/ScanTab';
import TechHubTab from '@/components/TechHubTab';
import ToastStack from '@/components/ToastStack';
import { useAuth } from '@/hooks/useAuth';
import { getTelegramUserId, useTelegram } from '@/hooks/useTelegram';
import { getTierLabelKm } from '@/lib/clubData';
import { formatPointsValue, sumPointsValue } from '@/lib/pointsUtils';
import { parsePromotionTimestampMs } from '@/lib/promoUtils';
import { scrollMainViewToTop } from '@/lib/scrollUtils';
import {
  claimInitialRolePassword,
  claimSerialNumber,
  createAdminTechnicianViaApi,
  createEmptyClubState,
  createTechnicianInSupabase,
  deleteChecklistItemFromSupabase,
  deleteInstallationInSupabase,
  deleteRacModelFromSupabase,
  deleteRewardFromSupabase,
  deleteTrainingVideoFromSupabase,
  fetchLiveClubState,
  isSupabaseConfigured,
  redeemReward,
  resetChecklistForTechnicianState,
  resolveAdminRequestHeaders,
  saveChecklistItemToSupabase,
  saveRacModelToSupabase,
  saveRewardToSupabase,
  saveTrainingVideoToSupabase,
  signInAdmin,
  signInTechnician,
  subscribeToClubRealtime,
  syncPromotionsViaApi,
  toggleChecklistForTechnicianState,
  updateAdminTechnicianViaApi,
  updateInstallationStatusInSupabase,
  updateRedemptionStatusInSupabase,
  updateTechnicianAccountInSupabase,
  type MutationResult,
} from '@/lib/supabaseClient';
import type {
  AuthRole,
  AuthSession,
  ChecklistItem,
  ClubState,
  InstallationStatus,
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
    telegramUserId,
    hapticImpact,
    hapticNotification,
    hapticSelection,
    openNativeQrScanner,
  } = useTelegram();

  const {
    currentUser,
    authToken,
    authStatus,
    isAuthLoading,
    setAuthenticatedSession,
    updateAuthStatus,
    logout,
  } = useAuth();

  // Strictly live Supabase state (no localStorage fallback persistence)
  const [clubState, setClubState] = useState<ClubState>(() =>
    createEmptyClubState()
  );
  const [isSyncing, setIsSyncing] = useState(false);
  const [hasCompletedInitialSync, setHasCompletedInitialSync] = useState(false);
  const [syncErrors, setSyncErrors] = useState<string[]>([]);

  const [isAdminPreviewingTech, setIsAdminPreviewingTech] = useState(false);
  const [activeTab, setActiveTab] = useState<TabId>('home');
  const [showAllScanHistory, setShowAllScanHistory] = useState(false);
  const [showAccountSettings, setShowAccountSettings] = useState(false);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const [freshAvatarByTechId, setFreshAvatarByTechId] = useState<
    Record<string, string>
  >({});

  const checkedChecklistRef = useRef<Record<string, string[]>>({});
  const realtimeDebounceRef = useRef<number | null>(null);
  const refreshInFlightRef = useRef<Promise<void> | null>(null);
  const lastSyncAtRef = useRef<number>(0);
  const mainContainerRef = useRef<HTMLDivElement | null>(null);
  const lastButtonTapRef = useRef<{
    time: number;
    x: number;
    y: number;
    el: Element | null;
  } | null>(null);

  const handleGlobalButtonDoubleClick = useCallback(
    (e: React.MouseEvent<HTMLElement>) => {
      const target = e.target as HTMLElement | null;
      if (!target) return;
      if (target.closest('button, [role="button"]')) {
        scrollMainViewToTop(mainContainerRef.current);
      }
    },
    []
  );

  const handleGlobalButtonClickCapture = useCallback(
    (e: React.MouseEvent<HTMLElement>) => {
      const target = e.target as HTMLElement | null;
      if (!target) return;

      const now = Date.now();
      const buttonEl = target.closest('button, [role="button"]');
      const prev = lastButtonTapRef.current;

      // Also catch rapid second click/tap at the same spot when click #1 unmounts or shifts the button (e.g. Watch Video)
      if (prev && now - prev.time <= 400) {
        const hasCoords = e.clientX !== 0 || e.clientY !== 0;
        const prevHasCoords = prev.x !== 0 || prev.y !== 0;
        const withinRadius =
          hasCoords &&
          prevHasCoords &&
          Math.hypot(e.clientX - prev.x, e.clientY - prev.y) <= 28;
        const isSameButton = Boolean(buttonEl && prev.el === buttonEl);

        if (isSameButton || withinRadius) {
          lastButtonTapRef.current = null;
          scrollMainViewToTop(mainContainerRef.current);
          return;
        }
      }

      if (buttonEl) {
        lastButtonTapRef.current = {
          time: now,
          x: e.clientX,
          y: e.clientY,
          el: buttonEl,
        };
      } else {
        lastButtonTapRef.current = null;
      }
    },
    []
  );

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

  // Fetch fresh live data directly from Supabase tables (coalesces concurrent calls)
  const refreshLiveData = useCallback(async () => {
    if (refreshInFlightRef.current) {
      return refreshInFlightRef.current;
    }

    const syncPromise = (async () => {
      setIsSyncing(true);
      try {
        const result = await fetchLiveClubState(checkedChecklistRef.current);
        setClubState(result.state);
        setSyncErrors(result.errors);
        lastSyncAtRef.current = Date.now();
      } finally {
        setIsSyncing(false);
        setHasCompletedInitialSync(true);
        refreshInFlightRef.current = null;
      }
    })();

    refreshInFlightRef.current = syncPromise;
    return syncPromise;
  }, []);

  const refreshIfStale = useCallback(
    (maxAgeMs: number) => {
      if (Date.now() - lastSyncAtRef.current > maxAgeMs) {
        void refreshLiveData();
      }
    },
    [refreshLiveData]
  );

  // Fetch live Supabase data on mount and whenever authenticated user restores
  useEffect(() => {
    let isMounted = true;

    void fetchLiveClubState(checkedChecklistRef.current).then((result) => {
      if (!isMounted) return;
      setClubState(result.state);
      setSyncErrors(result.errors);
      lastSyncAtRef.current = Date.now();
      setHasCompletedInitialSync(true);
    });

    return () => {
      isMounted = false;
    };
  }, [currentUser?.technicianId, currentUser?.role]);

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

  // Refresh live club data when returning to foreground if data is >10s old
  useEffect(() => {
    const handleVisibilityRefresh = () => {
      if (document.visibilityState === 'visible') {
        refreshIfStale(10_000);
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityRefresh);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityRefresh);
    };
  }, [refreshIfStale]);

  // Schedule an automatic promotion expiration/activation sync when a promotion boundary approaches
  useEffect(() => {
    const promos = clubState.promotions;
    if (!promos || promos.length === 0) return;

    const nowMs = Date.now();
    let nearestDeltaMs: number | null = null;

    for (const promo of promos) {
      if (promo.status === 'ended' || promo.status === 'expired') continue;
      if (promo.endedAt || promo.isActive === false) continue;

      const startMs = parsePromotionTimestampMs(promo.startDate, promo.timezone);
      const endMs = parsePromotionTimestampMs(promo.endDate, promo.timezone);

      if (promo.status === 'scheduled' && Number.isFinite(startMs)) {
        const delta = startMs - nowMs;
        if (delta <= 0) {
          nearestDeltaMs = 250;
          break;
        }
        if (nearestDeltaMs === null || delta < nearestDeltaMs) {
          nearestDeltaMs = delta;
        }
      }

      if (Number.isFinite(endMs)) {
        const delta = endMs - nowMs;
        if (delta <= 0) {
          nearestDeltaMs = 250;
          break;
        }
        if (nearestDeltaMs === null || delta < nearestDeltaMs) {
          nearestDeltaMs = delta;
        }
      }
    }

    if (nearestDeltaMs === null) return;
    const clampedDelay = Math.min(2_000_000_000, Math.max(250, nearestDeltaMs + 400));

    const timer = window.setTimeout(() => {
      void syncPromotionsViaApi().then(() => refreshLiveData());
    }, clampedDelay);

    return () => window.clearTimeout(timer);
  }, [clubState.promotions, refreshLiveData]);

  // Active profile strictly matched by authenticated user id / authUserId / email — never falls back to technicians[0]
  const activeTechnician: TechnicianProfile = useMemo(() => {
    if (currentUser?.role === 'admin') {
      return {
        id: 'admin-session',
        email: currentUser.email,
        telegramId: 0,
        phone: '',
        displayName:
          currentUser.displayName || currentUser.email || 'GGear Admin',
        roleBadgeKm: 'Admin',
        tierName: 'VIP',
        tierLabelKm: currentUser.email || 'Admin Account',
        points: 0,
        totalInstallations: 0,
        totalRedeemed: 0,
      };
    }

    const targetId = currentUser?.technicianId;
    const targetEmail = currentUser?.email?.trim().toLowerCase();
    const targetPhoneDigits = currentUser?.phone
      ? currentUser.phone.replace(/\D/g, '')
      : '';
    const targetTelegramId = currentUser?.telegramId?.trim();
    const targetName = currentUser?.displayName?.trim().toLowerCase();

    const found = clubState.technicians.find((t) => {
      if (targetId && (t.id === targetId || t.authUserId === targetId)) {
        return true;
      }
      if (
        targetTelegramId &&
        t.telegramId &&
        String(t.telegramId) === targetTelegramId
      ) {
        return true;
      }
      if (
        targetPhoneDigits.length >= 8 &&
        t.phone.replace(/\D/g, '') === targetPhoneDigits
      ) {
        return true;
      }
      if (targetEmail && t.email && t.email.toLowerCase() === targetEmail) {
        return true;
      }
      if (
        targetName &&
        t.displayName.trim().toLowerCase() === targetName
      ) {
        return true;
      }
      return false;
    });

    if (found) {
      const sessionFreshPhoto = freshAvatarByTechId[found.id];
      return {
        ...found,
        photoUrl: sessionFreshPhoto || found.photoUrl || currentUser?.photoUrl,
      };
    }

    const fallbackId = targetId ?? targetEmail ?? 'unlinked-technician';
    return {
      id: fallbackId,
      email: currentUser?.email,
      telegramId: 0,
      phone: currentUser?.phone ?? '',
      displayName:
        currentUser?.displayName || currentUser?.email || 'Technician',
      photoUrl:
        freshAvatarByTechId[fallbackId] || currentUser?.photoUrl,
      roleBadgeKm: 'ជាង',
      tierName: 'Silver',
      tierLabelKm: getTierLabelKm('Silver'),
      points: 0,
      totalInstallations: 0,
      totalRedeemed: 0,
    };
  }, [clubState.technicians, currentUser, freshAvatarByTechId]);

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
      telegramId: telegramUserId ?? getTelegramUserId(),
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
    setAuthenticatedSession(res.session, res.token ?? null);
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
    setAuthenticatedSession(session, token ?? null);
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
    setAuthenticatedSession(res.session, res.token ?? null);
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
      updateAuthStatus(res.authStatus);
    }
    return { success: res.success, error: res.error };
  };

  const handleLogout = async () => {
    hapticImpact('light');
    checkedChecklistRef.current = {};
    setClubState((prev) => ({
      ...prev,
      checkedChecklistByTech: {},
    }));
    setIsAdminPreviewingTech(false);
    setShowAllScanHistory(false);
    setShowAccountSettings(false);
    setActiveTab('home');
    await logout();
  };

  // --- Technician App Handlers (Instant Tab Switch; sync only when stale > 30s) ---
  const handleTabChange = (nextTab: TabId) => {
    if (nextTab === activeTab) {
      if (showAccountSettings) {
        hapticSelection();
        setShowAccountSettings(false);
        scrollMainViewToTop(mainContainerRef.current);
      } else if (nextTab === 'home' && showAllScanHistory) {
        hapticSelection();
        setShowAllScanHistory(false);
        scrollMainViewToTop(mainContainerRef.current);
      }
      refreshIfStale(30_000);
      return;
    }
    hapticSelection();
    setShowAccountSettings(false);
    setShowAllScanHistory(false);
    setActiveTab(nextTab);
    refreshIfStale(30_000);
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  /**
   * Claim serial → auto-credit points.
   *
   * The `claimSerialNumber` helper now always writes `status: 'verified'`,
   * marks the serial as claimed, and credits points immediately. There is
   * no pending/approval step to branch on. We still accept the
   * `submissionStatus` / `pendingPoints` fields in the payload signature
   * so the call-site types stay compatible, but they are ignored here.
   */
  const handleClaimSerial = async (payload: {
    modelCode: string;
    modelName: string;
    serialNumber: string;
    basePoints: number;
    bonusPoints: number;
    referencePhotoUrl?: string;
    referenceImageUrl?: string;
    serialPhotoUrl?: string;
    pendingPoints?: number;
    submissionStatus?: InstallationStatus;
  }) => {
    const resolvedReferenceUrl =
      payload.referencePhotoUrl ?? payload.referenceImageUrl;

    const result = await claimSerialNumber(
      clubState,
      {
        technicianId: activeTechnician.id,
        modelCode: payload.modelCode,
        modelName: payload.modelName,
        serialNumber: payload.serialNumber,
        basePoints: payload.basePoints,
        bonusPoints: payload.bonusPoints,
        referencePhotoUrl: resolvedReferenceUrl,
        referenceImageUrl: resolvedReferenceUrl,
        serialPhotoUrl: payload.serialPhotoUrl,
      },
      authToken
    );

    if (!result.success || !result.record) {
      hapticNotification('error');
      return { success: false, error: result.error };
    }

    hapticNotification('success');
    await refreshLiveData();

    const creditedPts =
      result.record.totalPoints ??
      sumPointsValue(payload.basePoints, payload.bonusPoints);
    const resolvedNewBalance =
      result.newBalance ?? sumPointsValue(activeTechnician.points, creditedPts);

    pushToast(
      'success',
      `បានបញ្ចូលពិន្ទុ +${formatPointsValue(creditedPts)} Pts!`,
      `${result.record.serialNumber} • ពិន្ទុសរុប ${formatPointsValue(
        resolvedNewBalance
      )} Pts`
    );

    return {
      success: true,
      record: result.record,
      newBalance: resolvedNewBalance,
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
    const targetInst = clubState.installations.find(
      (i) => i.id === installationId
    );
    const combinedPts = targetInst
      ? sumPointsValue(targetInst.basePoints, targetInst.bonusPoints)
      : 0;
    const creditedPts = targetInst
      ? targetInst.pendingPoints !== undefined &&
        Number.isFinite(targetInst.pendingPoints) &&
        (targetInst.pendingPoints > 0 || combinedPts === 0)
        ? targetInst.pendingPoints
        : combinedPts
      : 0;
    const statusLabel =
      status === 'successed' || status === 'verified'
        ? `Successed (+${formatPointsValue(creditedPts)} Pts Credited)`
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

  const handleDeleteInstallation = async (
    installationId: string,
    adjustBalanceAndSerial = true
  ): Promise<MutationResult> => {
    const res = await deleteInstallationInSupabase(clubState, installationId, {
      adjustBalanceAndSerial,
    });
    if (!res.success) {
      pushToast('error', 'មិនអាចលុបទិន្នន័យបានទេ', res.error);
      return { success: false, error: res.error };
    }
    await refreshLiveData();
    pushToast('info', 'បានលុបកំណត់ត្រាស្កេនចេញពី Supabase រួចរាល់');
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
    department?: string;
    username?: string;
    email?: string;
    tierName: TechnicianTier;
    initialPoints?: number;
    newPassword?: string;
  }): Promise<MutationResult<TechnicianProfile>> => {
    const res = await createAdminTechnicianViaApi(
      {
        ...payload,
        status: 'active',
      },
      authToken
    );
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
    if (status === 'approved' || status === 'rejected') {
      try {
        const headers = await resolveAdminRequestHeaders(authToken, true);
        const apiRes = await fetch('/api/admin/user-approvals', {
          method: 'POST',
          credentials: 'same-origin',
          headers,
          body: JSON.stringify({
            registrationId: technicianId,
            status,
          }),
        });
        if (apiRes.ok) {
          await refreshLiveData();
          pushToast(
            'success',
            status === 'approved' ? 'បានអនុម័តគណនីជាង!' : 'បានបដិសេធគណនីជាង'
          );
          return { success: true };
        }
      } catch {
        // Fall through to server technician endpoint
      }
    }

    const res = await updateAdminTechnicianViaApi(
      { technicianId, status },
      authToken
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
    const res = await updateAdminTechnicianViaApi(
      {
        technicianId,
        ...updates,
      },
      authToken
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
  if (isAuthLoading) {
    return (
      <div className="min-h-screen bg-[#f5f5f7] text-zinc-900 flex flex-col items-center justify-center px-4">
        <div className="w-full max-w-md rounded-2xl bg-white border border-zinc-200 p-6 shadow-sm space-y-4">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-full bg-zinc-200 animate-pulse shrink-0" />
            <div className="flex-1 space-y-2">
              <div className="h-4 w-40 rounded bg-zinc-200 animate-pulse" />
              <div className="h-3 w-28 rounded bg-zinc-100 animate-pulse" />
            </div>
          </div>
          <div className="h-24 rounded-xl bg-zinc-100 animate-pulse" />
          <div className="h-12 rounded-xl bg-zinc-100 animate-pulse" />
        </div>
      </div>
    );
  }

  if (!currentUser) {
    return (
      <div
        onDoubleClick={handleGlobalButtonDoubleClick}
        onClickCapture={handleGlobalButtonClickCapture}
        className="touch-manipulation"
      >
        <ToastStack toasts={toasts} onDismiss={dismissToast} />
        <LoginForm
          authStatus={authStatus}
          onTechnicianSubmit={handleTechnicianSubmit}
          onTechnicianRegister={handleTechnicianRegister}
          onRegistrationAuthSuccess={handleRegistrationAuthSuccess}
          onAdminSubmit={handleAdminSubmit}
          onClaimInitialPassword={handleClaimInitialPassword}
        />
      </div>
    );
  }

  if (currentUser.role === 'admin' && !isAdminPreviewingTech) {
    return (
      <div
        onDoubleClick={handleGlobalButtonDoubleClick}
        onClickCapture={handleGlobalButtonClickCapture}
        className="touch-manipulation"
      >
        <ToastStack toasts={toasts} onDismiss={dismissToast} />
        <AdminDashboard
          session={currentUser}
          authToken={authToken}
          state={clubState}
          isSupabaseConfigured={isSupabaseConfigured}
          isSyncing={isSyncing}
          syncErrors={syncErrors}
          onRefreshData={refreshLiveData}
          onUpsertRacModel={handleUpsertRacModel}
          onDeleteRacModel={handleDeleteRacModel}
          onUpdateInstallationStatus={handleUpdateInstallationStatus}
          onDeleteInstallation={handleDeleteInstallation}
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
            setShowAllScanHistory(false);
            setActiveTab('home');
            void refreshLiveData();
          }}
          onLogout={handleLogout}
        />
      </div>
    );
  }

  return (
    <div
      ref={mainContainerRef}
      onDoubleClick={handleGlobalButtonDoubleClick}
      onClickCapture={handleGlobalButtonClickCapture}
      className="min-h-screen bg-[#f5f5f7] text-zinc-900 touch-manipulation"
    >
      <ToastStack toasts={toasts} onDismiss={dismissToast} />

      <div className="max-w-md mx-auto min-h-screen flex flex-col bg-[#f5f5f7] border-x border-zinc-200 shadow-sm">
        {currentUser.role === 'admin' && isAdminPreviewingTech && (
          <div className="px-4 py-2 bg-[#FDF2F4] border-b border-[#F3C6D0] flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-[11px] font-bold text-zinc-900">
              <ShieldCheck className="w-3.5 h-3.5 text-[#A51438] shrink-0" />
              <span>Admin Preview Mode</span>
            </div>
            <button
              type="button"
              onClick={() => {
                setIsAdminPreviewingTech(false);
                void refreshLiveData();
              }}
              onDoubleClick={() => scrollMainViewToTop(mainContainerRef.current)}
              className="touch-manipulation px-2.5 py-1 rounded-lg bg-[#A51438] hover:bg-[#8A0F2E] text-[11px] font-bold text-white shadow-xs transition-all"
            >
              ត្រឡប់ទៅ Admin CMS
            </button>
          </div>
        )}

        <HeaderProfile
          profile={activeTechnician}
          activeTab={activeTab}
          isAccountSettingsOpen={showAccountSettings}
          isSyncing={isSyncing}
          isProfileLoading={
            !hasCompletedInitialSync && currentUser.role === 'technician'
          }
          onOpenAccountSettings={() => {
            hapticSelection();
            setShowAccountSettings((prev) => !prev);
            scrollMainViewToTop(mainContainerRef.current);
          }}
          onRefresh={() => void refreshLiveData()}
          onLogout={handleLogout}
        />

        <main className="flex-1 px-4 pt-4 pb-24">
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={
                showAccountSettings
                  ? 'account-settings'
                  : activeTab === 'home' && showAllScanHistory
                    ? 'home-history'
                    : activeTab
              }
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.12, ease: [0.16, 1, 0.3, 1] }}
            >
              {showAccountSettings ? (
                <AccountSettingsView
                  key={activeTechnician.id}
                  profile={activeTechnician}
                  authToken={authToken}
                  onProfileSaved={async ({
                    session,
                    token,
                    photoUrl,
                    passwordChanged,
                  }) => {
                    hapticNotification('success');
                    const resolvedPhoto = photoUrl || session?.photoUrl;
                    if (resolvedPhoto && activeTechnician.id) {
                      const savedTechId = activeTechnician.id;
                      setFreshAvatarByTechId((prev) => ({
                        ...prev,
                        [savedTechId]: resolvedPhoto,
                      }));
                    }
                    if (session) {
                      setAuthenticatedSession(
                        resolvedPhoto
                          ? { ...session, photoUrl: resolvedPhoto }
                          : session,
                        token ?? authToken
                      );
                    }
                    if (resolvedPhoto || session) {
                      setClubState((prev) => ({
                        ...prev,
                        technicians: prev.technicians.map((t) =>
                          t.id === activeTechnician.id
                            ? {
                                ...t,
                                displayName:
                                  session?.displayName || t.displayName,
                                phone: session?.phone || t.phone,
                                email: session?.email || t.email,
                                photoUrl: resolvedPhoto || t.photoUrl,
                              }
                            : t
                        ),
                      }));
                    }
                    await refreshLiveData();
                    pushToast(
                      'success',
                      'បានរក្សាទុកការកែប្រែគណនី!',
                      passwordChanged
                        ? 'ព័ត៌មានផ្ទាល់ខ្លួន និងលេខសម្ងាត់ថ្មីត្រូវបានធ្វើបច្ចុប្បន្នភាព'
                        : 'ព័ត៌មានប្រវត្តិរូបត្រូវបានធ្វើបច្ចុប្បន្នភាព'
                    );
                  }}
                  onClose={() => {
                    hapticSelection();
                    setShowAccountSettings(false);
                    scrollMainViewToTop(mainContainerRef.current);
                  }}
                  onLogout={handleLogout}
                />
              ) : (
                <>
                  {activeTab === 'home' &&
                    (showAllScanHistory ? (
                      <ScanHistoryView
                        installations={technicianInstallations}
                        isLoading={
                          !hasCompletedInitialSync ||
                          (isSyncing && technicianInstallations.length === 0)
                        }
                        error={syncErrors[0] ?? null}
                        onRetry={() => void refreshLiveData()}
                        onBack={() => {
                          hapticSelection();
                          setShowAllScanHistory(false);
                          scrollMainViewToTop(mainContainerRef.current);
                        }}
                        onNavigateToScan={() => handleTabChange('scan')}
                      />
                    ) : (
                      <HomeTab
                        profile={activeTechnician}
                        installations={technicianInstallations}
                        rewards={clubState.rewards}
                        promotions={clubState.promotions}
                        racModels={clubState.racModels}
                        onNavigateToScan={() => handleTabChange('scan')}
                        onNavigateToRewards={() => handleTabChange('rewards')}
                        onViewAllHistory={() => {
                          hapticSelection();
                          setShowAllScanHistory(true);
                          scrollMainViewToTop(mainContainerRef.current);
                        }}
                      />
                    ))}

                  {activeTab === 'scan' && (
                    <ScanTab
                      technicianId={activeTechnician.id}
                      racModels={clubState.racModels}
                      productSerials={clubState.productSerials}
                      promotions={clubState.promotions}
                      existingSerials={clubState.installations
                        .filter((i) => i.status !== 'rejected')
                        .map((i) => i.serialNumber)}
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
                      pointsTableModels={clubState.pointsTableModels}
                      isSyncing={isSyncing}
                      onRefresh={() => void refreshLiveData()}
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
                </>
              )}
            </motion.div>
          </AnimatePresence>
        </main>

        <BottomNav
          activeTab={activeTab}
          isHistoryActive={showAllScanHistory && !showAccountSettings}
          onSelectTab={handleTabChange}
          onOpenHistory={() => {
            hapticSelection();
            setShowAccountSettings(false);
            setActiveTab('home');
            setShowAllScanHistory(true);
            scrollMainViewToTop(mainContainerRef.current);
            refreshIfStale(30_000);
          }}
        />
      </div>
    </div>
  );
}