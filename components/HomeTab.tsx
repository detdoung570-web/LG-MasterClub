"use client";

import { useEffect, useMemo, useState } from "react";
import { AirVent, ArrowUpRight, Gift, ScanBarcode } from "lucide-react";
import { motion } from "motion/react";
import {
  formatPointsValue,
  formatPositiveOptionPrice,
} from "@/lib/pointsUtils";
import {
  PROMO_TIMEZONE,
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

const KHMER_MONTHS = [
  "មករា",
  "កុម្ភៈ",
  "មីនា",
  "មេសា",
  "ឧសភា",
  "មិថុនា",
  "កក្កដា",
  "សីហា",
  "កញ្ញា",
  "តុលា",
  "វិច្ឆិកា",
  "ធ្នូ",
] as const;

function formatKhmerPhnomPenhDate(iso: string, timezone?: string): string | null {
  const ms = parsePromotionTimestampMs(iso, timezone || PROMO_TIMEZONE);
  if (!Number.isFinite(ms)) return null;

  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: PROMO_TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  const parts = formatter.formatToParts(new Date(ms));
  const map = new Map(parts.map((p) => [p.type, p.value]));
  const year = map.get("year");
  const monthIdx = Number(map.get("month")) - 1;
  const day = Number(map.get("day"));

  if (!year || !Number.isInteger(monthIdx) || monthIdx < 0 || monthIdx > 11 || !Number.isFinite(day)) {
    return null;
  }

  return `${day} ${KHMER_MONTHS[monthIdx]} ${year}`;
}

function formatKhmerPhnomPenhDateRange(
  startIso: string,
  endIso: string,
  timezone?: string
): string {
  if (!startIso || !endIso) return "";
  const startLabel = formatKhmerPhnomPenhDate(startIso, timezone);
  const endLabel = formatKhmerPhnomPenhDate(endIso, timezone);
  if (!startLabel || !endLabel) {
    return formatPhnomPenhDateRange(startIso, endIso);
  }
  return `ចាប់ពីថ្ងៃទី ${startLabel} → ${endLabel}`;
}

function formatPromoBonusLines(label: string): { line1: string; line2?: string } {
  const trimmed = label.trim();
  const match = trimmed.match(/^([+]?\d+(?:\.\d+)?)\s*ពិន្ទុ\s*បន្ថែម$/);
  if (match) {
    return {
      line1: `${match[1]} ពិន្ទុ`,
      line2: "បន្ថែម",
    };
  }
  if (trimmed.includes("បន្ថែម") && trimmed.includes("ពិន្ទុ")) {
    const idx = trimmed.indexOf("បន្ថែម");
    const first = trimmed.slice(0, idx).trim();
    const second = trimmed.slice(idx).trim();
    if (first && second) {
      return { line1: first, line2: second };
    }
  }
  return { line1: trimmed };
}

function formatMemberNumber(profile: TechnicianProfile): string {
  if (profile.telegramId && profile.telegramId > 0) {
    const raw = String(profile.telegramId);
    const tail = raw.slice(-5).padStart(5, "0");
    return `LGM ${tail}`;
  }
  const digits = profile.phone.replace(/\D/g, "");
  if (digits.length >= 4) {
    return `LGM ${digits.slice(-5).padStart(5, "0")}`;
  }
  const cleanId = profile.id.replace(/[^a-zA-Z0-9]/g, "").toUpperCase();
  return `LGM ${(cleanId.slice(0, 5) || "00001").padStart(5, "0")}`;
}

export default function HomeTab({
  profile,
  rewards,
  promotions,
  racModels,
  equivalentDollarValue,
  onNavigateToScan,
  onNavigateToRewards,
  onViewAllHistory,
}: HomeTabProps) {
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

  const redeemableRewardsCount = useMemo(
    () =>
      rewards.filter((r) => r.stock > 0 && profile.points >= r.pointsCost).length,
    [rewards, profile.points]
  );

  const formattedDollarValue = formatPositiveOptionPrice(equivalentDollarValue);
  const memberNumberLabel = formatMemberNumber(profile);

  const activePromoSection = useMemo(() => {
    if (activePromotions.length === 0) return null;

    return (
      <section aria-label="Active promotions" className="space-y-2.5">
        {activePromotions.map((promo) => {
          const dateLabel = formatKhmerPhnomPenhDateRange(
            promo.startDate,
            promo.endDate,
            promo.timezone
          );
          const rawBonusLabel =
            promo.multiplierBadgeKm ||
            `+${formatPointsValue(promo.bonusPoints)} ពិន្ទុបន្ថែម`;
          const bonusLines = formatPromoBonusLines(rawBonusLabel);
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
              className="touch-manipulation w-full text-left rounded-[16px] bg-white border border-zinc-200/90 shadow-xs hover:border-[#F3C6D0] active:scale-[0.99] transition-all overflow-hidden flex items-stretch focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#A51438]"
            >
              {/* Crimson Bonus Left Badge */}
              <div className="w-[108px] shrink-0 bg-[#A51438] text-white px-2.5 py-3 flex flex-col items-center justify-center text-center">
                <span className="bayon-regular text-[21px] tracking-wide leading-[1.12] break-words">
                  {bonusLines.line1}
                </span>
                {bonusLines.line2 && (
                  <span className="bayon-regular text-[21px] tracking-wide leading-[1.12] mt-0.5">
                    {bonusLines.line2}
                  </span>
                )}
              </div>

              {/* Clean White Title & Khmer Date Range */}
              <div className="flex-1 min-w-0 px-3.5 py-3 flex flex-col justify-center">
                <p className="text-[13.5px] font-bold text-zinc-950 leading-snug truncate">
                  {promo.titleKm || promo.summaryKm || promo.badgeKm}
                </p>
                {detailLine && (
                  <p className="text-[11px] text-zinc-500 mt-1 truncate">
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
    <div className="space-y-4 pb-1">
      {/* Dark Charcoal-to-Burgundy Member Points Card */}
      <section aria-label="Member points card">
        <div className="relative overflow-hidden rounded-[20px] bg-gradient-to-br from-[#181416] via-[#2F0D18] to-[#4A0D1C] text-white p-3 shadow-lg shadow-[#4A0D1C]/20">
          <div className="relative rounded-[14px] border border-white/15 px-4 py-3.5">
            {/* Top Row: Club Title & Member Number */}
            <div className="flex items-start justify-between gap-2">
              <p className="text-[10.5px] font-medium tracking-[0.06em] text-zinc-200/90 uppercase leading-[1.35]">
                LG MASTER
                <br />
                INSTALLATION CLUB
              </p>
              <span className="text-[11.5px] font-medium tracking-wider text-zinc-200/95 tabular-nums">
                {memberNumberLabel}
              </span>
            </div>

            {/* Center Points Balance */}
            <div className="mt-4">
              <p className="text-[13px] font-medium text-zinc-200">
                ពិន្ទុរបស់អ្នក
              </p>
              <div className="mt-1 flex items-baseline justify-between gap-2">
                <div className="flex items-baseline gap-1.5 min-w-0">
                  <motion.span
                    key={profile.points}
                    initial={{ scale: 1.04 }}
                    animate={{ scale: 1 }}
                    transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
                    className="text-[44px] font-bold text-white tabular-nums tracking-tight leading-none"
                  >
                    {formatPointsValue(profile.points)}
                  </motion.span>
                  <span className="text-[15px] font-bold text-white">
                    ពិន្ទុ
                  </span>
                </div>

                {formattedDollarValue && (
                  <span className="text-sm font-medium text-zinc-200 tabular-nums shrink-0">
                    ≈ ${formattedDollarValue}
                  </span>
                )}
              </div>
            </div>

            {/* Bottom Row: Member Identity & Redeemable Rewards Pill */}
            <div className="mt-4 pt-3 border-t border-white/15 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[9.5px] font-semibold tracking-wider text-zinc-300/80 uppercase">
                  MEMBER
                </p>
                <p className="text-[12px] font-bold tracking-wide text-white truncate mt-0.5 uppercase">
                  {profile.displayName}
                </p>
              </div>

              <button
                type="button"
                onClick={onNavigateToRewards}
                onDoubleClick={() => scrollMainViewToTop()}
                className="touch-manipulation shrink-0 inline-flex items-center justify-center rounded-full bg-white/10 hover:bg-white/16 active:scale-[0.98] border border-white/15 px-3.5 py-2 min-h-[34px] text-[11px] font-medium text-zinc-100 whitespace-nowrap transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60"
              >
                រង្វាន់ {redeemableRewardsCount} អាចប្តូរបាន
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Active Time-Windowed Promotion Banner (hidden when none active/expired/ended) */}
      {activePromoSection}

      {/* 2-Column Summary Stat Cards (Above Scan CTA) */}
      <section
        aria-label="Technician summary statistics"
        className="grid grid-cols-2 gap-3"
      >
        <button
          type="button"
          onClick={onViewAllHistory}
          onDoubleClick={() => scrollMainViewToTop()}
          className="touch-manipulation text-left rounded-[16px] bg-white border border-zinc-200/80 shadow-[0_2px_10px_rgba(0,0,0,0.04)] hover:border-[#F3C6D0] active:scale-[0.98] transition-all p-4 min-h-[144px] flex flex-col justify-between focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#A51438]"
        >
          <div className="flex items-start justify-between gap-2 w-full">
            <div className="flex items-baseline gap-1 min-w-0">
              <span className="text-[42px] font-extrabold text-[#4A0518] tabular-nums leading-none tracking-tight">
                {profile.totalInstallations}
              </span>
              <span className="text-[14px] font-bold text-[#4A0518] leading-none">
                គ្រឿង
              </span>
            </div>
            <AirVent
              className="w-12 h-12 text-zinc-500 shrink-0 -mt-0.5"
              strokeWidth={1.35}
            />
          </div>

          <p className="text-[13px] font-bold text-zinc-950 leading-snug mt-4">
            ម៉ាស៊ីនបានតម្លើង
          </p>
        </button>

        <button
          type="button"
          onClick={onNavigateToRewards}
          onDoubleClick={() => scrollMainViewToTop()}
          className="touch-manipulation text-left rounded-[16px] bg-white border border-zinc-200/80 shadow-[0_2px_10px_rgba(0,0,0,0.04)] hover:border-[#F3C6D0] active:scale-[0.98] transition-all p-4 min-h-[144px] flex flex-col justify-between focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#A51438]"
        >
          <div className="flex items-start justify-between gap-2 w-full">
            <div className="flex items-baseline gap-1 min-w-0">
              <span className="text-[42px] font-extrabold text-[#4A0518] tabular-nums leading-none tracking-tight">
                {profile.totalRedeemed}
              </span>
              <span className="text-[14px] font-bold text-[#4A0518] leading-none">
                រង្វាន់
              </span>
            </div>
            <Gift
              className="w-12 h-12 text-zinc-500 shrink-0 -mt-0.5"
              strokeWidth={1.35}
            />
          </div>

          <p className="text-[13px] font-bold text-zinc-950 leading-snug mt-4">
            រង្វាន់ដែលបានប្តូរ
          </p>
        </button>
      </section>

      {/* Full-Width Primary Scan CTA Button */}
      <section aria-label="Quick barcode scan action">
        <button
          type="button"
          onClick={onNavigateToScan}
          onDoubleClick={() => scrollMainViewToTop()}
          className="touch-manipulation w-full rounded-[20px] bg-gradient-to-br from-[#A51438] via-[#9B0D31] to-[#7D0926] hover:from-[#8E0E2F] hover:to-[#6B0720] text-white px-6 py-4 min-h-[82px] shadow-md shadow-[#A51438]/20 active:scale-[0.99] transition-all flex items-center justify-between gap-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-[#A51438]"
        >
          <span className="w-10 h-10 flex items-center justify-center shrink-0">
            <ScanBarcode className="w-9 h-9 text-white" strokeWidth={1.85} />
          </span>

          <span className="text-[26px] font-extrabold tracking-tight leading-none text-white">
            ស្កេន
          </span>

          <span className="w-9 h-9 rounded-full border border-white/45 flex items-center justify-center shrink-0">
            <ArrowUpRight
              className="w-4 h-4 text-white/90"
              strokeWidth={2}
            />
          </span>
        </button>
      </section>
    </div>
  );
}