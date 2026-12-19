'use client';

import { type TouchEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Image from 'next/image';
import {
  AlertCircle,
  Award,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  FileText,
  Gift,
  Hash,
  Phone,
  Search,
  Sparkles,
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
import type {
  PointsTableModelRecord,
  RedemptionRecord,
  RewardItem,
} from '@/types/club';

interface RewardsTabProps {
  currentPoints: number;
  rewards: RewardItem[];
  redemptions: RedemptionRecord[];
  pointsTableModels?: PointsTableModelRecord[];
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

type RewardsFilterTab = 'all' | 'redeemable' | 'history' | 'points';

const TAB_ORDER: readonly RewardsFilterTab[] = [
  'all',
  'redeemable',
  'history',
  'points',
];

const SWIPE_THRESHOLD_PX = 50;

const SHIRT_SIZES = ['M', 'L', 'XL', 'XXL'];

function parseRewardFeatureLines(description?: string): string[] {
  const raw = (description ?? '').trim();
  if (!raw) return [];

  let lines = raw
    .split(/\r?\n+/)
    .map((line) =>
      line
        .replace(/^\s*(?:[•●▪◦\-–—*✓✔☑]|\d+[.)])\s*/, '')
        .trim()
    )
    .filter(Boolean);

  if (lines.length === 1 && (lines[0].includes('•') || lines[0].includes(';'))) {
    const split = lines[0]
      .split(/[•;]/)
      .map((part) => part.trim())
      .filter(Boolean);
    if (split.length > 1) {
      lines = split;
    }
  }

  return lines;
}

export default function RewardsTab({
  currentPoints,
  rewards,
  redemptions,
  pointsTableModels = [],
  isSyncing = false,
  onRedeemReward,
  onHapticImpact,
}: RewardsTabProps) {
  const [activeFilterTab, setActiveFilterTab] =
    useState<RewardsFilterTab>('all');
  const [pointsTableQuery, setPointsTableQuery] = useState<string>('');
  const [selectedReward, setSelectedReward] = useState<RewardItem | null>(null);
  const [selectedRedemption, setSelectedRedemption] =
    useState<RedemptionRecord | null>(null);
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

  // Refs for native swipe gesture tracking & active tab pill auto-scrolling
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);
  const tabButtonRefs = useRef<Record<RewardsFilterTab, HTMLButtonElement | null>>({
    all: null,
    redeemable: null,
    history: null,
    points: null,
  });
  const hasMountedTabScrollRef = useRef(false);

  // Smoothly center the active pill button whenever the active tab changes
  useEffect(() => {
    if (!hasMountedTabScrollRef.current) {
      hasMountedTabScrollRef.current = true;
      return;
    }
    const activeButton = tabButtonRefs.current[activeFilterTab];
    activeButton?.scrollIntoView({
      behavior: 'smooth',
      inline: 'center',
      block: 'nearest',
    });
  }, [activeFilterTab]);

  useEffect(() => {
    if (!selectedReward && !selectedRedemption) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (selectedRedemption) {
        setSelectedRedemption(null);
      } else if (selectedReward && !isRedeeming) {
        setSelectedReward(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [selectedReward, selectedRedemption, isRedeeming]);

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

  const activePointsTableRows = useMemo(
    () =>
      pointsTableModels
        .filter((item) => item.isActive)
        .sort((a, b) => a.sortOrder - b.sortOrder),
    [pointsTableModels]
  );

  const filteredPointsTableRows = useMemo(() => {
    const q = pointsTableQuery.trim().toLowerCase();
    if (!q) return activePointsTableRows;
    return activePointsTableRows.filter(
      (row) =>
        row.modelCode.toLowerCase().includes(q) ||
        row.hpLabel.toLowerCase().includes(q) ||
        String(row.points).includes(q)
    );
  }, [activePointsTableRows, pointsTableQuery]);

  const handleSelectFilterTab = useCallback(
    (nextTab: RewardsFilterTab) => {
      if (nextTab === activeFilterTab) return;
      onHapticImpact('light');
      setActiveFilterTab(nextTab);
    },
    [activeFilterTab, onHapticImpact]
  );

  const handleTouchStart = useCallback((e: TouchEvent<HTMLDivElement>) => {
    if (e.touches.length !== 1) {
      touchStartRef.current = null;
      return;
    }
    const target = e.target as HTMLElement | null;
    if (
      target &&
      (target.tagName === 'INPUT' ||
        target.tagName === 'TEXTAREA' ||
        target.tagName === 'SELECT')
    ) {
      touchStartRef.current = null;
      return;
    }
    const touch = e.touches[0];
    touchStartRef.current = { x: touch.clientX, y: touch.clientY };
  }, []);

  const handleTouchEnd = useCallback(
    (e: TouchEvent<HTMLDivElement>) => {
      const start = touchStartRef.current;
      touchStartRef.current = null;
      if (!start || e.changedTouches.length !== 1) return;

      const touch = e.changedTouches[0];
      const diffX = touch.clientX - start.x;
      const diffY = touch.clientY - start.y;

      // Guard against accidental tab switches during vertical scrolling
      if (Math.abs(diffX) <= Math.abs(diffY) || Math.abs(diffX) <= SWIPE_THRESHOLD_PX) {
        return;
      }

      const currentIndex = TAB_ORDER.indexOf(activeFilterTab);
      if (currentIndex === -1) return;

      if (diffX < 0 && currentIndex < TAB_ORDER.length - 1) {
        // Swipe left -> next tab
        handleSelectFilterTab(TAB_ORDER[currentIndex + 1]);
      } else if (diffX > 0 && currentIndex > 0) {
        // Swipe right -> previous tab
        handleSelectFilterTab(TAB_ORDER[currentIndex - 1]);
      }
    },
    [activeFilterTab, handleSelectFilterTab]
  );

  const handleTouchCancel = useCallback(() => {
    touchStartRef.current = null;
  }, []);

  const openRewardModal = (reward: RewardItem) => {
    onHapticImpact('light');
    setModalError(null);
    setAccountInput('');
    setShirtSize('L');
    setSelectedReward(reward);
  };

  const openRedemptionModal = (record: RedemptionRecord) => {
    onHapticImpact('light');
    setSelectedRedemption(record);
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
    { id: 'redeemable', label: 'អាចប្ដូរបាន', count: redeemableRewards.length },
    { id: 'history', label: 'ប្រវត្តិប្តូរ' },
    { id: 'points', label: 'តារាងពិន្ទុ' },
  ];

  const selectedInStock = selectedReward ? selectedReward.stock > 0 : false;
  const selectedCanAfford = selectedReward
    ? selectedInStock && currentPoints >= selectedReward.pointsCost
    : false;
  const selectedMissingPoints = selectedReward
    ? Math.max(0, Number((selectedReward.pointsCost - currentPoints).toFixed(4)))
    : 0;
  const selectedProgressPercent = selectedReward
    ? selectedReward.pointsCost > 0
      ? Math.min(100, Math.max(0, (currentPoints / selectedReward.pointsCost) * 100))
      : 100
    : 0;
  const selectedOptionPrice = selectedReward
    ? formatPositiveOptionPrice(selectedReward.optionPrice)
    : null;
  const selectedFeatureLines = selectedReward
    ? parseRewardFeatureLines(selectedReward.descriptionKm)
    : [];

  const selectedRedemptionReward = selectedRedemption
    ? rewardLookup.byId.get(selectedRedemption.rewardId) ??
      rewardLookup.byTitle.get(
        selectedRedemption.rewardTitle.trim().toLowerCase()
      )
    : undefined;
  const selectedRedemptionImage = selectedRedemptionReward?.image;
  const showSelectedRedemptionImage = Boolean(
    selectedRedemption &&
      selectedRedemptionImage &&
      !failedHistoryImageIds[selectedRedemption.id]
  );
  const selectedRedemptionOptionPrice = selectedRedemptionReward
    ? formatPositiveOptionPrice(selectedRedemptionReward.optionPrice)
    : null;

  return (
    <div className="space-y-4">
      {/* Rewards Heading + Dark Burgundy Points Pill */}
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[11px] font-medium text-zinc-600 truncate leading-tight">
            ប្តូរពិន្ទុយកផលិតផលពី LG Master Club
          </p>
          <h2 className="text-[22px] font-extrabold text-zinc-950 tracking-tight truncate leading-tight mt-0.5">
            រង្វាន់
          </h2>
        </div>

        <motion.div
          key={currentPoints}
          initial={{ scale: 1.04 }}
          animate={{ scale: 1 }}
          transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
          className="inline-flex items-baseline gap-1.5 px-5 py-2.5 rounded-full bg-gradient-to-r from-[#2D0813] via-[#3B0C1A] to-[#22060E] text-white shadow-xs shrink-0"
        >
          <span className="text-[15px] font-extrabold font-mono tabular-nums leading-none">
            {formatPointsValue(currentPoints)}
          </span>
          <span className="text-[12px] font-bold text-white/95 leading-none">
            ពិន្ទុ
          </span>
        </motion.div>
      </div>

      {/* Four Crimson/White Filter Pill Tabs */}
      <div
        role="tablist"
        aria-label="Rewards filter tabs"
        className="flex items-center gap-1.5 overflow-x-auto py-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {filterTabs.map((tab) => {
          const isActive = activeFilterTab === tab.id;
          return (
            <button
              key={tab.id}
              ref={(el) => {
                tabButtonRefs.current[tab.id] = el;
              }}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => handleSelectFilterTab(tab.id)}
              onDoubleClick={() => scrollMainViewToTop()}
              className={`touch-manipulation min-h-[36px] px-3 py-1.5 rounded-full text-[11.5px] font-bold whitespace-nowrap inline-flex items-center gap-1 transition-all active:scale-[0.97] shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-[#8A0B2B] ${
                isActive
                  ? 'bg-[#8A0B2B] text-white shadow-xs border border-[#8A0B2B]'
                  : 'bg-white border border-[#8A0B2B]/75 text-[#4A0B1B] hover:bg-[#FDF2F4]'
              }`}
            >
              <span>{tab.label}</span>
              {tab.count !== undefined && (
                <span className="font-mono tabular-nums text-[11.5px]">
                  ({tab.count})
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Swipeable Tab Content Area (touch-pan-y preserves smooth vertical scrolling) */}
      <div
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
        onTouchCancel={handleTouchCancel}
        className="touch-pan-y min-h-[240px]"
      >
      {/* Rewards Grid, Points Table, or Redemption History */}
      {activeFilterTab === 'points' ? (
        <section aria-label="Points table" className="space-y-3">
          {activePointsTableRows.length > 6 && (
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[#A51438]/65 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={pointsTableQuery}
                onChange={(e) => setPointsTableQuery(e.target.value)}
                placeholder="ស្វែងរកម៉ូដែល ឬ ចំនួនសេះ (ឧ. 1.5HP, S3-Q09SJ310)..."
                className="w-full min-h-[38px] rounded-full bg-white border border-[#A51438]/35 focus:border-[#A51438] focus:outline-none focus:ring-1 focus:ring-[#A51438]/30 pl-9 pr-8 py-1.5 text-xs text-zinc-900 placeholder:text-zinc-400"
              />
              {pointsTableQuery && (
                <button
                  type="button"
                  onClick={() => setPointsTableQuery('')}
                  aria-label="Clear points table search"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-full text-zinc-400 hover:text-[#A51438]"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          )}

          {isSyncing && activePointsTableRows.length === 0 ? (
            <div className="rounded-2xl border border-[#A50034] bg-white p-4 space-y-2.5 shadow-2xs">
              <div className="h-9 rounded-lg bg-[#FBECEF] animate-pulse" />
              <div className="h-9 rounded-lg bg-zinc-100 animate-pulse" />
              <div className="h-9 rounded-lg bg-[#FBECEF] animate-pulse" />
              <div className="h-9 rounded-lg bg-zinc-100 animate-pulse" />
            </div>
          ) : filteredPointsTableRows.length === 0 ? (
            <div className="rounded-2xl bg-white border border-[#A50034]/65 shadow-2xs p-6 text-center space-y-2.5">
              <div className="w-11 h-11 rounded-2xl bg-[#FBECEF] border border-[#F3C6D0] flex items-center justify-center mx-auto">
                <Award className="w-5 h-5 text-[#A50034]" />
              </div>
              <p className="text-xs font-bold text-zinc-900">
                {pointsTableQuery.trim()
                  ? 'រកមិនឃើញម៉ូដែលដែលត្រូវនឹងការស្វែងរកទេ'
                  : 'មិនទាន់មានទិន្នន័យតារាងពិន្ទុនៅឡើយទេ'}
              </p>
              {pointsTableQuery.trim() && (
                <button
                  type="button"
                  onClick={() => setPointsTableQuery('')}
                  className="touch-manipulation min-h-[36px] px-4 py-1.5 rounded-full bg-[#A50034] hover:bg-[#8A0F2E] text-white text-xs font-bold transition-colors"
                >
                  បង្ហាញទាំងអស់
                </button>
              )}
            </div>
          ) : (
            <div className="rounded-[18px] border border-[#A50034] bg-white overflow-hidden shadow-2xs">
              <table className="w-full border-collapse text-center table-fixed">
                <thead>
                  <tr className="border-b border-[#A50034] text-[12px] font-bold">
                    <th
                      scope="col"
                      className="py-3.5 px-1.5 bg-white text-zinc-950 border-r border-[#A50034] w-[17%] whitespace-nowrap"
                    >
                      លេខរៀង
                    </th>
                    <th
                      scope="col"
                      className="py-3.5 px-2 bg-[#A50034] text-white border-r border-[#A50034] w-[33%] whitespace-nowrap"
                    >
                      ម៉ូដែល
                    </th>
                    <th
                      scope="col"
                      className="py-3.5 px-1.5 bg-white text-zinc-950 border-r border-[#A50034] w-[20%] whitespace-nowrap"
                    >
                      ចំនួនសេះ
                    </th>
                    <th
                      scope="col"
                      className="py-3.5 px-2 bg-[#A50034] text-white w-[30%] whitespace-nowrap"
                    >
                      ពិន្ទុដែលទទួលបាន
                    </th>
                  </tr>
                </thead>
                <tbody className="text-[13px]">
                  {filteredPointsTableRows.map((row, index) => {
                    const promoBonus =
                      typeof row.bonusPoints === 'number' && row.bonusPoints > 0
                        ? row.bonusPoints
                        : 0;
                    const displayOrder = pointsTableQuery.trim()
                      ? row.sortOrder
                      : index + 1;

                    return (
                      <tr
                        key={row.id}
                        className="border-b last:border-b-0 border-[#A50034]"
                      >
                        <td className="py-3 px-1.5 bg-white text-zinc-950 border-r border-[#A50034] font-medium tabular-nums">
                          {displayOrder}
                        </td>
                        <td className="py-3 px-2 bg-[#FBECEF] text-[#A50034] border-r border-[#A50034] font-medium tracking-tight break-all leading-snug">
                          {row.modelCode}
                        </td>
                        <td className="py-3 px-1.5 bg-white text-zinc-950 border-r border-[#A50034] font-medium whitespace-nowrap">
                          {row.hpLabel}
                        </td>
                        <td className="py-3 px-2 bg-[#FBECEF] text-[#A50034] font-medium whitespace-nowrap leading-snug">
                          <span className="tabular-nums">
                            {formatPointsValue(row.points)} Points
                          </span>
                          {promoBonus > 0 && (
                            <span className="mt-1 inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-white border border-[#A50034]/35 text-[10px] font-bold text-[#A50034] font-mono tabular-nums ml-1">
                              <Sparkles className="w-2.5 h-2.5 shrink-0" />
                              +{formatPointsValue(promoBonus)}
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      ) : activeFilterTab === 'history' ? (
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
                className="touch-manipulation min-h-[40px] px-4 py-2 rounded-full bg-[#A51438] hover:bg-[#8A0F2E] text-white text-xs font-bold transition-colors"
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
                    onClick={() => openRedemptionModal(item)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        openRedemptionModal(item);
                      }
                    }}
                    className="rounded-2xl bg-white border border-zinc-200/80 hover:border-[#A51438]/60 hover:bg-[#FFF9FA] active:scale-[0.99] transition-all cursor-pointer shadow-xs px-3.5 py-3 flex items-center justify-between gap-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#A51438]"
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
                            loading="lazy"
                            decoding="async"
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
                  className="touch-manipulation min-h-[40px] px-4 py-2 rounded-full bg-[#A51438] hover:bg-[#8A0F2E] text-white text-xs font-bold transition-colors"
                >
                  បង្ហាញរង្វាន់ទាំងអស់
                </button>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-3.5">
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
                    onClick={() => openRewardModal(reward)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        openRewardModal(reward);
                      }
                    }}
                    className="rounded-[18px] bg-white border border-[#5A1828]/80 shadow-2xs p-2.5 flex flex-col justify-between cursor-pointer hover:border-[#A51438] active:scale-[0.99] transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#A51438]"
                  >
                    {/* Top Image Frame: Soft blush container with crisp white inner product box */}
                    <div>
                      <div className="rounded-[14px] bg-[#FBF2F4] p-2.5">
                        <div className="relative w-full aspect-square rounded-[10px] bg-white overflow-hidden flex items-center justify-center">
                          {reward.image && !failedImageIds[reward.id] ? (
                            <Image
                              src={reward.image}
                              alt={reward.titleEn || reward.titleKm}
                              fill
                              sizes="(max-width: 640px) 42vw, 170px"
                              loading="lazy"
                              decoding="async"
                              unoptimized
                              referrerPolicy="no-referrer"
                              onError={() =>
                                setFailedImageIds((prev) => ({
                                  ...prev,
                                  [reward.id]: true,
                                }))
                              }
                              className="object-contain p-2"
                            />
                          ) : (
                            <Gift
                              className="w-8 h-8 text-[#A51438]"
                              strokeWidth={1.7}
                            />
                          )}
                        </div>
                      </div>

                      {/* Product Title / Model */}
                      <h3 className="mt-2.5 text-[12px] font-bold text-zinc-950 leading-snug line-clamp-2 break-words">
                        {reward.titleKm}
                      </h3>
                    </div>

                    {/* Points Cost + Conditional Option Price + Action Pill */}
                    <div className="mt-auto pt-2 space-y-2.5">
                      <div className="flex items-baseline justify-between gap-1.5 min-h-[20px]">
                        <div className="flex items-baseline gap-0.5 min-w-0">
                          <span className="text-[15px] font-extrabold text-[#6E0D25] font-mono tabular-nums leading-none">
                            {formatPointsValue(reward.pointsCost)}
                          </span>
                          <span className="text-[11px] font-bold text-[#6E0D25] leading-none">
                            ពិន្ទុ
                          </span>
                        </div>

                        {formattedOptionPrice && (
                          <span className="text-[10.5px] font-semibold text-zinc-500 font-mono tabular-nums whitespace-nowrap shrink-0">
                            ≈ ${formattedOptionPrice}
                          </span>
                        )}
                      </div>

                      {canAfford ? (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            openRewardModal(reward);
                          }}
                          onDoubleClick={() => scrollMainViewToTop()}
                          className="touch-manipulation w-full min-h-[34px] px-3 py-1.5 rounded-full bg-gradient-to-r from-[#A51438] to-[#870C2B] hover:from-[#8E102F] hover:to-[#720923] text-white text-[11.5px] font-bold shadow-xs active:scale-[0.98] transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-1 focus-visible:ring-[#A51438]"
                        >
                          ប្តូរយក
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            openRewardModal(reward);
                          }}
                          className={`w-full min-h-[34px] px-2.5 py-1.5 rounded-full text-[11px] font-bold flex items-center justify-center gap-1 whitespace-nowrap transition-opacity ${
                            !inStock
                              ? 'bg-zinc-200 text-zinc-600'
                              : 'bg-[linear-gradient(90deg,#800827_0%,#A50034_50%,#800827_100%)] text-white'
                          }`}
                        >
                          {!inStock ? (
                            <span>អស់ស្តុក</span>
                          ) : (
                            <>
                              <span className="font-medium text-white">
                                ខ្វះ
                              </span>
                              <span className="font-extrabold font-mono tabular-nums text-white">
                                {formatPointsValue(missingPoints)}
                              </span>
                              <span className="font-medium text-white">
                                ពិន្ទុ
                              </span>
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
      </div>

      {/* Reward Detail & Confirmation Modal */}
      <AnimatePresence>
        {selectedReward && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 bg-zinc-950/50 backdrop-blur-xs flex items-end sm:items-center justify-center p-4"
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
              className="w-full max-w-sm max-h-[88vh] overflow-y-auto rounded-[28px] bg-white border border-zinc-200/90 p-5 shadow-2xl space-y-4"
            >
              {/* 1. Modal Header & Circular Close Button */}
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h3
                    id="redeem-modal-title"
                    className="text-[15.5px] font-extrabold text-zinc-950 leading-snug break-words"
                  >
                    {selectedReward.titleKm}
                  </h3>
                  <div className="flex flex-wrap items-center gap-1.5 mt-1 text-xs text-zinc-500">
                    <Award className="w-3.5 h-3.5 text-[#A51438] shrink-0" />
                    <span className="font-bold text-[#A51438] font-mono tabular-nums">
                      {formatPointsValue(selectedReward.pointsCost)} ពិន្ទុ
                    </span>
                    {selectedOptionPrice && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono font-semibold text-zinc-600 tabular-nums">
                          ≈ ${selectedOptionPrice}
                        </span>
                      </>
                    )}
                  </div>
                </div>

                <button
                  type="button"
                  disabled={isRedeeming}
                  onClick={() => setSelectedReward(null)}
                  onDoubleClick={() => scrollMainViewToTop()}
                  aria-label="Close modal"
                  className="touch-manipulation w-9 h-9 rounded-full border border-zinc-300/90 bg-white hover:bg-zinc-50 text-zinc-600 hover:text-zinc-950 flex items-center justify-center transition-colors shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* 2. Clean Product Showcase */}
              <div className="rounded-2xl bg-[#FBF2F4] p-3">
                <div className="relative w-full h-44 rounded-xl bg-white overflow-hidden flex items-center justify-center">
                  {selectedReward.image && !failedImageIds[selectedReward.id] ? (
                    <Image
                      src={selectedReward.image}
                      alt={selectedReward.titleEn || selectedReward.titleKm}
                      fill
                      sizes="320px"
                      unoptimized
                      referrerPolicy="no-referrer"
                      onError={() =>
                        setFailedImageIds((prev) => ({
                          ...prev,
                          [selectedReward.id]: true,
                        }))
                      }
                      className="object-contain p-3"
                    />
                  ) : (
                    <Gift
                      className="w-12 h-12 text-[#A51438]"
                      strokeWidth={1.6}
                    />
                  )}
                </div>
              </div>

              {/* 3. Compact Points Progress & Gap Indicator */}
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2 text-xs">
                  {!selectedInStock ? (
                    <span className="inline-flex items-center gap-1.5 font-bold text-zinc-600">
                      <AlertCircle className="w-3.5 h-3.5 text-zinc-500 shrink-0" />
                      <span>អស់ស្តុកបណ្តោះអាសន្ន</span>
                    </span>
                  ) : selectedCanAfford ? (
                    <span className="inline-flex items-center gap-1.5 font-bold text-emerald-700">
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                      <span>គ្រប់គ្រាន់អាចប្តូរបាន</span>
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 font-bold text-[#A51438]">
                      <AlertCircle className="w-3.5 h-3.5 text-[#A51438] shrink-0" />
                      <span>
                        អ្នកនៅខ្វះ {formatPointsValue(selectedMissingPoints)}{' '}
                        ពិន្ទុ
                      </span>
                    </span>
                  )}

                  <span className="font-mono font-bold text-zinc-800 tabular-nums shrink-0">
                    {formatPointsValue(currentPoints)}/
                    {formatPointsValue(selectedReward.pointsCost)}
                  </span>
                </div>

                <div className="h-1.5 w-full rounded-full bg-zinc-200/80 overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${
                      selectedCanAfford
                        ? 'bg-emerald-600'
                        : 'bg-gradient-to-r from-[#A51438] to-[#870C2B]'
                    }`}
                    style={{ width: `${selectedProgressPercent}%` }}
                  />
                </div>
              </div>

              {/* 4. Icon-Driven Features (លក្ខណៈពិសេស) */}
              <div className="space-y-2">
                <p className="text-xs font-bold text-zinc-900">ពិពណ៌នា (Description)</p>
                <div className="rounded-2xl bg-zinc-50/70 border border-zinc-200/90 p-3.5 space-y-2">
                  {(selectedFeatureLines.length > 0
                    ? selectedFeatureLines
                    : ['រង្វាន់ផ្លូវការ LG MasterClub']
                  ).map((line, idx) => (
                    <div
                      key={`${selectedReward.id}-feat-${idx}`}
                      className="flex items-start gap-2 text-xs text-zinc-700 leading-relaxed"
                    >
                      <span className="w-4 h-4 rounded-full bg-[#FDF2F4] border border-[#F3C6D0] flex items-center justify-center shrink-0 mt-0.5">
                        <Check
                          className="w-2.5 h-2.5 text-[#A51438]"
                          strokeWidth={2.6}
                        />
                      </span>
                      <span className="break-words">{line}</span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Conditional Fulfillment Inputs (only when eligible to redeem) */}
              {selectedCanAfford && selectedReward.requiresDetail === 'size' && (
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
                        className={`touch-manipulation min-h-[38px] rounded-xl text-xs font-bold border transition-all ${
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

              {selectedCanAfford &&
                selectedReward.requiresDetail === 'phone' && (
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
                      className="w-full min-h-[42px] rounded-xl bg-zinc-50 border border-zinc-300 text-zinc-900 placeholder:text-zinc-400 focus:bg-white focus:border-[#A51438] focus:outline-none focus:ring-1 focus:ring-[#A51438] px-3 text-xs transition-colors"
                    />
                  </div>
                )}

              {modalError && (
                <p className="text-xs text-rose-700 font-medium">{modalError}</p>
              )}

              {/* Prominent Full-Width Footer Action */}
              {selectedCanAfford ? (
                <button
                  type="button"
                  disabled={isRedeeming}
                  onClick={handleConfirmRedeem}
                  onDoubleClick={() => scrollMainViewToTop()}
                  className="touch-manipulation w-full min-h-[46px] px-4 py-2.5 rounded-full bg-gradient-to-r from-[#A51438] to-[#870C2B] hover:from-[#8E102F] hover:to-[#720923] text-white text-xs font-bold shadow-sm transition-all inline-flex items-center justify-center gap-1.5 disabled:opacity-60 active:scale-[0.99]"
                >
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>
                    {isRedeeming
                      ? 'កំពុងដំណើរការ...'
                      : `ប្តូរយក (${formatPointsValue(selectedReward.pointsCost)} ពិន្ទុ)`}
                  </span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setSelectedReward(null)}
                  onDoubleClick={() => scrollMainViewToTop()}
                  className="touch-manipulation w-full min-h-[46px] px-4 py-2.5 rounded-full bg-gradient-to-r from-[#2D0813] via-[#5B0B21] to-[#2D0813] hover:opacity-95 text-white text-xs font-bold shadow-sm transition-all active:scale-[0.99]"
                >
                  បិទ (Close)
                </button>
              )}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Redemption History Detail Preview Modal */}
      <AnimatePresence>
        {selectedRedemption && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 bg-zinc-950/50 backdrop-blur-xs flex items-end sm:items-center justify-center p-4"
            onClick={() => setSelectedRedemption(null)}
          >
            <motion.div
              initial={{ opacity: 0, y: 24, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 16, scale: 0.96 }}
              transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
              onClick={(e) => e.stopPropagation()}
              role="dialog"
              aria-modal="true"
              aria-labelledby="redemption-preview-title"
              className="w-full max-w-sm max-h-[88vh] overflow-y-auto rounded-[28px] bg-white border border-zinc-200/90 p-5 shadow-2xl space-y-4"
            >
              {/* Header: Reward Title + Compact Badges + Close (×) */}
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 space-y-1.5">
                  <h3
                    id="redemption-preview-title"
                    className="text-[15.5px] font-extrabold text-zinc-950 leading-snug break-words"
                  >
                    {selectedRedemption.rewardTitle}
                  </h3>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#FDF2F4] border border-[#F3C6D0] text-[11px] font-mono font-bold text-[#A51438] tabular-nums">
                      -{formatPointsValue(selectedRedemption.pointsCost)} ពិន្ទុ
                    </span>

                    {selectedRedemption.status === 'approved' ? (
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-[11px] font-bold text-emerald-700">
                        <CheckCircle2 className="w-3 h-3 shrink-0" />
                        <span>បានអនុម័ត</span>
                      </span>
                    ) : selectedRedemption.status === 'rejected' ? (
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-rose-50 border border-rose-200 text-[11px] font-bold text-rose-700">
                        <XCircle className="w-3 h-3 shrink-0" />
                        <span>បដិសេធ</span>
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-[11px] font-bold text-amber-700">
                        <Clock className="w-3 h-3 shrink-0" />
                        <span>កំពុងពិនិត្យ</span>
                      </span>
                    )}

                    {selectedRedemptionOptionPrice && (
                      <span className="text-[11px] font-mono font-semibold text-zinc-500 tabular-nums">
                        ≈ ${selectedRedemptionOptionPrice}
                      </span>
                    )}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setSelectedRedemption(null)}
                  onDoubleClick={() => scrollMainViewToTop()}
                  aria-label="Close modal"
                  className="touch-manipulation w-9 h-9 rounded-full border border-zinc-300/90 bg-white hover:bg-zinc-50 text-zinc-600 hover:text-zinc-950 flex items-center justify-center transition-colors shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Centered Reward Image Frame */}
              <div className="rounded-2xl bg-[#FBF2F4] p-3">
                <div className="relative w-full h-40 rounded-xl bg-white overflow-hidden flex items-center justify-center">
                  {showSelectedRedemptionImage && selectedRedemptionImage ? (
                    <Image
                      src={selectedRedemptionImage}
                      alt={selectedRedemption.rewardTitle}
                      fill
                      sizes="320px"
                      unoptimized
                      referrerPolicy="no-referrer"
                      onError={() =>
                        setFailedHistoryImageIds((prev) => ({
                          ...prev,
                          [selectedRedemption.id]: true,
                        }))
                      }
                      className="object-contain p-3"
                    />
                  ) : (
                    <Gift
                      className="w-12 h-12 text-[#A51438]"
                      strokeWidth={1.6}
                    />
                  )}
                </div>
              </div>

              {/* Key Metadata Details */}
              <div className="rounded-2xl bg-zinc-50/80 border border-zinc-200/90 p-3.5 space-y-2.5 text-xs">
                <div className="flex items-center justify-between gap-3">
                  <span className="inline-flex items-center gap-1.5 text-zinc-500 font-medium">
                    <Hash className="w-3.5 h-3.5 text-[#A51438] shrink-0" />
                    <span>លេខកូដយោង</span>
                  </span>
                  <span className="font-mono font-bold text-zinc-900 truncate">
                    {selectedRedemption.referenceCode}
                  </span>
                </div>

                <div className="flex items-center justify-between gap-3 border-t border-zinc-200/70 pt-2.5">
                  <span className="inline-flex items-center gap-1.5 text-zinc-500 font-medium">
                    <Calendar className="w-3.5 h-3.5 text-[#A51438] shrink-0" />
                    <span>កាលបរិច្ឆេទប្តូរ</span>
                  </span>
                  <span className="font-mono font-semibold text-zinc-800 truncate">
                    {selectedRedemption.redeemedAt}
                  </span>
                </div>

                <div className="flex items-center justify-between gap-3 border-t border-zinc-200/70 pt-2.5">
                  <span className="inline-flex items-center gap-1.5 text-zinc-500 font-medium">
                    <Award className="w-3.5 h-3.5 text-[#A51438] shrink-0" />
                    <span>ពិន្ទុបានកាត់</span>
                  </span>
                  <span className="font-mono font-bold text-[#A51438] tabular-nums">
                    -{formatPointsValue(selectedRedemption.pointsCost)} ពិន្ទុ
                  </span>
                </div>

                {selectedRedemption.fulfillmentNote?.trim() && (
                  <div className="flex items-start justify-between gap-3 border-t border-zinc-200/70 pt-2.5">
                    <span className="inline-flex items-center gap-1.5 text-zinc-500 font-medium shrink-0">
                      <FileText className="w-3.5 h-3.5 text-[#A51438] shrink-0" />
                      <span>កំណត់សម្គាល់</span>
                    </span>
                    <span className="font-medium text-zinc-800 text-right break-words">
                      {selectedRedemption.fulfillmentNote.trim()}
                    </span>
                  </div>
                )}
              </div>

              {/* Bottom Close Action */}
              <button
                type="button"
                onClick={() => setSelectedRedemption(null)}
                onDoubleClick={() => scrollMainViewToTop()}
                className="touch-manipulation w-full min-h-[46px] px-4 py-2.5 rounded-full bg-gradient-to-r from-[#A51438] to-[#870C2B] hover:from-[#8E102F] hover:to-[#720923] text-white text-xs font-bold shadow-sm transition-all active:scale-[0.99]"
              >
                បិទ (Close)
              </button>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}