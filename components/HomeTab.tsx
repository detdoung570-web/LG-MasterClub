"use client";

import { useEffect, useMemo, useState } from "react";
import Image from "next/image";
import { AirVent, Gift } from "lucide-react";
import { motion } from "motion/react";
import InstallationDetailModal, {
  getInstallationStatusKind,
} from "@/components/InstallationDetailModal";
import {
  formatPointsValue,
  formatPositiveOptionPrice,
} from "@/lib/pointsUtils";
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
  equivalentDollarValue?: number | null;
  onNavigateToScan: () => void;
  onNavigateToRewards: () => void;
  onViewAllHistory: () => void;
}

const HOME_RECENT_LIMIT = 3;

function formatMemberNumber(profile: TechnicianProfile): string {
  if (profile.telegramId && profile.telegramId > 0) {
    const raw = String(profile.telegramId);
    const tail = raw.slice(-6).padStart(4, "0");
    return `LGM ${tail}`;
  }
  const digits = profile.phone.replace(/\D/g, "");
  if (digits.length >= 4) {
    return `LGM ${digits.slice(-6)}`;
  }
  const cleanId = profile.id.replace(/[^a-zA-Z0-9]/g, "").toUpperCase();
  return `LGM ${cleanId.slice(0, 6) || "CLUB"}`;
}

export default function HomeTab({
  profile,
  installations,
  rewards,
  promotions,
  racModels,
  equivalentDollarValue,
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

  const pendingInstallationsCount = useMemo(
    () =>
      installations.filter(
        (item) => getInstallationStatusKind(item.status) === "pending"
      ).length,
    [installations]
  );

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

  const formattedDollarValue = formatPositiveOptionPrice(
    equivalentDollarValue
  );
  const memberNumberLabel = formatMemberNumber(profile);

  const activePromoSection = useMemo(() => {
    if (activePromotions.length === 0) return null;

    return (
      <section aria-label="Active promotions" className="space-y-2.5">
        {activePromotions.map((promo) => {
          const dateLabel = formatPhnomPenhDateRange(
            promo.startDate,
            promo.endDate
          );
          const bonusLabel =
            promo.multiplierBadgeKm ||
            `+${formatPointsValue(promo.bonusPoints)}`;
          const detailLine =
            dateLabel ||
            promo.subtitleKm ||
            (promo.modelCodes.length > 0 ? promo.modelCodes.join(" · ") : "");

          return (
            <button
              key={promo.id}
              type="button"
              onClick={onNavigateToScan}
              onDoubleClick={() => scrollMainViewToTop()}
              className="touch-manipulation w-full text-left rounded-2xl bg-white border border-zinc-200/80 shadow-xs hover:border-[#F3C6D0] active:scale-[0.99] transition-all overflow-hidden flex items-stretch focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#A51438]"
            >
              {/* Crimson Multiplier / Bonus Left Badge */}
              <div className="w-24 shrink-0 bg-[#A51438] text-white px-2.5 py-3.5 flex items-center justify-center text-center">
                <span className="bayon-regular text-xl tracking-wide leading-tight break-words">
                  {bonusLabel}
                </span>
              </div>

              {/* Clean White Title & Short Detail Right Block */}
              <div className="flex-1 min-w-0 px-3.5 py-3 flex flex-col justify-center">
                <p className="text-[13.5px] font-bold text-zinc-950 leading-snug line-clamp-1">
                  {promo.titleKm || promo.summaryKm || promo.badgeKm}
                </p>
                {detailLine && (
                  <p className="text-[11px] text-zinc-500 mt-0.5 truncate">
                    {detailLine}
                  </p>
                )}
              </div>
            </button>
          );
        })}
      </section>
    );
  }, [activePromotions, onNavigateToScan]);

  return (
    <div className="space-y-4">
      {/* Dark Charcoal Member Points Card */}
      <section aria-label="Member points card">
        <div className="rounded-[22px] bg-[#141416] text-white p-5 border border-zinc-800 shadow-md">
          <div className="rounded-2xl border border-white/10 p-4 space-y-5">
            <p className="text-[10px] font-semibold tracking-[0.14em] text-zinc-400 uppercase leading-relaxed">
              LG MASTER
              <br />
              INSTALLATION CLUB
            </p>

            <div>
              <p className="text-xs font-medium text-zinc-300">
                ពិន្ទុរបស់អ្នក
              </p>
              <div className="mt-1 flex items-baseline justify-between gap-2">
                <div className="flex items-baseline gap-1.5 min-w-0">
                  <motion.span
                    key={profile.points}
                    initial={{ scale: 1.04 }}
                    animate={{ scale: 1 }}
                    transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
                    className="text-[42px] font-extrabold text-white font-mono tabular-nums tracking-tight leading-none"
                  >
                    {formatPointsValue(profile.points)}
                  </motion.span>
                  <span className="text-sm font-semibold text-zinc-300">
                    ពិន្ទុ
                  </span>
                </div>

                {formattedDollarValue && (
                  <span className="text-sm font-medium text-zinc-300 font-mono tabular-nums shrink-0">
                    ≈ ${formattedDollarValue}
                  </span>
                )}
              </div>
            </div>

            <div className="flex items-end justify-between gap-3 pt-1">
              <div className="min-w-0">
                <p className="text-[9.5px] font-semibold tracking-widest text-zinc-500 uppercase">
                  MEMBER
                </p>
                <p className="text-xs font-bold tracking-wide text-zinc-100 truncate mt-0.5 uppercase">
                  {profile.displayName}
                </p>
              </div>
              <div className="text-right shrink-0">
                <p className="text-[9.5px] font-semibold tracking-widest text-zinc-500 uppercase">
                  MEMBER NO.
                </p>
                <p className="text-xs font-bold tracking-wider text-zinc-100 font-mono tabular-nums mt-0.5">
                  {memberNumberLabel}
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Active Time-Windowed Promotion Banner (hidden when none active/expired/ended) */}
      {activePromoSection}

      {/* 3-Column Summary Stat Row */}
      <section
        aria-label="Technician summary statistics"
        className="grid grid-cols-3 gap-2.5"
      >
        <button
          type="button"
          onClick={onViewAllHistory}
          onDoubleClick={() => scrollMainViewToTop()}
          className="touch-manipulation text-left rounded-2xl bg-white border border-zinc-200/80 shadow-xs hover:border-[#F3C6D0] active:scale-[0.98] transition-all p-3.5 min-h-[82px] flex flex-col justify-between focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#A51438]"
        >
          <p className="text-xl font-extrabold text-zinc-950 font-mono tabular-nums leading-none">
            {profile.totalInstallations}
          </p>
          <p className="text-[11px] font-medium text-zinc-500 leading-tight mt-2">
            ម៉ាស៊ីនបានតម្លើង
          </p>
        </button>

        <button
          type="button"
          onClick={onViewAllHistory}
          onDoubleClick={() => scrollMainViewToTop()}
          className="touch-manipulation text-left rounded-2xl bg-white border border-zinc-200/80 shadow-xs hover:border-[#F3C6D0] active:scale-[0.98] transition-all p-3.5 min-h-[82px] flex flex-col justify-between focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#A51438]"
        >
          <p className="text-xl font-extrabold text-zinc-950 font-mono tabular-nums leading-none">
            {pendingInstallationsCount}
          </p>
          <p className="text-[11px] font-medium text-zinc-500 leading-tight mt-2">
            កំពុងពិនិត្យ
          </p>
        </button>

        <button
          type="button"
          onClick={onNavigateToRewards}
          onDoubleClick={() => scrollMainViewToTop()}
          className="touch-manipulation text-left rounded-2xl bg-white border border-zinc-200/80 shadow-xs hover:border-[#F3C6D0] active:scale-[0.98] transition-all p-3.5 min-h-[82px] flex flex-col justify-between focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#A51438]"
        >
          <p className="text-xl font-extrabold text-zinc-950 font-mono tabular-nums leading-none">
            {profile.totalRedeemed}
          </p>
          <p className="text-[11px] font-medium text-zinc-500 leading-tight mt-2">
            រង្វាន់បានប្តូរ
          </p>
        </button>
      </section>

      {/* Recent Activity List */}
      <section aria-label="Recent installation activity" className="space-y-2">
        <div className="flex items-center justify-between gap-2 px-0.5">
          <h3 className="text-[15px] font-bold text-zinc-950">
            សកម្មភាពថ្មីៗ
          </h3>
          <button
            type="button"
            onClick={onViewAllHistory}
            onDoubleClick={() => scrollMainViewToTop()}
            className="touch-manipulation min-h-[40px] px-2 -mr-2 rounded-xl text-xs font-bold text-[#A51438] hover:bg-[#FDF2F4] active:scale-[0.98] transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#A51438]"
          >
            មើលទាំងអស់
          </button>
        </div>

        {installations.length === 0 ? (
          <div className="rounded-2xl bg-white border border-zinc-200/80 shadow-xs p-5 text-center">
            <p className="text-sm font-semibold text-zinc-800">
              មិនទាន់មានប្រវត្តិដំឡើងនៅឡើយទេ
            </p>
            <p className="text-xs text-zinc-500 mt-1">
              ចុចប៊ូតុងស្កេនខាងក្រោមដើម្បីទទួលពិន្ទុដំបូងរបស់អ្នក
            </p>
          </div>
        ) : (
          <div className="rounded-2xl bg-white border border-zinc-200/80 shadow-xs divide-y divide-zinc-100 overflow-hidden">
            {recentInstallations.map((item) => {
              const statusKind = getInstallationStatusKind(item.status);
              const statusLabel =
                statusKind === "approved"
                  ? "បានអនុម័ត"
                  : statusKind === "pending"
                    ? "កំពុងពិនិត្យ"
                    : "បដិសេធ";
              const pointsToneClass =
                statusKind === "approved"
                  ? "text-emerald-700"
                  : statusKind === "pending"
                    ? "text-amber-700"
                    : "text-rose-700";

              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setSelectedInstallation(item)}
                  onDoubleClick={() => scrollMainViewToTop()}
                  className="touch-manipulation w-full min-h-[64px] text-left hover:bg-zinc-50/80 active:bg-zinc-100/70 transition-colors px-3.5 py-3 flex items-center justify-between gap-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#A51438]"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-9 h-9 rounded-xl bg-zinc-100 flex items-center justify-center shrink-0">
                      <AirVent
                        className="w-4 h-4 text-zinc-600"
                        strokeWidth={1.8}
                      />
                    </div>
                    <div className="min-w-0">
                      <p className="text-[13.5px] font-bold text-zinc-950 font-mono tracking-tight truncate">
                        {item.modelCode}
                      </p>
                      <p className="text-[11px] text-zinc-500 truncate mt-0.5">
                        {item.installedAt} · {statusLabel}
                      </p>
                    </div>
                  </div>

                  <div className="text-right shrink-0 flex items-baseline gap-1">
                    <span
                      className={`text-[15px] font-extrabold font-mono tabular-nums ${pointsToneClass}`}
                    >
                      +{formatPointsValue(item.totalPoints)}
                    </span>
                    {item.bonusPoints > 0 && (
                      <span className="text-[11px] font-semibold text-zinc-500 font-mono tabular-nums">
                        +{formatPointsValue(item.bonusPoints)}
                      </span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </section>

      {/* Next Reward Progress Card */}
      {nextReward && (
        <section aria-label="Next reward progress">
          <button
            type="button"
            onClick={onNavigateToRewards}
            onDoubleClick={() => scrollMainViewToTop()}
            className="touch-manipulation w-full text-left rounded-2xl bg-white border border-zinc-200/80 hover:border-[#F3C6D0] active:scale-[0.99] transition-all shadow-xs p-3.5 flex items-center gap-3.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#A51438]"
          >
            <div className="relative w-16 h-16 rounded-xl bg-[#F4F4F5] overflow-hidden shrink-0 flex items-center justify-center">
              {nextReward.image && failedRewardImageId !== nextReward.id ? (
                <Image
                  src={nextReward.image}
                  alt={nextReward.titleEn || nextReward.titleKm}
                  fill
                  sizes="64px"
                  unoptimized
                  referrerPolicy="no-referrer"
                  onError={() => setFailedRewardImageId(nextReward.id)}
                  className="object-contain p-1.5"
                />
              ) : (
                <Gift className="w-6 h-6 text-[#A51438]" strokeWidth={1.8} />
              )}
            </div>

            <div className="flex-1 min-w-0">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-medium text-zinc-500 truncate">
                  រង្វាន់បន្ទាប់របស់អ្នក
                </span>
                <span className="text-xs font-bold text-zinc-700 font-mono tabular-nums shrink-0">
                  {formatPointsValue(profile.points)}/
                  {formatPointsValue(nextReward.pointsCost)}
                </span>
              </div>

              <p className="mt-0.5 text-[13.5px] font-bold text-zinc-950 truncate">
                {nextReward.titleKm}
              </p>

              <div className="mt-2 h-2 w-full rounded-full bg-zinc-100 overflow-hidden">
                <motion.div
                  initial={false}
                  animate={{ scaleX: nextRewardProgress.percent / 100 }}
                  transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
                  className="h-full w-full origin-left rounded-full bg-[#A51438]"
                />
              </div>

              <p
                className={`mt-1.5 text-[11px] font-bold ${
                  nextRewardProgress.isUnlocked
                    ? "text-emerald-700"
                    : "text-[#A51438]"
                }`}
              >
                {nextRewardProgress.isUnlocked
                  ? "អ្នកអាចប្តូររង្វាន់នេះបានហើយ"
                  : `ខ្វះតែ ${formatPointsValue(nextRewardProgress.missing)} ពិន្ទុទៀតប៉ុណ្ណោះ`}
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