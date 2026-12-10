'use client';

import { Award, LogOut, RefreshCw, Send, ShieldCheck, Star, User } from 'lucide-react';
import { motion } from 'motion/react';
import { formatPointsValue } from '@/lib/pointsUtils';
import { scrollMainViewToTop } from '@/lib/scrollUtils';
import type { TechnicianProfile } from '@/types/club';

interface HeaderProfileProps {
  profile: TechnicianProfile;
  isSyncing?: boolean;
  isProfileLoading?: boolean;
  onRefresh?: () => void;
  onLogout: () => void;
}

export default function HeaderProfile({
  profile,
  isSyncing = false,
  isProfileLoading = false,
  onRefresh,
  onLogout,
}: HeaderProfileProps) {
  return (
    <header className="sticky top-0 z-30 bg-white">
      {/* Top Bar Branding Row */}
      <div className="flex items-center justify-between px-4 py-2">
        <div className="flex items-center gap-1.5 text-[11px] font-medium text-slate-600 whitespace-nowrap shrink-0">
          <Send className="w-3.5 h-3.5 text-[#2b5278]" strokeWidth={2} />
          <span>Telegram Mini App</span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md bg-white border border-[#8da4bc] text-[11px] font-semibold text-[#395177] whitespace-nowrap shadow-2xs">
            <ShieldCheck className="w-3.5 h-3.5 text-[#2b5278]" strokeWidth={2} />
            <span>GGEAR Partner</span>
          </div>

          {onRefresh && (
            <button
              type="button"
              onClick={onRefresh}
              onDoubleClick={() => scrollMainViewToTop()}
              disabled={isSyncing}
              aria-label="Refresh live data"
              title="ធ្វើបច្ចុប្បន្នភាពទិន្នន័យ (Refresh)"
              className="touch-manipulation min-w-[32px] min-h-[32px] rounded-lg bg-white border border-[#8da4bc]/60 hover:border-[#2b5278] hover:bg-slate-50 text-[#2b5278] flex items-center justify-center transition-colors disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2b5278]"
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
            onDoubleClick={() => scrollMainViewToTop()}
            aria-label="Log out or switch account"
            title="ចាកចេញ (Logout)"
            className="touch-manipulation min-w-[32px] min-h-[32px] rounded-lg bg-white border border-[#8da4bc]/60 hover:border-slate-400 hover:bg-slate-50 text-slate-600 hover:text-slate-900 flex items-center justify-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2b5278]"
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
            <div className="w-11 h-11 rounded-full bg-[#ebf0f4] border border-[#8da4bc] flex items-center justify-center text-slate-900 shadow-2xs">
              <User className="w-5 h-5 text-slate-900" strokeWidth={1.8} />
            </div>
          </div>

          {isProfileLoading ? (
            <div className="min-w-0 space-y-1.5" aria-label="Loading profile">
              <div className="h-4 w-32 rounded bg-slate-200 animate-pulse" />
              <div className="h-3.5 w-24 rounded bg-slate-100 animate-pulse" />
            </div>
          ) : (
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h1 className="text-[15px] font-bold text-slate-900 tracking-tight truncate">
                  {profile.displayName}
                </h1>
                <span className="px-1.5 py-0.5 text-[10px] font-semibold rounded bg-white text-[#2b5278] border border-[#8da4bc] whitespace-nowrap shrink-0">
                  {profile.roleBadgeKm}
                </span>
              </div>
              <div className="inline-flex items-center gap-1 mt-1 px-2 py-0.5 rounded-md bg-white border border-[#8da4bc] text-[11px] text-[#1e293b] font-semibold max-w-full">
                <Award
                  className="w-3.5 h-3.5 text-[#2b5278] shrink-0"
                  strokeWidth={2.2}
                />
                <span className="truncate">
                  {profile.email && profile.roleBadgeKm === 'Admin'
                    ? profile.email
                    : profile.tierLabelKm}
                </span>
              </div>
            </div>
          )}
        </div>

        {/* Right: Points Counter Pill */}
        <div className="text-right shrink-0">
          <div className="inline-flex flex-col items-end px-2.5 py-1.5 rounded-xl bg-[#ebf0f4] border-[#8da4bc] shadow-2xs">
            <p className="text-[9.5px] font-bold text-[#2b5278] tracking-wide whitespace-nowrap leading-none">
              ពិន្ទុរបស់អ្នក (POINTS)
            </p>
            {isProfileLoading ? (
              <div className="h-5 w-14 rounded bg-slate-200 animate-pulse mt-1" />
            ) : (
              <motion.div
                key={profile.points}
                initial={{ scale: 1.08 }}
                animate={{ scale: 1 }}
                transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
                className="flex items-center justify-end gap-1 mt-1"
              >
                <Star
                  className="w-4 h-4 text-[#2b5278] fill-[#2b5278] shrink-0"
                  strokeWidth={1.8}
                />
                <span className="text-lg font-bold text-slate-900 font-mono tabular-nums tracking-tight leading-none">
                  {formatPointsValue(profile.points)}
                </span>
              </motion.div>
            )}
          </div>
        </div>
      </div>
    </header>
  );
}
