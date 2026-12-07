'use client';

import { useCallback, useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import BottomNav from '@/components/BottomNav';
import HeaderProfile from '@/components/HeaderProfile';
import HomeTab from '@/components/HomeTab';
import RewardsTab from '@/components/RewardsTab';
import ScanTab from '@/components/ScanTab';
import TechHubTab from '@/components/TechHubTab';
import ToastStack from '@/components/ToastStack';
import { useTelegram } from '@/hooks/useTelegram';
import {
  DEFAULT_TECHNICIAN_PROFILE,
  INITIAL_INSTALLATION_HISTORY,
  INITIAL_REDEMPTION_HISTORY,
  PODCAST_EPISODES,
} from '@/lib/clubData';
import {
  claimSerialNumber,
  getPodcasts,
  getTechnicianProfile,
  redeemReward,
  saveChecklistState,
} from '@/lib/supabaseClient';
import type {
  InstallationRecord,
  PodcastEpisode,
  RedemptionRecord,
  TabId,
  TechnicianProfile,
  ToastMessage,
} from '@/types/club';

export default function ClubApp() {
  const {
    user: telegramUser,
    hapticImpact,
    hapticNotification,
    hapticSelection,
    openNativeQrScanner,
  } = useTelegram();

  const [activeTab, setActiveTab] = useState<TabId>('home');
  const [profile, setProfile] = useState<TechnicianProfile>(
    DEFAULT_TECHNICIAN_PROFILE
  );
  const [installations, setInstallations] = useState<InstallationRecord[]>(
    INITIAL_INSTALLATION_HISTORY
  );
  const [redemptions, setRedemptions] = useState<RedemptionRecord[]>(
    INITIAL_REDEMPTION_HISTORY
  );
  const [checkedChecklistIds, setCheckedChecklistIds] = useState<string[]>([
    'chk-vacuum',
  ]);
  const [podcasts, setPodcasts] = useState<PodcastEpisode[]>(PODCAST_EPISODES);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const pushToast = useCallback(
    (type: ToastMessage['type'], title: string, subtitle?: string) => {
      const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      setToasts((prev) => [...prev.slice(-2), { id, type, title, subtitle }]);
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 4200);
    },
    []
  );

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  // Load persisted technician data & podcasts on mount
  useEffect(() => {
    let active = true;
    const loadInitialData = async () => {
      const [techData, podcastData] = await Promise.all([
        getTechnicianProfile({
          id: telegramUser.id,
          first_name: telegramUser.first_name,
          last_name: telegramUser.last_name,
          username: telegramUser.username,
          photo_url: telegramUser.photo_url,
        }),
        getPodcasts(),
      ]);

      if (!active) return;
      setProfile(techData.profile);
      setInstallations(techData.installations);
      setRedemptions(techData.redemptions);
      setCheckedChecklistIds(techData.checkedChecklistIds);
      setPodcasts(podcastData);
    };

    void loadInitialData();
    return () => {
      active = false;
    };
  }, [
    telegramUser.id,
    telegramUser.first_name,
    telegramUser.last_name,
    telegramUser.username,
    telegramUser.photo_url,
  ]);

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
    const result = await claimSerialNumber({
      technicianId: profile.id,
      ...payload,
    });

    if (!result.success || !result.record || !result.updatedProfile) {
      hapticNotification('error');
      return { success: false, error: result.error };
    }

    hapticNotification('success');
    setProfile(result.updatedProfile);
    setInstallations((prev) => [result.record!, ...prev]);

    return {
      success: true,
      record: result.record,
      newBalance: result.updatedProfile.points,
    };
  };

  const handleRedeemReward = async (payload: {
    rewardId: string;
    rewardTitle: string;
    pointsCost: number;
    fulfillmentNote?: string;
  }) => {
    const result = await redeemReward({
      technicianId: profile.id,
      ...payload,
    });

    if (!result.success || !result.redemption || !result.updatedProfile) {
      hapticNotification('error');
      return { success: false, error: result.error };
    }

    hapticNotification('success');
    setProfile(result.updatedProfile);
    setRedemptions((prev) => [result.redemption!, ...prev]);

    pushToast(
      'success',
      'ដោះដូររង្វាន់ជោគជ័យ! (Reward Redeemed)',
      `${payload.rewardTitle} • Ref: ${result.redemption.referenceCode}`
    );

    return {
      success: true,
      redemption: result.redemption,
    };
  };

  const handleToggleChecklist = (itemId: string) => {
    setCheckedChecklistIds((prev) => {
      const next = prev.includes(itemId)
        ? prev.filter((id) => id !== itemId)
        : [...prev, itemId];
      saveChecklistState(next);
      return next;
    });
  };

  const handleResetChecklist = () => {
    setCheckedChecklistIds([]);
    saveChecklistState([]);
  };

  return (
    <div className="min-h-screen bg-[#060A14]">
      <ToastStack toasts={toasts} onDismiss={dismissToast} />

      <div className="max-w-md mx-auto min-h-screen flex flex-col bg-[#0B1120] md:border-x md:border-[#1E293B] shadow-2xl shadow-black/60">
        <HeaderProfile profile={profile} />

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
                  profile={profile}
                  installations={installations}
                  onNavigateToScan={() => handleTabChange('scan')}
                  onNavigateToRewards={() => handleTabChange('rewards')}
                />
              )}

              {activeTab === 'scan' && (
                <ScanTab
                  existingSerials={installations.map((i) => i.serialNumber)}
                  onClaimSerial={handleClaimSerial}
                  onTriggerNativeScanner={openNativeQrScanner}
                  onHapticImpact={hapticImpact}
                  onNavigateHome={() => handleTabChange('home')}
                />
              )}

              {activeTab === 'rewards' && (
                <RewardsTab
                  currentPoints={profile.points}
                  redemptions={redemptions}
                  onRedeemReward={handleRedeemReward}
                  onHapticImpact={hapticImpact}
                />
              )}

              {activeTab === 'tech' && (
                <TechHubTab
                  checkedChecklistIds={checkedChecklistIds}
                  onToggleChecklist={handleToggleChecklist}
                  onResetChecklist={handleResetChecklist}
                  podcasts={podcasts}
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
