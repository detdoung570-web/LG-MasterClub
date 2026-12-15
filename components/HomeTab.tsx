"use client";

import { useEffect, useMemo, useState } from "react";
import Image from "next/image";
import {
  AirVent,
  Calendar,
  CheckCircle2,
  ChevronRight,
  Clock,
  Gift,
  QrCode,
  Sparkles,
  Wrench,
  XCircle,
} from "lucide-react";
import { motion } from "motion/react";
import InstallationDetailModal, {
  getInstallationStatusKind,
} from "@/components/InstallationDetailModal";
import { formatPointsValue } from "@/lib/pointsUtils";
import {
  formatPhnomPenhDateRange,
  getActivePromotions,
  parsePromotionTimestampMs,
} from "@/lib/promoUtils";
import { scrollMainViewToTop } from "@/lib/scrollUtils";
import type {
  InstallationRecord,
  PromotionRecord,
  RacModel,
  RewardItem,
  TechnicianProfile,
} from "@/types/club";

interface HomeTabProps {
  profile: TechnicianProfile;
  installations: InstallationRecord[];
  rewards: RewardItem[];
  promotions?: PromotionRecord[];
  racModels?: RacModel[];
  onNavigateToScan: () => void;
  onNavigateToRewards: () => void;
  onViewAllHistory: () => void;
}

const HOME_RECENT_LIMIT = 3;

export default function HomeTab({
  profile,
  installations,
  rewards,
  promotions,
  racModels,
  onNavigateToScan,
  onNavigateToRewards,
  onViewAllHistory,
}: HomeTabProps) {
  const [selectedInstallation, setSelectedInstallation] =
    useState<InstallationRecord | null>(null);
  const [failedRewardImageId, setFailedRewardImageId] = useState<string | null>(
    null
  );
  const [promoClockMs, setPromoClockMs] = useState<number>(() => Date.now());

  useEffect(() => {
    const syncClock = () => {
      if (document.visibilityState === "visible") {
        setPromoClockMs(Date.now());
      }
    };
    const onFocus = () => setPromoClockMs(Date.now());
    document.addEventListener("visibilitychange", syncClock);
    window.addEventListener("focus", onFocus);
    return () => {
      document.removeEventListener("visibilitychange", syncClock);
      window.removeEventListener("focus", onFocus);
    };
  }, []);

  useEffect(() => {
    if (!promotions || promotions.length === 0) return;
    const nowMs = Date.now();
    let nearestDeltaMs: number | null = null;

    for (const promo of promotions) {
      if (promo.status === "ended" || promo.status === "expired") continue;
      if (promo.endedAt || promo.isActive === false) continue;

      const startMs = parsePromotionTimestampMs(promo.startDate, promo.timezone);
      const endMs = parsePromotionTimestampMs(promo.endDate, promo.timezone);

      if (promo.status === "scheduled" && Number.isFinite(startMs)) {
        const delta = startMs - nowMs;
        if (delta <= 0) {
          nearestDeltaMs = 50;
          break;
        }
        if (nearestDeltaMs === null || delta < nearestDeltaMs) {
          nearestDeltaMs = delta;
        }
      }

      if (Number.isFinite(endMs)) {
        const delta = endMs - nowMs;
        if (delta <= 0) {
          nearestDeltaMs = 50;
          break;
        }
        if (nearestDeltaMs === null || delta < nearestDeltaMs) {
          nearestDeltaMs = delta;
        }
      }
    }

    if (nearestDeltaMs === null) return;
    const delay = Math.min(2_000_000_000, Math.max(50, nearestDeltaMs + 250));
    const timer = window.setTimeout(() => {
      setPromoClockMs(Date.now());
    }, delay);
    return () => window.clearTimeout(timer);
  }, [promotions]);

  const activePromotions = useMemo(() => {
    if (!promotions || promotions.length === 0) return [];
    const availableCodes =
      racModels && racModels.length > 0
        ? racModels.map((m) => m.code)
        : undefined;
    return getActivePromotions(promotions, promoClockMs, {
      modelCodes: availableCodes,
    });
  }, [promotions, racModels, promoClockMs]);

  const recentInstallations = installations.slice(0, HOME_RECENT_LIMIT);

  const nextReward = useMemo(() => {
    const inStockRewards = rewards
      .filter((r) => r.stock > 0 && r.pointsCost > 0)
      .sort((a, b) => a.pointsCost - b.pointsCost);

    const pool =
      inStockRewards.length > 0
        ? inStockRewards
        : [...rewards]
            .filter((r) => r.pointsCost > 0)
            .sort((a, b) => a.pointsCost - b.pointsCost);

    if (pool.length === 0) return null;

    const upcoming = pool.find((r) => r.pointsCost > profile.points);
    return upcoming ?? pool[0];
  }, [rewards, profile.points]);

  const nextRewardProgress = useMemo(() => {
    if (!nextReward || nextReward.pointsCost <= 0) {
      return { percent: 0, missing: 0, isUnlocked: false };
    }
    const percent = Math.min(
      100,
      Math.max(0, (profile.points / nextReward.pointsCost) * 100)
    );
    const missing = Math.max(
      0,
      Number((nextReward.pointsCost - profile.points).toFixed(4))
    );
    return {
      percent,
      missing,
      isUnlocked: profile.points >= nextReward.pointsCost,
    };
  }, [nextReward, profile.points]);

  const activePromoSection = useMemo(() => {
    if (activePromotions.length === 0) return null;

    return (
      <section aria-label="Active promotions" className="space-y-2.5">
        {activePromotions.map((promo) => {
          const dateLabel = formatPhnomPenhDateRange(
            promo.startDate,
            promo.endDate
          );
          const badgeText = promo.badgeKm || "ប្រូម៉ូសិនពិសេស";
          const bonusLabel =
            promo.multiplierBadgeKm ||
            `+${formatPointsValue(promo.bonusPoints)} Pts`;

          return (
            <button
              key={promo.id}
              type="button"
              onClick={onNavigateToScan}
              onDoubleClick={() => scrollMainViewToTop()}
              className="touch-manipulation w-full text-left rounded-2xl bg-[#18181B] text-white border border-zinc-800 shadow-sm hover:border-[#9E0B32] active:scale-[0.99] transition-all p-4 space-y-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#9E0B32]"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#9E0B32] text-[10.5px] font-bold text-white">
                  <Sparkles className="w-3 h-3 shrink-0" />
                  <span>{badgeText}</span>
                </span>
                <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-white/10 border border-white/15 text-[11px] font-bold text-amber-300 font-mono">
                  {bonusLabel}
                </span>
              </div>

              <div>
                <p className="text-[13.5px] font-bold text-white leading-snug">
                  {promo.titleKm || promo.summaryKm}
                </p>
                {promo.subtitleKm && (
                  <p className="text-[11.5px] text-zinc-300 mt-0.5 leading-relaxed">
                    {promo.subtitleKm}
                  </p>
                )}
              </div>

              {promo.modelCodes.length > 0 && (
                <div className="flex flex-wrap gap-1.5 pt-0.5">
                  {promo.modelCodes.map((code) => (
                    <span
                      key={`${promo.id}-${code}`}
                      className="px-2 py-0.5 rounded bg-white/10 border border-white/15 text-[10.5px] font-mono font-semibold text-white"
                    >
                      {code}
                    </span>
                  ))}
                </div>
              )}

              {dateLabel && (
                <div className="flex items-center justify-between gap-2 pt-1 border-t border-white/10 text-[10.5px] text-zinc-300">
                  <span className="inline-flex items-center gap-1 truncate">
                    <Calendar className="w-3 h-3 text-zinc-400 shrink-0" />
                    <span className="truncate">{dateLabel}</span>
                  </span>
                  <span className="font-bold text-rose-300 shrink-0">
                    ស្កេនឥឡូវ →
                  </span>
                </div>
              )}
            </button>
          );
        })}
      </section>
    );
  }, [activePromotions, onNavigateToScan]);

  return (
    <div className="space-y-5">
      {/* Primary Action CTA Button */}
      <button
        type="button"
        onClick={onNavigateToScan}
        onDoubleClick={() => scrollMainViewToTop()}
        className="touch-manipulation w-full min-h-[54px] px-4 py-3.5 rounded-xl bg-[#9E0B32] hover:bg-[#7F0827] active:scale-[0.98] transition-all duration-150 shadow-md shadow-[#9E0B32]/20 flex items-center justify-center gap-2.5 text-white font-bold text-[13.5px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-offset-[#f5f5f7] focus-visible:ring-[#9E0B32]"
      >
        <QrCode className="w-5 h-5 shrink-0" strokeWidth={2.2} />
        <span className="leading-snug text-center">
          ស្កេនបាកូដ និង យកពិន្ទុ (Scan Serial &amp; Claim Points)
        </span>
      </button>

      {/* Active Time-Windowed Promotion Banner (hidden when none active/expired/ended) */}
      {activePromoSection}

      {/* 2-Column Stats Grid */}
      <section
        aria-label="Technician summary statistics"
        className="grid grid-cols-2 gap-3"
      >
        <div className="rounded-2xl bg-white border border-zinc-200 shadow-sm p-4 flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-zinc-500">
              ដំឡើងសរុប
            </span>
            <div className="w-8 h-8 rounded-lg bg-[#FDF2F4] border border-[#F3C6D0] flex items-center justify-center">
              <Wrench className="w-4 h-4 text-[#9E0B32]" strokeWidth={2} />
            </div>
          </div>
          <div className="mt-3">
            <p className="text-2xl font-bold text-zinc-900 font-mono tabular-nums leading-none">
              {profile.totalInstallations}{" "}
              <span className="text-sm font-sans font-semibold text-zinc-600">
                គ្រឿង
              </span>
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onNavigateToRewards}
          onDoubleClick={() => scrollMainViewToTop()}
          className="touch-manipulation text-left rounded-2xl bg-white border border-zinc-200 shadow-sm hover:border-[#F3C6D0] active:scale-[0.99] transition-all p-4 flex flex-col justify-between focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#9E0B32]"
        >
          <div className="flex items-center justify-between w-full">
            <span className="text-xs font-medium text-zinc-500">
              ដោះដូររង្វាន់
            </span>
            <div className="w-8 h-8 rounded-lg bg-[#FDF2F4] border border-[#F3C6D0] flex items-center justify-center">
              <Gift className="w-4 h-4 text-[#9E0B32]" strokeWidth={2} />
            </div>
          </div>
          <div className="mt-3">
            <p className="text-2xl font-bold text-zinc-900 font-mono tabular-nums leading-none">
              {profile.totalRedeemed}{" "}
              <span className="text-sm font-sans font-semibold text-zinc-600">
                លើក
              </span>
            </p>
          </div>
        </button>
      </section>

      {/* Recent Activity List */}
      <section aria-label="Recent installation activity" className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-[15px] font-bold text-zinc-900">
            ប្រវត្តិដំឡើងចុងក្រោយ
          </h3>
          <button
            type="button"
            onClick={onViewAllHistory}
            onDoubleClick={() => scrollMainViewToTop()}
            className="touch-manipulation inline-flex items-center gap-0.5 min-h-[40px] px-2.5 py-1.5 -mr-2 rounded-xl text-xs font-bold text-[#9E0B32] hover:bg-[#FDF2F4] active:scale-[0.98] transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#9E0B32]"
          >
            <span>មើលទាំងអស់</span>
            <ChevronRight className="w-4 h-4 shrink-0" />
          </button>
        </div>

        {installations.length === 0 ? (
          <div className="rounded-2xl bg-white border border-zinc-200 shadow-sm p-6 text-center">
            <p className="text-sm font-medium text-zinc-700">
              មិនទាន់មានប្រវត្តិដំឡើងនៅឡើយទេ
            </p>
            <p className="text-xs text-zinc-500 mt-1">
              ចុចប៊ូតុងស្កេនខាងលើដើម្បីទទួលពិន្ទុដំបូងរបស់អ្នក
            </p>
          </div>
        ) : (
          <div className="space-y-2.5">
            {recentInstallations.map((item) => {
              const statusKind = getInstallationStatusKind(item.status);

              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setSelectedInstallation(item)}
                  onDoubleClick={() => scrollMainViewToTop()}
                  className="touch-manipulation w-full min-h-[68px] text-left rounded-2xl bg-white border border-zinc-200 hover:border-[#9E0B32]/45 active:scale-[0.99] transition-all shadow-sm px-3.5 py-3.5 flex items-center justify-between gap-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#9E0B32]"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-xl bg-zinc-50 border border-zinc-200 flex items-center justify-center shrink-0">
                      <AirVent
                        className="w-5 h-5 text-zinc-700"
                        strokeWidth={1.8}
                      />
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-zinc-900 font-mono tracking-tight truncate">
                        {item.modelCode}
                      </p>
                      <p className="text-[11.5px] text-zinc-500 font-mono truncate mt-0.5">
                        {item.serialNumber} • {item.installedAt}
                      </p>
                    </div>
                  </div>

                  <div className="text-right shrink-0 flex flex-col items-end">
                    <p className="text-sm font-bold text-[#9E0B32] font-mono tabular-nums">
                      +{formatPointsValue(item.totalPoints)} Pts
                    </p>
                    {statusKind === "approved" ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 border border-emerald-200 text-[10.5px] font-semibold text-emerald-700 mt-1 whitespace-nowrap">
                        <CheckCircle2 className="w-3 h-3 shrink-0 text-emerald-600" />
                        <span>ត្រូវបានអនុម័ត</span>
                      </span>
                    ) : statusKind === "pending" ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-50 border border-amber-200 text-[10.5px] font-semibold text-amber-800 mt-1 whitespace-nowrap">
                        <Clock className="w-3 h-3 shrink-0 text-amber-700" />
                        <span>កំពុងពិនិត្យ</span>
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-rose-50 border border-rose-200 text-[10.5px] font-semibold text-rose-700 mt-1 whitespace-nowrap">
                        <XCircle className="w-3 h-3 shrink-0" />
                        <span>បដិសេធ</span>
                      </span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </section>

      {/* Next Reward Progress Card (Artboard 1) */}
      {nextReward && (
        <section aria-label="Next reward progress">
          <button
            type="button"
            onClick={onNavigateToRewards}
            onDoubleClick={() => scrollMainViewToTop()}
            className="touch-manipulation w-full text-left rounded-2xl bg-white border border-zinc-200 hover:border-[#F3C6D0] active:scale-[0.99] transition-all shadow-sm p-3.5 flex items-center gap-3.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#9E0B32]"
          >
            <div className="relative w-20 h-20 rounded-xl bg-white border border-[#F3C6D0] overflow-hidden shrink-0 flex items-center justify-center">
              {nextReward.image && failedRewardImageId !== nextReward.id ? (
                <Image
                  src={nextReward.image}
                  alt={nextReward.titleEn || nextReward.titleKm}
                  fill
                  sizes="80px"
                  unoptimized
                  referrerPolicy="no-referrer"
                  onError={() => setFailedRewardImageId(nextReward.id)}
                  className="object-contain p-1.5"
                />
              ) : (
                <Gift className="w-7 h-7 text-[#9E0B32]" strokeWidth={1.8} />
              )}
            </div>

            <div className="flex-1 min-w-0">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-medium text-zinc-500 truncate">
                  រង្វាន់បន្ទាប់ជារបស់អ្នក
                </span>
                <span className="text-xs font-bold text-[#9E0B32] font-mono tabular-nums shrink-0">
                  {formatPointsValue(profile.points)}/
                  {formatPointsValue(nextReward.pointsCost)}
                </span>
              </div>

              <p className="mt-1 text-[13px] font-bold text-zinc-900 truncate">
                {nextReward.titleKm}
              </p>

              <div className="mt-2 h-2 w-full rounded-full bg-zinc-200 overflow-hidden">
                <motion.div
                  initial={false}
                  animate={{ width: `${nextRewardProgress.percent}%` }}
                  transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
                  className="h-full rounded-full bg-[#9E0B32]"
                />
              </div>

              <p
                className={`mt-1.5 text-[10.5px] font-semibold ${
                  nextRewardProgress.isUnlocked
                    ? "text-emerald-700"
                    : "text-[#9E0B32]"
                }`}
              >
                {nextRewardProgress.isUnlocked
                  ? "អ្នកអាចប្តូររង្វាន់នេះបានហើយ!"
                  : `ខ្វះតែ ${formatPointsValue(nextRewardProgress.missing)}ពិន្ទុទៀតប៉ុណ្ណោះ`}
              </p>
            </div>
          </button>
        </section>
      )}

      <InstallationDetailModal
        installation={selectedInstallation}
        onClose={() => setSelectedInstallation(null)}
      />
    </div>
  );
}