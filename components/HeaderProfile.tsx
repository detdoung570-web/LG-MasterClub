'use client';

import { Award, LogOut, RefreshCw, Send, ShieldCheck, Star, Wrench } from 'lucide-react';
import { motion } from 'motion/react';
import type { TechnicianProfile } from '@/types/club';

interface HeaderProfileProps {
  profile: TechnicianProfile;
  isSyncing?: boolean;
  onRefresh?: () => void;
  onLogout: () => void;
}

export default function HeaderProfile({
  profile,
  isSyncing = false,
  onRefresh,
  onLogout,
}: HeaderProfileProps) {
  return (
    <header className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-slate-200">
      {/* Top Bar Branding Row */}
      <div className="flex items-center justify-between px-4 py-2 border-b border-slate-100">
        <div className="flex items-center gap-1.5 text-[11px] font-medium text-slate-500 whitespace-nowrap shrink-0">
          <Send className="w-3.5 h-3.5 text-sky-600" strokeWidth={2} />
          <span>Telegram Mini App</span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md bg-rose-50 border border-rose-200 text-[11px] font-semibold text-[#A50034] whitespace-nowrap">
            <ShieldCheck className="w-3.5 h-3.5 text-[#E11D48]" strokeWidth={2} />
            <span>GGear Partner</span>
          </div>

          {onRefresh && (
            <button
              type="button"
              onClick={onRefresh}
              disabled={isSyncing}
              aria-label="Refresh live data"
              title="ធ្វើបច្ចុប្បន្នភាពទិន្នន័យ (Refresh)"
              className="min-w-[32px] min-h-[32px] rounded-lg bg-slate-50 border border-slate-200 hover:border-emerald-300 hover:bg-emerald-50 text-emerald-700 flex items-center justify-center transition-colors disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E11D48]"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`}
                strokeWidth={2}
              />
            </button>
          )}

          <button
            type="button"
            onClick={onLogout}
            aria-label="Log out or switch account"
            title="ចាកចេញ (Logout)"
            className="min-w-[32px] min-h-[32px] rounded-lg bg-slate-50 border border-slate-200 hover:border-slate-300 hover:bg-slate-100 text-slate-600 hover:text-slate-900 flex items-center justify-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E11D48]"
          >
            <LogOut className="w-3.5 h-3.5" strokeWidth={2} />
          </button>
        </div>
      </div>

      {/* Technician Identity & Points Balance Row */}
      <div className="flex items-center justify-between gap-3 px-4 py-3 bg-white">
        {/* Left: Avatar + Name + Role Badge + Tier Subtitle */}
        <div className="flex items-center gap-3 min-w-0">
          <div className="relative shrink-0">
            <div className="w-11 h-11 rounded-full bg-gradient-to-br from-[#A50034] to-[#E11D48] p-[2px]">
              <div className="w-full h-full rounded-full bg-rose-50 flex items-center justify-center text-[#A50034]">
                <Wrench className="w-5 h-5 text-[#A50034]" strokeWidth={2} />
              </div>
            </div>
          </div>

          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h1 className="text-[15px] font-bold text-slate-900 tracking-tight truncate">
                {profile.displayName}
              </h1>
              <span className="px-1.5 py-0.5 text-[10px] font-semibold rounded bg-rose-50 text-[#A50034] border border-rose-200 whitespace-nowrap shrink-0">
                {profile.roleBadgeKm}
              </span>
            </div>
            <div className="inline-flex items-center gap-1 mt-1 px-2 py-0.5 rounded-md bg-amber-50 border border-amber-200 text-[11px] text-amber-700 font-semibold max-w-full">
              <Award
                className="w-3.5 h-3.5 text-amber-600 shrink-0"
                strokeWidth={2.2}
              />
              <span className="truncate">{profile.tierLabelKm}</span>
            </div>
          </div>
        </div>

        {/* Right: Points Counter Pill */}
        <div className="text-right shrink-0">
          <div className="inline-flex flex-col items-end px-2.5 py-1.5 rounded-xl bg-amber-50 border border-amber-200">
            <p className="text-[9.5px] font-semibold text-amber-700/80 tracking-wide whitespace-nowrap leading-none">
              ពិន្ទុរបស់អ្នក (POINTS)
            </p>
            <motion.div
              key={profile.points}
              initial={{ scale: 1.08 }}
              animate={{ scale: 1 }}
              transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
              className="flex items-center justify-end gap-1 mt-1"
            >
              <Star
                className="w-4 h-4 text-amber-500 fill-amber-500 shrink-0"
                strokeWidth={1.8}
              />
              <span className="text-lg font-bold text-amber-700 font-mono tabular-nums tracking-tight leading-none">
                {profile.points.toLocaleString('en-US')}
              </span>
            </motion.div>
          </div>
        </div>
      </div>
    </header>
  );
}
