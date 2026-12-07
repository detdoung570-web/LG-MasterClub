'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import AdminDashboard from '@/components/AdminDashboard';
import BottomNav from '@/components/BottomNav';
import HeaderProfile from '@/components/HeaderProfile';
import HomeTab from '@/components/HomeTab';
import LoginForm from '@/components/LoginForm';
import RewardsTab from '@/components/RewardsTab';
import ScanTab from '@/components/ScanTab';
import TechHubTab from '@/components/TechHubTab';
import ToastStack from '@/components/ToastStack';
import { useTelegram } from '@/hooks/useTelegram';
import { createInitialClubState } from '@/lib/clubData';
import {
  claimSerialNumber,
  deleteChecklistItemState,
  deleteRacModelState,
  deleteRewardState,
  deleteTrainingVideoState,
  loadClubState,
  redeemReward,
  resetChecklistForTechnicianState,
  signInAdmin,
  signInTechnician,
  signOutSession,
  toggleChecklistForTechnicianState,
  updateInstallationStatusState,
  updatePromoBannerState,
  updateRedemptionStatusState,
  updateTechnicianAccountState,
  upsertChecklistItemState,
  upsertRacModelState,
  upsertRewardState,
  upsertTrainingVideoState,
} from '@/lib/supabaseClient';
import type {
  AuthSession,
  ChecklistItem,
  ClubState,
  InstallationStatus,
  PromoBannerConfig,
  RacModel,
  RedemptionStatus,
  RewardItem,
  TabId,
  TechnicianTier,
  ToastMessage,
  TrainingVideo,
} from '@/types/club';

export default function ClubApp() {
  const {
    telegramUser,
    hasTelegramUser,
    hapticImpact,
    hapticNotification,
    hapticSelection,
    openNativeQrScanner,
  } = useTelegram();

  const [clubState, setClubState] = useState<ClubState>(() =>
    createInitialClubState()
  );
  const [session, setSession] = useState<AuthSession | null>(null);
  const [activeTab, setActiveTab] = useState<TabId>('home');
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const hasAttemptedAutoAuthRef = useRef(false);

  const pushToast = useCallback(
    (type: ToastMessage['type'], title: string, subtitle?: string) => {
      const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      setToasts((prev) => [...prev.slice(-2), { id, type, title, subtitle }]);
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 4000);
    },
    []
  );

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  // Hydrate persisted CMS & loyalty state on mount
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setClubState(loadClubState());
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  // Auto-authenticate when opened inside Telegram WebApp with valid initDataUnsafe.user
  useEffect(() => {
    if (!hasTelegramUser || !telegramUser || hasAttemptedAutoAuthRef.current) {
      return;
    }
    hasAttemptedAutoAuthRef.current = true;
    const displayName = [telegramUser.first_name, telegramUser.last_name]
      .filter(Boolean)
      .join(' ');
    const timer = window.setTimeout(() => {
      setSession({
        role: 'technician',
        technicianId: clubState.technicians[0]?.id ?? 'tech-sokha-8820419',
        displayName: displayName || 'Sokha Tech',
        isTelegramAuto: true,
      });
    }, 0);
    return () => window.clearTimeout(timer);
  }, [hasTelegramUser, telegramUser, clubState.technicians]);

  // Active technician profile synced with shared state
  const activeTechnician = useMemo(() => {
    const targetId = session?.technicianId;
    const base =
      clubState.technicians.find((t) => t.id === targetId) ??
      clubState.technicians[0];

    if (session?.isTelegramAuto && telegramUser?.first_name) {
      return {
        ...base,
        displayName: [telegramUser.first_name, telegramUser.last_name]
          .filter(Boolean)
          .join(' '),
      };
    }
    return base;
  }, [clubState.technicians, session, telegramUser]);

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
  ): Promise<string | null> => {
    const res = await signInTechnician({
      identifier,
      password,
      technicians: clubState.technicians,
    });
    if (!res.success || !res.session) {
      return res.error ?? 'ការចូលប្រើមិនបានជោគជ័យទេ។';
    }
    hapticNotification('success');
    setSession(res.session);
    setActiveTab('home');
    return null;
  };

  const handleAdminSubmit = async (
    emailOrUsername: string,
    password: string
  ): Promise<string | null> => {
    const res = await signInAdmin({ emailOrUsername, password });
    if (!res.success || !res.session) {
      return res.error ?? 'ការចូលប្រព័ន្ធគ្រប់គ្រងមិនបានជោគជ័យទេ។';
    }
    hapticNotification('success');
    setSession(res.session);
    return null;
  };

  const handleDemoTechnicianLogin = () => {
    hapticImpact('light');
    const sokha = clubState.technicians[0];
    setSession({
      role: 'technician',
      technicianId: sokha.id,
      displayName: sokha.displayName,
    });
    setActiveTab('home');
    pushToast('success', 'ស្វាគមន៍ Sokha Tech!', 'ចូលប្រើកម្មវិធីជាងជោគជ័យ');
  };

  const handleDemoAdminLogin = () => {
    hapticImpact('light');
    setSession({
      role: 'admin',
      email: 'admin@ggear.com.kh',
      displayName: 'GGear Admin',
    });
    pushToast('info', 'Admin CMS Ready', 'គ្រប់គ្រងទិន្នន័យកម្មវិធីជាងទាំងអស់');
  };

  const handleTelegramConfirmLogin = () => {
    const displayName = telegramUser
      ? [telegramUser.first_name, telegramUser.last_name].filter(Boolean).join(' ')
      : 'Sokha Tech';
    setSession({
      role: 'technician',
      technicianId: clubState.technicians[0].id,
      displayName,
      isTelegramAuto: true,
    });
    setActiveTab('home');
  };

  const handleLogout = async () => {
    hapticImpact('light');
    await signOutSession();
    setSession(null);
  };

  // --- Technician App Handlers ---
  const handleTabChange = (nextTab: TabId) => {
    if (nextTab === activeTab) return;
    hapticSelection();
    setActiveTab(nextTab);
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
  }) => {
    const result = await claimSerialNumber(clubState, {
      technicianId: activeTechnician.id,
      ...payload,
    });

    if (!result.success || !result.record || !result.nextState) {
      hapticNotification('error');
      return { success: false, error: result.error };
    }

    hapticNotification('success');
    setClubState(result.nextState);
    const updatedTech = result.nextState.technicians.find(
      (t) => t.id === activeTechnician.id
    );

    return {
      success: true,
      record: result.record,
      newBalance: updatedTech?.points ?? activeTechnician.points,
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

    if (!result.success || !result.redemption || !result.nextState) {
      hapticNotification('error');
      return { success: false, error: result.error };
    }

    hapticNotification('success');
    setClubState(result.nextState);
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

  // --- Admin CMS Handlers ---
  const handleUpdatePromoBanner = (banner: PromoBannerConfig) => {
    setClubState((prev) => updatePromoBannerState(prev, banner));
    pushToast('success', 'បានរក្សាទុកប្រូម៉ូសិន!', 'Promo banner updated live');
  };

  const handleUpsertRacModel = (model: RacModel) => {
    setClubState((prev) => upsertRacModelState(prev, model));
    pushToast('success', 'បានរក្សាទុកម៉ូដែល RAC!', model.code);
  };

  const handleDeleteRacModel = (modelId: string) => {
    setClubState((prev) => deleteRacModelState(prev, modelId));
    pushToast('info', 'បានលុបម៉ូដែល RAC');
  };

  const handleUpdateInstallationStatus = (
    installationId: string,
    status: InstallationStatus
  ) => {
    setClubState((prev) =>
      updateInstallationStatusState(prev, installationId, status)
    );
    pushToast('success', 'បានធ្វើបច្ចុប្បន្នភាពស្ថានភាពលេខស៊េរី', `Status: ${status}`);
  };

  const handleUpsertReward = (reward: RewardItem) => {
    setClubState((prev) => upsertRewardState(prev, reward));
    pushToast('success', 'បានរក្សាទុករង្វាន់!', reward.titleKm);
  };

  const handleDeleteReward = (rewardId: string) => {
    setClubState((prev) => deleteRewardState(prev, rewardId));
    pushToast('info', 'បានលុបរង្វាន់ចេញពីបញ្ជី');
  };

  const handleUpdateRedemptionStatus = (
    redemptionId: string,
    status: RedemptionStatus
  ) => {
    setClubState((prev) =>
      updateRedemptionStatusState(prev, redemptionId, status)
    );
    pushToast(
      'success',
      status === 'approved'
        ? 'បានអនុម័តសំណើដោះដូរ (Approved / Paid)'
        : 'បានបដិសេធសំណើ និង សងពិន្ទុវិញ',
      `Status: ${status}`
    );
  };

  const handleUpsertChecklistItem = (item: ChecklistItem) => {
    setClubState((prev) => upsertChecklistItemState(prev, item));
    pushToast('success', 'បានរក្សាទុកបញ្ជីត្រួតពិនិត្យ R32');
  };

  const handleDeleteChecklistItem = (itemId: string) => {
    setClubState((prev) => deleteChecklistItemState(prev, itemId));
    pushToast('info', 'បានលុបចំណុចត្រួតពិនិត្យ');
  };

  const handleUpsertTrainingVideo = (video: TrainingVideo) => {
    setClubState((prev) => upsertTrainingVideoState(prev, video));
    pushToast('success', 'បានរក្សាទុកវីដេអូបង្រៀន!', video.titleKm);
  };

  const handleDeleteTrainingVideo = (videoId: string) => {
    setClubState((prev) => deleteTrainingVideoState(prev, videoId));
    pushToast('info', 'បានលុបវីដេអូបង្រៀន');
  };

  const handleUpdateTechnician = (
    technicianId: string,
    updates: { points?: number; tierName?: TechnicianTier }
  ) => {
    setClubState((prev) =>
      updateTechnicianAccountState(prev, technicianId, updates)
    );
    pushToast('success', 'បានធ្វើបច្ចុប្បន្នភាពគណនីជាង');
  };

  // --- Render Views ---
  if (!session) {
    return (
      <>
        <ToastStack toasts={toasts} onDismiss={dismissToast} />
        <LoginForm
          telegramUser={telegramUser}
          onTechnicianSubmit={handleTechnicianSubmit}
          onAdminSubmit={handleAdminSubmit}
          onDemoTechnicianLogin={handleDemoTechnicianLogin}
          onDemoAdminLogin={handleDemoAdminLogin}
          onTelegramConfirmLogin={handleTelegramConfirmLogin}
        />
      </>
    );
  }

  if (session.role === 'admin') {
    return (
      <>
        <ToastStack toasts={toasts} onDismiss={dismissToast} />
        <AdminDashboard
          session={session}
          state={clubState}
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
          onUpdateTechnician={handleUpdateTechnician}
          onSwitchToTechnicianView={handleDemoTechnicianLogin}
          onLogout={handleLogout}
        />
      </>
    );
  }

  return (
    <div className="min-h-screen bg-[#060A14]">
      <ToastStack toasts={toasts} onDismiss={dismissToast} />

      <div className="max-w-md mx-auto min-h-screen flex flex-col bg-[#0B1120] border-x border-slate-800 shadow-2xl shadow-black/60">
        <HeaderProfile profile={activeTechnician} onLogout={handleLogout} />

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
