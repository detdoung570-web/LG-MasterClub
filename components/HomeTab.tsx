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
        className="relative overflow-hidden rounded-2xl border border-amber-300 bg-gradient-to-r from-amber-50 via-orange-50 to-rose-50 p-4 shadow-sm"
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-12 -right-12 w-36 h-36 rounded-full bg-amber-300/25 blur-2xl"
        />

        <div className="relative space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md bg-[#A50034] text-[11px] font-semibold text-white tracking-wide shadow-xs">
              <Sparkles className="w-3 h-3 text-amber-200 shrink-0" />
              <span>{promoBanner.badgeKm}</span>
            </span>
            <span className="px-2 py-0.5 rounded-md bg-amber-100 border border-amber-300 text-[11px] font-bold text-amber-800 font-mono tabular-nums whitespace-nowrap">
              {promoBanner.multiplierBadgeKm}
            </span>
          </div>

          <div>
            <h2 className="text-lg font-bold text-slate-900 leading-snug text-balance">
              {promoBanner.titleKm}
            </h2>
            <p className="mt-1 text-[13px] text-slate-700 leading-relaxed">
              {promoBanner.subtitleKm}
            </p>
          </div>

          <div className="pt-2 border-t border-amber-200/80 flex items-center justify-between gap-2 text-[11.5px] text-slate-600">
            <span className="inline-flex items-center gap-1.5 font-medium">
              <Calendar className="w-3.5 h-3.5 text-amber-600 shrink-0" />
              <span>{promoBanner.dateRangeKm}</span>
            </span>
            <button
              type="button"
              onClick={onNavigateToScan}
              className="inline-flex items-center gap-0.5 text-[11.5px] font-bold text-[#A50034] hover:text-[#E11D48] transition-colors whitespace-nowrap"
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
        className="w-full min-h-[54px] px-4 py-3.5 rounded-xl bg-gradient-to-r from-[#A50034] via-[#C80F3E] to-[#E11D48] hover:brightness-105 active:scale-[0.98] transition-all duration-150 shadow-md shadow-[#A50034]/20 flex items-center justify-center gap-2.5 text-white font-bold text-[13.5px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-offset-white focus-visible:ring-[#E11D48]"
      >
        <QrCode className="w-5 h-5 shrink-0" strokeWidth={2.2} />
        <span className="leading-snug text-center">
          ស្កេនបាកូដ និង យកពិន្ទុ (Scan Serial &amp; Claim Points)
        </span>
      </button>

      {/* 2-Column Stats Grid */}
      <section aria-label="Technician summary statistics" className="grid grid-cols-2 gap-3">
        <div className="rounded-2xl bg-white border border-slate-200 shadow-sm p-4 flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">ដំឡើងសរុប</span>
            <div className="w-8 h-8 rounded-lg bg-rose-50 border border-rose-200 flex items-center justify-center">
              <Wrench className="w-4 h-4 text-[#A50034]" strokeWidth={2} />
            </div>
          </div>
          <div className="mt-3">
            <p className="text-2xl font-bold text-slate-900 font-mono tabular-nums leading-none">
              {profile.totalInstallations}{' '}
              <span className="text-sm font-sans font-semibold text-slate-600">
                គ្រឿង
              </span>
            </p>
            <p className="mt-1.5 text-[11px] text-slate-500">
              Verified LG RAC Units
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onNavigateToRewards}
          className="text-left rounded-2xl bg-white border border-slate-200 shadow-sm hover:border-amber-300 active:scale-[0.99] transition-all p-4 flex flex-col justify-between focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500"
        >
          <div className="flex items-center justify-between w-full">
            <span className="text-xs font-medium text-slate-500">ដោះដូររង្វាន់</span>
            <div className="w-8 h-8 rounded-lg bg-amber-50 border border-amber-200 flex items-center justify-center">
              <Gift className="w-4 h-4 text-amber-600" strokeWidth={2} />
            </div>
          </div>
          <div className="mt-3">
            <p className="text-2xl font-bold text-slate-900 font-mono tabular-nums leading-none">
              {profile.totalRedeemed}{' '}
              <span className="text-sm font-sans font-semibold text-slate-600">
                លើក
              </span>
            </p>
            <p className="mt-1.5 text-[11px] text-amber-700 font-medium">
              (Redeemed)
            </p>
          </div>
        </button>
      </section>

      {/* Recent Activity List */}
      <section aria-label="Recent installation activity" className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-[15px] font-bold text-slate-900">
            ប្រវត្តិដំឡើងចុងក្រោយ
          </h3>
          <span className="text-xs text-slate-500 tabular-nums">
            {installations.length} កំណត់ត្រា
          </span>
        </div>

        {installations.length === 0 ? (
          <div className="rounded-2xl bg-white border border-slate-200 shadow-sm p-6 text-center">
            <p className="text-sm font-medium text-slate-700">
              មិនទាន់មានប្រវត្តិដំឡើងនៅឡើយទេ
            </p>
            <p className="text-xs text-slate-500 mt-1">
              ចុចប៊ូតុងស្កេនខាងលើដើម្បីទទួលពិន្ទុដំបូងរបស់អ្នក
            </p>
          </div>
        ) : (
          <div className="space-y-2.5">
            {installations.map((item) => (
              <article
                key={item.id}
                className="rounded-2xl bg-white border border-slate-200 shadow-sm px-3.5 py-3.5 flex items-center justify-between gap-3"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-center shrink-0">
                    <AirVent className="w-5 h-5 text-slate-600" strokeWidth={1.8} />
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-slate-900 font-mono tracking-tight truncate">
                      {item.modelCode}
                    </p>
                    <p className="text-[11.5px] text-slate-500 font-mono truncate mt-0.5">
                      {item.serialNumber} • {item.installedAt}
                    </p>
                  </div>
                </div>

                <div className="text-right shrink-0 flex flex-col items-end">
                  <p className="text-sm font-bold text-amber-700 font-mono tabular-nums">
                    +{item.totalPoints} Pts
                  </p>
                  {item.status === 'verified' ? (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 border border-emerald-200 text-[10.5px] font-semibold text-emerald-700 mt-1 whitespace-nowrap">
                      <CheckCircle2 className="w-3 h-3 shrink-0" />
                      <span>ផ្ទៀងផ្ទាត់រួច</span>
                    </span>
                  ) : item.status === 'pending' ? (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-50 border border-amber-200 text-[10.5px] font-semibold text-amber-700 mt-1 whitespace-nowrap">
                      <Clock className="w-3 h-3 shrink-0" />
                      <span>កំពុងពិនិត្យ</span>
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-rose-50 border border-rose-200 text-[10.5px] font-semibold text-rose-700 mt-1 whitespace-nowrap">
                      <XCircle className="w-3 h-3 shrink-0" />
                      <span>បដិសេធ</span>
                    </span>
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
