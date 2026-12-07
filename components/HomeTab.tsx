'use client';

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
} from 'lucide-react';
import type {
  InstallationRecord,
  PromoBannerConfig,
  TechnicianProfile,
} from '@/types/club';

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
  return (
    <div className="space-y-5">
      {/* Dynamic Admin-Managed Double Points Promo Banner */}
      <section
        aria-label="Double Points Promotion"
        className="relative overflow-hidden rounded-2xl border border-[#F59E0B]/45 bg-gradient-to-br from-[#1C253D] via-[#151E32] to-[#261B12] p-4 shadow-lg shadow-black/25"
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-12 -right-12 w-36 h-36 rounded-full bg-[#F59E0B]/15 blur-2xl"
        />

        <div className="relative space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#FBBF24] tracking-wide">
              <Sparkles className="w-3.5 h-3.5 text-[#FBBF24] shrink-0" />
              <span>{promoBanner.badgeKm}</span>
            </span>
            <span className="text-[11.5px] font-bold text-[#FBBF24] font-mono tabular-nums whitespace-nowrap">
              {promoBanner.multiplierBadgeKm}
            </span>
          </div>

          <div>
            <h2 className="text-lg font-bold text-white leading-snug text-balance">
              {promoBanner.titleKm}
            </h2>
            <p className="mt-1 text-[13px] text-slate-300 leading-relaxed">
              {promoBanner.subtitleKm}
            </p>
          </div>

          <div className="pt-2 border-t border-amber-500/20 flex items-center justify-between gap-2 text-[11.5px] text-slate-300">
            <span className="inline-flex items-center gap-1.5">
              <Calendar className="w-3.5 h-3.5 text-amber-400 shrink-0" />
              <span>{promoBanner.dateRangeKm}</span>
            </span>
            <button
              type="button"
              onClick={onNavigateToScan}
              className="inline-flex items-center gap-0.5 text-[11.5px] font-semibold text-[#FBBF24] hover:text-amber-200 transition-colors whitespace-nowrap"
            >
              <span>ស្កេនឥឡូវនេះ</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </section>

      {/* Primary Action CTA Button */}
      <button
        type="button"
        onClick={onNavigateToScan}
        className="w-full min-h-[54px] px-4 py-3.5 rounded-xl bg-gradient-to-r from-[#A50034] via-[#C80F3E] to-[#E11D48] hover:brightness-110 active:scale-[0.98] transition-all duration-150 shadow-lg shadow-[#A50034]/30 flex items-center justify-center gap-2.5 text-white font-bold text-[13.5px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-offset-[#0B1120] focus-visible:ring-[#E11D48]"
      >
        <QrCode className="w-5 h-5 shrink-0" strokeWidth={2.2} />
        <span className="leading-snug text-center">
          ស្កេនបាកូដ និង យកពិន្ទុ (Scan Serial &amp; Claim Points)
        </span>
      </button>

      {/* 2-Column Stats Grid */}
      <section aria-label="Technician summary statistics" className="grid grid-cols-2 gap-3">
        <div className="rounded-2xl bg-[#151E32] border border-[#1E293B] p-4 flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-400">ដំឡើងសរុប</span>
            <div className="w-8 h-8 rounded-lg bg-[#A50034]/15 border border-[#A50034]/30 flex items-center justify-center">
              <Wrench className="w-4 h-4 text-[#E11D48]" strokeWidth={2} />
            </div>
          </div>
          <div className="mt-3">
            <p className="text-2xl font-bold text-white font-mono tabular-nums leading-none">
              {profile.totalInstallations}{' '}
              <span className="text-sm font-sans font-semibold text-slate-300">
                គ្រឿង
              </span>
            </p>
            <p className="mt-1.5 text-[11px] text-slate-400">
              Verified LG RAC Units
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onNavigateToRewards}
          className="text-left rounded-2xl bg-[#151E32] border border-[#1E293B] hover:border-amber-500/40 active:scale-[0.99] transition-all p-4 flex flex-col justify-between focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F59E0B]"
        >
          <div className="flex items-center justify-between w-full">
            <span className="text-xs font-medium text-slate-400">ដោះដូររង្វាន់</span>
            <div className="w-8 h-8 rounded-lg bg-[#F59E0B]/15 border border-[#F59E0B]/30 flex items-center justify-center">
              <Gift className="w-4 h-4 text-[#FBBF24]" strokeWidth={2} />
            </div>
          </div>
          <div className="mt-3">
            <p className="text-2xl font-bold text-white font-mono tabular-nums leading-none">
              {profile.totalRedeemed}{' '}
              <span className="text-sm font-sans font-semibold text-slate-300">
                លើក
              </span>
            </p>
            <p className="mt-1.5 text-[11px] text-amber-300/90 font-medium">
              (Redeemed)
            </p>
          </div>
        </button>
      </section>

      {/* Recent Activity List */}
      <section aria-label="Recent installation activity" className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-[15px] font-bold text-white">
            ប្រវត្តិដំឡើងចុងក្រោយ
          </h3>
          <span className="text-xs text-slate-400 tabular-nums">
            {installations.length} កំណត់ត្រា
          </span>
        </div>

        {installations.length === 0 ? (
          <div className="rounded-2xl bg-[#151E32] border border-[#1E293B] p-6 text-center">
            <p className="text-sm font-medium text-slate-300">
              មិនទាន់មានប្រវត្តិដំឡើងនៅឡើយទេ
            </p>
            <p className="text-xs text-slate-400 mt-1">
              ចុចប៊ូតុងស្កេនខាងលើដើម្បីទទួលពិន្ទុដំបូងរបស់អ្នក
            </p>
          </div>
        ) : (
          <div className="space-y-2.5">
            {installations.map((item) => (
              <article
                key={item.id}
                className="rounded-2xl bg-[#151E32] border border-[#1E293B] px-3.5 py-3.5 flex items-center justify-between gap-3"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-xl bg-[#0B1120] border border-[#1E293B] flex items-center justify-center shrink-0">
                    <AirVent className="w-5 h-5 text-slate-300" strokeWidth={1.8} />
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-white font-mono tracking-tight truncate">
                      {item.modelCode}
                    </p>
                    <p className="text-[11.5px] text-slate-400 font-mono truncate mt-0.5">
                      {item.serialNumber} • {item.installedAt}
                    </p>
                  </div>
                </div>

                <div className="text-right shrink-0">
                  <p className="text-sm font-bold text-[#FBBF24] font-mono tabular-nums">
                    +{item.totalPoints} Pts
                  </p>
                  {item.status === 'verified' ? (
                    <p className="inline-flex items-center justify-end gap-1 text-[11px] font-medium text-[#10B981] mt-0.5 whitespace-nowrap">
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                      <span>ផ្ទៀងផ្ទាត់រួច</span>
                    </p>
                  ) : item.status === 'pending' ? (
                    <p className="inline-flex items-center justify-end gap-1 text-[11px] font-medium text-amber-400 mt-0.5 whitespace-nowrap">
                      <Clock className="w-3.5 h-3.5 shrink-0" />
                      <span>កំពុងពិនិត្យ</span>
                    </p>
                  ) : (
                    <p className="inline-flex items-center justify-end gap-1 text-[11px] font-medium text-rose-400 mt-0.5 whitespace-nowrap">
                      <XCircle className="w-3.5 h-3.5 shrink-0" />
                      <span>បដិសេធ</span>
                    </p>
                  )}
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
