"use client";

import { useState } from "react";
import {
  AirVent,
  Calendar,
  Check,
  CheckCircle2,
  ChevronRight,
  Clock,
  Copy,
  Gift,
  Hash,
  Layers,
  QrCode,
  Sparkles,
  Wrench,
  X,
  XCircle,
} from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { formatPointsValue } from "@/lib/pointsUtils";
import { scrollMainViewToTop } from "@/lib/scrollUtils";
import type {
  InstallationRecord,
  PromoBannerConfig,
  TechnicianProfile,
} from "@/types/club";

interface HomeTabProps {
  profile: TechnicianProfile;
  promoBanner: PromoBannerConfig;
  installations: InstallationRecord[];
  onNavigateToScan: () => void;
  onNavigateToRewards: () => void;
}

export default function HomeTab({
  profile,
  promoBanner,
  installations,
  onNavigateToScan,
  onNavigateToRewards,
}: HomeTabProps) {
  const [selectedInstallation, setSelectedInstallation] =
    useState<InstallationRecord | null>(null);
  const [copiedSerial, setCopiedSerial] = useState(false);

  const handleCopySerial = async (serialNumber: string) => {
    try {
      await navigator.clipboard.writeText(serialNumber);
      setCopiedSerial(true);
      window.setTimeout(() => setCopiedSerial(false), 2000);
    } catch {
      // Fallback ignored if clipboard blocked
    }
  };

  const hasPromoContent = Boolean(
    promoBanner.titleKm.trim() ||
      promoBanner.subtitleKm.trim() ||
      promoBanner.badgeKm.trim()
  );

  return (
    <div className="space-y-5">
      {/* Dynamic Admin-Managed Double Points Promo Banner (hidden when empty) */}
      {hasPromoContent && (
        <section
          aria-label="Double Points Promotion"
          className="relative overflow-hidden rounded-2xl bg-white border border-zinc-200 p-4 shadow-sm"
        >
          <div className="relative space-y-2.5">
            {(promoBanner.badgeKm.trim() ||
              promoBanner.multiplierBadgeKm.trim()) && (
              <div className="flex items-center justify-between gap-2">
                {promoBanner.badgeKm.trim() ? (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md bg-[#9E0B32] text-[11px] font-semibold text-white tracking-wide shadow-xs">
                    <Sparkles className="w-3 h-3 text-white shrink-0" />
                    <span>{promoBanner.badgeKm}</span>
                  </span>
                ) : (
                  <span />
                )}
                {promoBanner.multiplierBadgeKm.trim() && (
                  <span className="px-2 py-0.5 rounded-md bg-[#FDF2F4] border border-[#F3C6D0] text-[11px] font-bold text-[#9E0B32] font-mono tabular-nums whitespace-nowrap shadow-2xs">
                    {promoBanner.multiplierBadgeKm}
                  </span>
                )}
              </div>
            )}

            <div>
              {promoBanner.titleKm.trim() && (
                <h2 className="text-lg font-bold text-zinc-900 leading-snug text-balance">
                  {promoBanner.titleKm}
                </h2>
              )}
              {promoBanner.subtitleKm.trim() && (
                <p className="mt-1 text-[13px] text-zinc-700 leading-relaxed">
                  {promoBanner.subtitleKm}
                </p>
              )}
            </div>

            <div className="pt-2 border-t border-zinc-200 flex items-center justify-between gap-2 text-[11.5px] text-zinc-700">
              <span className="inline-flex items-center gap-1.5 font-medium">
                <Calendar className="w-3.5 h-3.5 text-[#9E0B32] shrink-0" />
                <span>{promoBanner.dateRangeKm}</span>
              </span>
              <button
                type="button"
                onClick={onNavigateToScan}
                onDoubleClick={() => scrollMainViewToTop()}
                className="touch-manipulation inline-flex items-center gap-0.5 text-[11.5px] font-bold text-[#9E0B32] hover:text-[#7F0827] transition-colors whitespace-nowrap"
              >
                <span>ស្កេនឥឡូវនេះ</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </section>
      )}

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
        <div className="flex items-center justify-between">
          <h3 className="text-[15px] font-bold text-zinc-900">
            ប្រវត្តិដំឡើងចុងក្រោយ
          </h3>
          <span className="text-xs text-zinc-500 tabular-nums">
            {installations.length} កំណត់ត្រា
          </span>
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
            {installations.map((item) => {
              const rawStatus = String(item.status ?? '')
                .toLowerCase()
                .trim();

              const isApproved =
                rawStatus === 'successed' ||
                rawStatus === 'succeeded' ||
                rawStatus === 'verified' ||
                rawStatus === 'approved' ||
                rawStatus === 'accepted';

              const isPending = rawStatus === 'pending' || rawStatus === '';

              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setCopiedSerial(false);
                    setSelectedInstallation(item);
                  }}
                  onDoubleClick={() => scrollMainViewToTop()}
                  className="touch-manipulation w-full text-left rounded-2xl bg-white border border-zinc-200 hover:border-[#9E0B32]/45 active:scale-[0.99] transition-all shadow-sm px-3.5 py-3.5 flex items-center justify-between gap-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#9E0B32]"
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
                    {isApproved ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 border border-emerald-200 text-[10.5px] font-semibold text-emerald-700 mt-1 whitespace-nowrap">
                        <CheckCircle2 className="w-3 h-3 shrink-0 text-emerald-600" />
                        <span>ត្រូវបានអនុម័ត</span>
                      </span>
                    ) : isPending ? (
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

      {/* Full Installation Details Pop-Up Modal */}
      <AnimatePresence>
        {selectedInstallation && (
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="installation-detail-title"
            className="fixed inset-0 z-50 flex items-center justify-center p-4"
          >
            {/* Backdrop */}
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setSelectedInstallation(null)}
              className="fixed inset-0 bg-zinc-950/55 backdrop-blur-xs"
            />

            {/* Modal Card */}
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 8 }}
              transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
              className="relative z-10 w-full max-w-sm rounded-2xl bg-white border border-zinc-200 shadow-2xl overflow-hidden"
            >
              {/* Modal Header */}
              <div className="px-4 py-3.5 border-b border-zinc-200 flex items-center justify-between gap-3 bg-white">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-9 h-9 rounded-xl bg-[#FDF2F4] border border-[#F3C6D0] flex items-center justify-center shrink-0">
                    <AirVent className="w-4.5 h-4.5 text-[#9E0B32]" />
                  </div>
                  <div className="min-w-0">
                    <h4
                      id="installation-detail-title"
                      className="text-sm font-bold text-zinc-900 truncate"
                    >
                      ព័ត៌មានលម្អិតនៃការដំឡើង
                    </h4>
                    <p className="text-[11px] text-zinc-500">
                      Installation Record Details
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setSelectedInstallation(null)}
                  onDoubleClick={() => scrollMainViewToTop()}
                  aria-label="Close modal"
                  className="touch-manipulation w-8 h-8 rounded-lg bg-white border border-zinc-200 hover:bg-zinc-50 text-zinc-500 hover:text-zinc-900 flex items-center justify-center transition-colors shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Modal Body */}
              <div className="p-4 space-y-3.5 bg-white">
                {/* Points & Status Highlight Box */}
                <div className="rounded-xl bg-zinc-50 border border-zinc-200 p-3.5 flex items-center justify-between gap-2">
                  <div>
                    <p className="text-[11px] font-medium text-zinc-500">
                      ពិន្ទុទទួលបានសរុប
                    </p>
                    <p className="text-xl font-bold text-[#9E0B32] font-mono tabular-nums mt-0.5">
                      +{formatPointsValue(selectedInstallation.totalPoints)} Pts
                    </p>
                    {selectedInstallation.bonusPoints > 0 && (
                      <p className="text-[11px] text-zinc-500 font-mono mt-0.5">
                        ({formatPointsValue(selectedInstallation.basePoints)} Base +{" "}
                        {formatPointsValue(selectedInstallation.bonusPoints)} Bonus)
                      </p>
                    )}
                  </div>

                  <div>
                    {selectedInstallation.status === "verified" ? (
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-700">
                        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                        <span>ផ្ទៀងផ្ទាត់រួច</span>
                      </span>
                    ) : selectedInstallation.status === "pending" ? (
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-50 border border-amber-200 text-xs font-semibold text-amber-800">
                        <Clock className="w-3.5 h-3.5 shrink-0" />
                        <span>កំពុងពិនិត្យ</span>
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-700">
                        <XCircle className="w-3.5 h-3.5 shrink-0" />
                        <span>បដិសេធ</span>
                      </span>
                    )}
                  </div>
                </div>

                {/* Detailed Info Rows */}
                <div className="rounded-xl bg-white border border-zinc-200 divide-y divide-zinc-200">
                  {/* Model Code */}
                  <div className="p-3 space-y-1">
                    <div className="flex items-center gap-1.5 text-[11px] font-medium text-zinc-500">
                      <Layers className="w-3.5 h-3.5 text-[#9E0B32]" />
                      <span>លេខកូដម៉ូដែល (Model Code)</span>
                    </div>
                    <p className="text-sm font-bold text-zinc-900 font-mono break-all">
                      {selectedInstallation.modelCode}
                    </p>
                    {selectedInstallation.modelName && (
                      <p className="text-xs text-zinc-600">
                        {selectedInstallation.modelName}
                      </p>
                    )}
                  </div>

                  {/* Serial Number + Copy Button */}
                  <div className="p-3 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 text-[11px] font-medium text-zinc-500">
                        <Hash className="w-3.5 h-3.5 text-[#9E0B32]" />
                        <span>លេខស៊េរីម៉ាស៊ីន (Serial Number)</span>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          void handleCopySerial(
                            selectedInstallation.serialNumber
                          )
                        }
                        onDoubleClick={() => scrollMainViewToTop()}
                        className="touch-manipulation inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white border border-zinc-300 hover:border-[#9E0B32] text-[10.5px] font-semibold text-[#9E0B32] transition-colors"
                      >
                        {copiedSerial ? (
                          <>
                            <Check className="w-3 h-3 text-emerald-600" />
                            <span className="text-emerald-700">បានចម្លង</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3 h-3" />
                            <span>Copy</span>
                          </>
                        )}
                      </button>
                    </div>
                    <p className="text-sm font-bold text-zinc-900 font-mono break-all select-all">
                      {selectedInstallation.serialNumber}
                    </p>
                  </div>

                  {/* Installed Date */}
                  <div className="p-3 space-y-1">
                    <div className="flex items-center gap-1.5 text-[11px] font-medium text-zinc-500">
                      <Calendar className="w-3.5 h-3.5 text-[#9E0B32]" />
                      <span>ថ្ងៃខែឆ្នាំដែលបានដំឡើង (Installed Date)</span>
                    </div>
                    <p className="text-sm font-bold text-zinc-900 font-mono">
                      {selectedInstallation.installedAt}
                    </p>
                  </div>
                </div>
              </div>

              {/* Modal Footer */}
              <div className="px-4 py-3 border-t border-zinc-200 bg-white">
                <button
                  type="button"
                  onClick={() => setSelectedInstallation(null)}
                  onDoubleClick={() => scrollMainViewToTop()}
                  className="touch-manipulation w-full min-h-[42px] px-4 py-2 rounded-xl bg-[#9E0B32] hover:bg-[#7F0827] text-white text-xs font-bold transition-colors"
                >
                  បិទ (Close)
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}