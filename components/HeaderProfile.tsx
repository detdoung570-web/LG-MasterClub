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
    <header className="bg-[#0B1120] border-b border-[#1E293B]">
      {/* Top Bar Branding Row */}
      <div className="flex items-center justify-between px-4 py-2.5 border-b border-[#1E293B]/80">
        <div className="flex items-center gap-1.5 text-[11px] font-medium text-slate-400 whitespace-nowrap shrink-0">
          <Send className="w-3.5 h-3.5 text-sky-400" strokeWidth={2} />
          <span>Telegram Mini App</span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md bg-[#A50034]/20 border border-[#A50034]/45 text-[11px] font-semibold text-rose-200 whitespace-nowrap">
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
              className="min-w-[32px] min-h-[32px] rounded-lg bg-[#151E32] border border-[#1E293B] hover:border-slate-600 text-emerald-400 hover:text-emerald-300 flex items-center justify-center transition-colors disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E11D48]"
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
            className="min-w-[32px] min-h-[32px] rounded-lg bg-[#151E32] border border-[#1E293B] hover:border-slate-600 text-slate-300 hover:text-white flex items-center justify-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E11D48]"
          >
            <LogOut className="w-3.5 h-3.5" strokeWidth={2} />
          </button>
        </div>
      </div>

      {/* Technician Identity & Points Balance Row */}
      <div className="flex items-center justify-between gap-3 px-4 py-3.5 bg-[#0F172A]/60">
        {/* Left: Avatar + Name + Role Badge + Tier Subtitle */}
        <div className="flex items-center gap-3 min-w-0">
          <div className="relative shrink-0">
            <div className="w-11 h-11 rounded-full bg-gradient-to-br from-[#A50034] to-[#E11D48] p-[2px]">
              <div className="w-full h-full rounded-full bg-[#151E32] flex items-center justify-center text-slate-100">
                <Wrench className="w-5 h-5 text-rose-300" strokeWidth={2} />
              </div>
            </div>
          </div>

          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h1 className="text-[15px] font-bold text-white tracking-tight truncate">
                {profile.displayName}
              </h1>
              <span className="px-1.5 py-0.5 text-[10px] font-semibold rounded bg-[#A50034]/30 text-rose-200 border border-[#E11D48]/35 whitespace-nowrap shrink-0">
                {profile.roleBadgeKm}
              </span>
            </div>
            <div className="flex items-center gap-1.5 mt-0.5 text-[11.5px] text-amber-300/95 font-medium truncate">
              <Award
                className="w-3.5 h-3.5 text-[#FBBF24] shrink-0"
                strokeWidth={2.2}
              />
              <span className="truncate">{profile.tierLabelKm}</span>
            </div>
          </div>
        </div>

        {/* Right: Points Counter */}
        <div className="text-right shrink-0 pl-2">
          <p className="text-[10px] font-medium text-slate-400 tracking-wide whitespace-nowrap">
            ពិន្ទុរបស់អ្នក (POINTS)
          </p>
          <motion.div
            key={profile.points}
            initial={{ scale: 1.08 }}
            animate={{ scale: 1 }}
            transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
            className="flex items-center justify-end gap-1.5 mt-0.5"
          >
            <Star
              className="w-4 h-4 text-[#FBBF24] fill-[#FBBF24] shrink-0"
              strokeWidth={1.8}
            />
            <span className="text-xl font-bold text-[#FBBF24] font-mono tabular-nums tracking-tight leading-none">
              {profile.points.toLocaleString('en-US')}
            </span>
          </motion.div>
        </div>
      </div>
    </header>
  );
}
