'use client';

import { useMemo, useState } from 'react';
import Image from 'next/image';
import {
  CheckCircle2,
  Clock,
  Gift,
  Phone,
  RefreshCw,
  Ticket,
  X,
  XCircle,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import {
  formatPointsValue,
  formatPositiveOptionPrice,
} from '@/lib/pointsUtils';
import { scrollMainViewToTop } from '@/lib/scrollUtils';
import type { RedemptionRecord, RewardItem } from '@/types/club';

interface RewardsTabProps {
  currentPoints: number;
  rewards: RewardItem[];
  redemptions: RedemptionRecord[];
  isSyncing?: boolean;
  onRefresh?: () => void;
  onRedeemReward: (payload: {
    rewardId: string;
    fulfillmentNote?: string;
  }) => Promise<{
    success: boolean;
    error?: string;
    redemption?: RedemptionRecord;
  }>;
  onHapticImpact: (style?: 'light' | 'medium' | 'heavy') => void;
}

type RewardsFilterTab = 'all' | 'redeemable' | 'history';

const SHIRT_SIZES = ['M', 'L', 'XL', 'XXL'];

export default function RewardsTab({
  currentPoints,
  rewards,
  redemptions,
  isSyncing = false,
  onRefresh,
  onRedeemReward,
  onHapticImpact,
}: RewardsTabProps) {
  const [activeFilterTab, setActiveFilterTab] =
    useState<RewardsFilterTab>('all');
  const [selectedReward, setSelectedReward] = useState<RewardItem | null>(null);
  const [shirtSize, setShirtSize] = useState<string>('L');
  const [accountInput, setAccountInput] = useState<string>('');
  const [isRedeeming, setIsRedeeming] = useState<boolean>(false);
  const [modalError, setModalError] = useState<string | null>(null);
  const [failedImageIds, setFailedImageIds] = useState<Record<string, boolean>>(
    {}
  );
  const [failedHistoryImageIds, setFailedHistoryImageIds] = useState<
    Record<string, boolean>
  >({});

  const rewardLookup = useMemo(() => {
    const byId = new Map<string, RewardItem>();
    const byTitle = new Map<string, RewardItem>();
    for (const reward of rewards) {
      if (reward.id) {
        byId.set(reward.id, reward);
      }
      if (reward.titleKm) {
        byTitle.set(reward.titleKm.trim().toLowerCase(), reward);
      }
      if (reward.titleEn) {
        byTitle.set(reward.titleEn.trim().toLowerCase(), reward);
      }
    }
    return { byId, byTitle };
  }, [rewards]);

  const redeemableRewards = useMemo(
    () =>
      rewards.filter(
        (reward) => reward.stock > 0 && currentPoints >= reward.pointsCost
      ),
    [rewards, currentPoints]
  );

  const visibleRewards = useMemo(
    () => (activeFilterTab === 'redeemable' ? redeemableRewards : rewards),
    [activeFilterTab, redeemableRewards, rewards]
  );

  const handleSelectFilterTab = (nextTab: RewardsFilterTab) => {
    if (nextTab === activeFilterTab) return;
    onHapticImpact('light');
    setActiveFilterTab(nextTab);
  };

  const openConfirmModal = (reward: RewardItem) => {
    onHapticImpact('light');
    setModalError(null);
    setAccountInput('');
    setShirtSize('L');
    setSelectedReward(reward);
  };

  const handleConfirmRedeem = async () => {
    if (!selectedReward) return;
    setModalError(null);

    if (currentPoints < selectedReward.pointsCost) {
      setModalError('ពិន្ទុរបស់អ្នកមិនគ្រប់គ្រាន់ទេ (Insufficient points).');
      return;
    }

    let fulfillmentNote: string | undefined;
    if (selectedReward.requiresDetail === 'size') {
      fulfillmentNote = `Size ${shirtSize}`;
    } else if (selectedReward.requiresDetail === 'phone') {
      fulfillmentNote = accountInput.trim()
        ? `Account: ${accountInput.trim()}`
        : 'ABA / Wing Instant Transfer';
    }

    setIsRedeeming(true);
    const result = await onRedeemReward({
      rewardId: selectedReward.id,
      fulfillmentNote,
    });
    setIsRedeeming(false);

    if (!result.success) {
      setModalError(result.error ?? 'មិនអាចដោះដូររង្វាន់បានទេ។');
      return;
    }

    setSelectedReward(null);
  };

  const filterTabs: { id: RewardsFilterTab; label: string; count?: number }[] = [
    { id: 'all', label: 'ទាំងអស់', count: rewards.length },
    { id: 'redeemable', label: 'អាចប្តូរបាន', count: redeemableRewards.length },
    { id: 'history', label: 'ប្រវត្តិប្តូរ' },
  ];

  return (
    <div className="space-y-4">
      {/* Rewards Heading + Points Pill + Refresh Row */}
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[11px] font-medium text-zinc-500 truncate leading-tight">
            ប្តូរពិន្ទុយកផលិតផល LG
          </p>
          <h2 className="text-[22px] font-extrabold text-zinc-950 tracking-tight truncate leading-tight mt-0.5">
            រង្វាន់
          </h2>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <motion.div
            key={currentPoints}
            initial={{ scale: 1.05 }}
            animate={{ scale: 1 }}
            transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
            className="inline-flex items-baseline gap-1.5 px-3.5 py-2 rounded-full bg-[#18181B] text-white shadow-xs"
          >
            <span className="text-[15px] font-bold font-mono tabular-nums leading-none">
              {formatPointsValue(currentPoints)}
            </span>
            <span className="text-[11px] font-medium text-zinc-300 leading-none">
              ពិន្ទុ
            </span>
          </motion.div>

          {onRefresh && (
            <button
              type="button"
              onClick={onRefresh}
              onDoubleClick={() => scrollMainViewToTop()}
              disabled={isSyncing}
              aria-label="Refresh rewards data"
              title="ធ្វើបច្ចុប្បន្នភាពទិន្នន័យ (Refresh)"
              className="touch-manipulation min-w-[36px] min-h-[36px] rounded-full bg-white border border-zinc-200/90 hover:border-[#F3C6D0] hover:bg-[#FDF2F4] text-zinc-600 hover:text-[#A51438] flex items-center justify-center transition-colors disabled:opacity-60 shadow-2xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#A51438]"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`}
                strokeWidth={2}
              />
            </button>
          )}
        </div>
      </div>

      {/* Three Pill Filter Tabs */}
      <div
        role="tablist"
        aria-label="Rewards filter tabs"
        className="flex items-center gap-2 overflow-x-auto py-0.5"
      >
        {filterTabs.map((tab) => {
          const isActive = activeFilterTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => handleSelectFilterTab(tab.id)}
              onDoubleClick={() => scrollMainViewToTop()}
              className={`touch-manipulation min-h-[38px] px-4 py-1.5 rounded-full text-xs font-bold whitespace-nowrap inline-flex items-center gap-1.5 transition-all active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-[#A51438] ${
                isActive
                  ? 'bg-[#18181B] text-white shadow-xs'
                  : 'bg-white border border-zinc-200/90 text-zinc-700 hover:border-zinc-300'
              }`}
            >
              <span>{tab.label}</span>
              {tab.count !== undefined && (
                <span
                  className={`font-mono tabular-nums text-[11px] ${
                    isActive ? 'text-zinc-300' : 'text-zinc-400'
                  }`}
                >
                  {tab.count}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Rewards Grid or Redemption History */}
      {activeFilterTab === 'history' ? (
        <section aria-label="Redemption history" className="space-y-2.5">
          {redemptions.length === 0 ? (
            <div className="rounded-2xl bg-white border border-zinc-200/80 shadow-xs p-6 text-center space-y-3">
              <div className="w-11 h-11 rounded-2xl bg-[#FDF2F4] border border-[#F3C6D0] flex items-center justify-center mx-auto">
                <Ticket className="w-5 h-5 text-[#A51438]" />
              </div>
              <div>
                <p className="text-sm font-bold text-zinc-900">
                  មិនទាន់មានប្រវត្តិប្តូររង្វាន់នៅឡើយទេ
                </p>
                <p className="text-xs text-zinc-500 mt-1">
                  រាល់រង្វាន់ដែលអ្នកបានប្តូរនឹងបង្ហាញនៅទីនេះ។
                </p>
              </div>
              <button
                type="button"
                onClick={() => handleSelectFilterTab('all')}
                className="touch-manipulation min-h-[40px] px-4 py-2 rounded-xl bg-[#A51438] hover:bg-[#8A0F2E] text-white text-xs font-bold transition-colors"
              >
                មើលរង្វាន់ទាំងអស់
              </button>
            </div>
          ) : (
            <div className="space-y-2.5">
              {redemptions.map((item) => {
                const matchedReward =
                  rewardLookup.byId.get(item.rewardId) ??
                  rewardLookup.byTitle.get(
                    item.rewardTitle.trim().toLowerCase()
                  );
                const rewardImage = matchedReward?.image;
                const showRewardImage =
                  Boolean(rewardImage) && !failedHistoryImageIds[item.id];

                return (
                  <article
                    key={item.id}
                    className="rounded-2xl bg-white border border-zinc-200/80 shadow-xs px-3.5 py-3 flex items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className={`relative w-12 h-12 rounded-xl overflow-hidden flex items-center justify-center shrink-0 border ${
                          showRewardImage
                            ? 'bg-[#F4F4F5] border-zinc-200/80'
                            : 'bg-[#FDF2F4] border-[#F3C6D0]'
                        }`}
                      >
                        {showRewardImage && rewardImage ? (
                          <Image
                            src={rewardImage}
                            alt={item.rewardTitle}
                            fill
                            sizes="48px"
                            unoptimized
                            referrerPolicy="no-referrer"
                            onError={() =>
                              setFailedHistoryImageIds((prev) => ({
                                ...prev,
                                [item.id]: true,
                              }))
                            }
                            className="object-contain p-1"
                          />
                        ) : (
                          <Gift
                            className="w-5 h-5 text-[#A51438]"
                            strokeWidth={1.8}
                          />
                        )}
                      </div>
                      <div className="min-w-0">
                        <p className="text-[13.5px] font-bold text-zinc-950 truncate leading-snug">
                          {item.rewardTitle}
                        </p>
                        <p className="text-[11px] text-zinc-500 font-mono truncate mt-0.5">
                          {item.referenceCode} · {item.redeemedAt}
                        </p>
                      </div>
                    </div>

                    <div className="text-right shrink-0">
                      <span className="text-[13px] font-mono font-bold text-zinc-950 tabular-nums block">
                        -{formatPointsValue(item.pointsCost)} ពិន្ទុ
                      </span>
                      {item.status === 'approved' ? (
                        <span className="inline-flex items-center justify-end gap-1 text-[10.5px] font-semibold text-emerald-700 mt-0.5">
                          <CheckCircle2 className="w-3 h-3 shrink-0" />
                          <span>បានអនុម័ត</span>
                        </span>
                      ) : item.status === 'rejected' ? (
                        <span className="inline-flex items-center justify-end gap-1 text-[10.5px] font-semibold text-rose-700 mt-0.5">
                          <XCircle className="w-3 h-3 shrink-0" />
                          <span>បដិសេធ</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center justify-end gap-1 text-[10.5px] font-semibold text-amber-700 mt-0.5">
                          <Clock className="w-3 h-3 shrink-0" />
                          <span>កំពុងពិនិត្យ</span>
                        </span>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      ) : (
        <section aria-label="Available rewards" className="space-y-4">
          {visibleRewards.length === 0 ? (
            <div className="rounded-2xl bg-white border border-zinc-200/80 shadow-xs p-6 text-center space-y-3">
              <div className="w-11 h-11 rounded-2xl bg-[#FDF2F4] border border-[#F3C6D0] flex items-center justify-center mx-auto">
                <Gift className="w-5 h-5 text-[#A51438]" />
              </div>
              <p className="text-xs font-medium text-zinc-600">
                {activeFilterTab === 'redeemable'
                  ? 'មិនទាន់មានរង្វាន់ដែលពិន្ទុរបស់អ្នកអាចប្តូរបាននៅឡើយទេ'
                  : 'មិនទាន់មានរង្វាន់នៅក្នុងបញ្ជីនៅឡើយទេ'}
              </p>
              {activeFilterTab === 'redeemable' && rewards.length > 0 && (
                <button
                  type="button"
                  onClick={() => handleSelectFilterTab('all')}
                  className="touch-manipulation min-h-[40px] px-4 py-2 rounded-xl bg-[#A51438] hover:bg-[#8A0F2E] text-white text-xs font-bold transition-colors"
                >
                  បង្ហាញរង្វាន់ទាំងអស់
                </button>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-3">
              {visibleRewards.map((reward) => {
                const inStock = reward.stock > 0;
                const canAfford = inStock && currentPoints >= reward.pointsCost;
                const missingPoints = Math.max(
                  0,
                  Number((reward.pointsCost - currentPoints).toFixed(4))
                );
                const formattedOptionPrice = formatPositiveOptionPrice(
                  reward.optionPrice
                );

                return (
                  <article
                    key={reward.id}
                    className="rounded-2xl bg-white border border-zinc-200/80 shadow-xs p-2.5 flex flex-col justify-between"
                  >
                    {/* Top Image Box + Stock Badge */}
                    <div>
                      <div className="relative w-full aspect-[4/3] rounded-xl bg-[#F3F4F6] overflow-hidden flex items-center justify-center">
                        {reward.image && !failedImageIds[reward.id] ? (
                          <Image
                            src={reward.image}
                            alt={reward.titleEn || reward.titleKm}
                            fill
                            sizes="(max-width: 640px) 44vw, 180px"
                            unoptimized
                            referrerPolicy="no-referrer"
                            onError={() =>
                              setFailedImageIds((prev) => ({
                                ...prev,
                                [reward.id]: true,
                              }))
                            }
                            className="object-contain p-2.5"
                          />
                        ) : (
                          <Gift
                            className="w-8 h-8 text-[#A51438]"
                            strokeWidth={1.7}
                          />
                        )}
                      </div>

                      {/* Model / Reward Code Title */}
                      <h3 className="mt-2.5 text-[12.5px] font-bold text-zinc-950 leading-snug line-clamp-2 break-words">
                        {reward.titleKm}
                      </h3>
                    </div>

                    {/* Points + Optional Price + Full-Width Action Button */}
                    <div className="mt-auto pt-2 space-y-2.5">
                      <div className="flex items-baseline justify-between gap-1.5 min-h-[24px]">
                        <div className="flex items-baseline gap-1 min-w-0">
                          <span className="text-[16px] font-extrabold text-zinc-950 font-mono tabular-nums leading-none">
                            {formatPointsValue(reward.pointsCost)}
                          </span>
                          <span className="text-[11px] font-medium text-zinc-500 leading-none">
                            ពិន្ទុ
                          </span>
                        </div>

                        {formattedOptionPrice && (
                          <span className="text-[11px] font-medium text-zinc-500 font-mono tabular-nums whitespace-nowrap shrink-0">
                            ≈ ${formattedOptionPrice}
                          </span>
                        )}
                      </div>

                      {canAfford ? (
                        <button
                          type="button"
                          onClick={() => openConfirmModal(reward)}
                          onDoubleClick={() => scrollMainViewToTop()}
                          className="touch-manipulation w-full min-h-[40px] px-3 py-2 rounded-xl bg-[#A51438] hover:bg-[#8A0F2E] text-white text-xs font-bold shadow-xs active:scale-[0.98] transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-1 focus-visible:ring-[#A51438]"
                        >
                          ប្តូរយក
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled
                          className="w-full min-h-[40px] px-2.5 py-2 rounded-xl bg-[#F3F4F6] text-zinc-500 text-xs font-medium cursor-not-allowed flex items-center justify-center gap-1 whitespace-nowrap"
                        >
                          {!inStock ? (
                            <span>អស់ស្តុក</span>
                          ) : (
                            <>
                              <span>ខ្វះ:</span>
                              <span className="font-bold text-zinc-800 font-mono tabular-nums">
                                {formatPointsValue(missingPoints)}
                              </span>
                              <span>ពិន្ទុ</span>
                            </>
                          )}
                        </button>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}

          {/* Subtle GGear Pickup Notice */}
          <div className="flex items-center justify-center gap-1.5 px-2 pt-1 text-[11px] text-zinc-500">
            <Phone className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
            <span>
              បុគ្គលិក GGEAR នឹងទូរស័ព្ទទៅអ្នក ដើម្បីណាត់ពេលមកយករង្វាន់។
            </span>
          </div>
        </section>
      )}

      {/* Confirmation Modal */}
      <AnimatePresence>
        {selectedReward && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 bg-zinc-950/55 backdrop-blur-sm flex items-end sm:items-center justify-center p-4"
            onClick={() => !isRedeeming && setSelectedReward(null)}
          >
            <motion.div
              initial={{ opacity: 0, y: 24, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 16, scale: 0.96 }}
              transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
              onClick={(e) => e.stopPropagation()}
              role="dialog"
              aria-modal="true"
              aria-labelledby="redeem-modal-title"
              className="w-full max-w-sm rounded-3xl bg-white border border-zinc-200 p-5 shadow-2xl space-y-4"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-2">
                  <div className="w-9 h-9 rounded-xl bg-[#FDF2F4] border border-[#F3C6D0] flex items-center justify-center">
                    <Gift className="w-4 h-4 text-[#A51438]" />
                  </div>
                  <div>
                    <h3
                      id="redeem-modal-title"
                      className="text-sm font-bold text-zinc-900"
                    >
                      បញ្ជាក់ការដោះដូររង្វាន់
                    </h3>
                    <p className="text-[11px] text-zinc-500">
                      Confirm Reward Redemption
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedReward(null)}
                  onDoubleClick={() => scrollMainViewToTop()}
                  aria-label="Close modal"
                  className="touch-manipulation min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg text-zinc-400 hover:text-zinc-900 hover:bg-zinc-100 transition-colors"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="flex items-center gap-3 rounded-2xl bg-zinc-50 border border-zinc-200 p-3">
                <div className="relative w-14 h-14 rounded-xl overflow-hidden shrink-0 border border-zinc-200 flex items-center justify-center bg-[#F3F4F6]">
                  {selectedReward.image && !failedImageIds[selectedReward.id] ? (
                    <Image
                      src={selectedReward.image}
                      alt={selectedReward.titleEn || selectedReward.titleKm}
                      fill
                      sizes="56px"
                      unoptimized
                      referrerPolicy="no-referrer"
                      onError={() =>
                        setFailedImageIds((prev) => ({
                          ...prev,
                          [selectedReward.id]: true,
                        }))
                      }
                      className="object-contain p-1"
                    />
                  ) : (
                    <Gift className="w-6 h-6 text-[#A51438]" />
                  )}
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-bold text-zinc-900 leading-snug">
                    {selectedReward.titleKm}
                  </p>
                  <div className="flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5 mt-1">
                    <p className="text-xs font-mono font-bold text-[#A51438] tabular-nums">
                      {formatPointsValue(selectedReward.pointsCost)} ពិន្ទុ
                    </p>
                    {(() => {
                      const modalOptionPrice = formatPositiveOptionPrice(
                        selectedReward.optionPrice
                      );
                      return modalOptionPrice ? (
                        <span className="text-[11px] font-mono font-semibold text-zinc-500 tabular-nums">
                          ≈ ${modalOptionPrice}
                        </span>
                      ) : null;
                    })()}
                  </div>
                </div>
              </div>

              {selectedReward.requiresDetail === 'size' && (
                <div className="space-y-1.5">
                  <p className="text-xs font-semibold text-zinc-700">
                    {selectedReward.detailLabelKm}
                  </p>
                  <div className="grid grid-cols-4 gap-2">
                    {SHIRT_SIZES.map((size) => (
                      <button
                        key={size}
                        type="button"
                        onClick={() => setShirtSize(size)}
                        onDoubleClick={() => scrollMainViewToTop()}
                        className={`touch-manipulation min-h-[40px] rounded-xl text-xs font-bold border transition-all ${
                          shirtSize === size
                            ? 'bg-[#A51438] border-[#A51438] text-white shadow-xs'
                            : 'bg-zinc-50 border-zinc-300 text-zinc-700 hover:border-zinc-400'
                        }`}
                      >
                        {size}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {selectedReward.requiresDetail === 'phone' && (
                <div className="space-y-1.5">
                  <label
                    htmlFor="voucher-account-input"
                    className="block text-xs font-semibold text-zinc-700"
                  >
                    {selectedReward.detailLabelKm}
                  </label>
                  <input
                    id="voucher-account-input"
                    type="text"
                    value={accountInput}
                    onChange={(e) => setAccountInput(e.target.value)}
                    placeholder={selectedReward.detailPlaceholder}
                    className="w-full min-h-[44px] rounded-xl bg-zinc-50 border border-zinc-300 text-zinc-900 placeholder:text-zinc-400 focus:bg-white focus:border-[#A51438] focus:outline-none focus:ring-1 focus:ring-[#A51438] px-3 text-xs transition-colors"
                  />
                </div>
              )}

              <div className="rounded-xl bg-zinc-50 border border-zinc-200 p-3 space-y-1.5 text-xs">
                <div className="flex justify-between text-zinc-600">
                  <span>ពិន្ទុបច្ចុប្បន្ន</span>
                  <span className="font-mono tabular-nums text-zinc-900 font-medium">
                    {formatPointsValue(currentPoints)} ពិន្ទុ
                  </span>
                </div>
                <div className="flex justify-between text-zinc-600">
                  <span>ត្រូវកាត់ពិន្ទុ</span>
                  <span className="font-mono tabular-nums text-[#A51438] font-bold">
                    -{formatPointsValue(selectedReward.pointsCost)} ពិន្ទុ
                  </span>
                </div>
                <div className="border-t border-zinc-200 pt-1.5 flex justify-between font-semibold">
                  <span className="text-zinc-900">ពិន្ទុនៅសល់</span>
                  <span className="font-mono tabular-nums text-emerald-700 font-bold">
                    {formatPointsValue(
                      currentPoints - selectedReward.pointsCost
                    )}{' '}
                    ពិន្ទុ
                  </span>
                </div>
              </div>

              {modalError && (
                <p className="text-xs text-rose-700 font-medium">{modalError}</p>
              )}

              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  disabled={isRedeeming}
                  onClick={() => setSelectedReward(null)}
                  onDoubleClick={() => scrollMainViewToTop()}
                  className="touch-manipulation min-h-[44px] px-3 py-2.5 rounded-xl bg-zinc-100 hover:bg-zinc-200 border border-zinc-300 text-zinc-900 text-xs font-bold transition-all"
                >
                  បោះបង់ (Cancel)
                </button>
                <button
                  type="button"
                  disabled={isRedeeming}
                  onClick={handleConfirmRedeem}
                  onDoubleClick={() => scrollMainViewToTop()}
                  className="touch-manipulation min-h-[44px] px-3 py-2.5 rounded-xl bg-[#A51438] hover:bg-[#8A0F2E] text-white text-xs font-bold shadow-sm transition-all inline-flex items-center justify-center gap-1.5 disabled:opacity-60"
                >
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>{isRedeeming ? 'កំពុងដំណើរការ...' : 'បញ្ជាក់ប្តូរ'}</span>
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
