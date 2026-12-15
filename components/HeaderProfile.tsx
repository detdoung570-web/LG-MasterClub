'use client';

import { Award, LogOut, RefreshCw, Star, User } from 'lucide-react';
import { motion } from 'motion/react';
import { formatPointsValue } from '@/lib/pointsUtils';
import { scrollMainViewToTop } from '@/lib/scrollUtils';
import type { TabId, TechnicianProfile } from '@/types/club';

interface HeaderProfileProps {
  profile: TechnicianProfile;
  activeTab?: TabId;
  isSyncing?: boolean;
  isProfileLoading?: boolean;
  onRefresh?: () => void;
  onLogout: () => void;
}

function getInitialMonogram(name: string): string {
  const trimmed = name.trim();
  if (!trimmed) return '';
  const chars = Array.from(trimmed);
  return (chars[0] ?? '').toUpperCase();
}

export default function HeaderProfile({
  profile,
  activeTab = 'home',
  isSyncing = false,
  isProfileLoading = false,
  onRefresh,
  onLogout,
}: HeaderProfileProps) {
  if (activeTab === 'home') {
    const monogram = getInitialMonogram(profile.displayName);
    const subtitleText =
      profile.email && profile.roleBadgeKm === 'Admin'
        ? profile.email
        : profile.tierLabelKm;

    return (
      <header className="sticky top-0 z-30 bg-[#F5F5F7]/95 backdrop-blur-md text-zinc-900 border-b border-zinc-200/70">
        <div className="flex items-center justify-between gap-3 px-4 py-3">
          {/* Left: Monogram Badge + Greeting Subtitle + Name */}
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-11 h-11 rounded-2xl bg-[#FDF2F4] border border-[#F3C6D0] flex items-center justify-center text-[#A51438] font-bold text-base shrink-0 shadow-2xs">
              {monogram ? (
                <span aria-hidden="true">{monogram}</span>
              ) : (
                <User className="w-5 h-5 text-[#A51438]" strokeWidth={1.9} />
              )}
            </div>

            {isProfileLoading ? (
              <div className="min-w-0 space-y-1.5" aria-label="Loading profile">
                <div className="h-3 w-24 rounded bg-zinc-200 animate-pulse" />
                <div className="h-4 w-32 rounded bg-zinc-200 animate-pulse" />
              </div>
            ) : (
              <div className="min-w-0">
                <p className="text-[11px] font-medium text-zinc-500 truncate leading-tight">
                  សួស្តី · {subtitleText}
                </p>
                <h1 className="text-[16px] font-bold text-zinc-950 tracking-tight truncate leading-snug mt-0.5">
                  {profile.displayName}
                </h1>
              </div>
            )}
          </div>

          {/* Right: Compact Action Capsule */}
          <div className="inline-flex items-center gap-1 p-1 rounded-full bg-white border border-zinc-200/90 shadow-2xs shrink-0">
            {onRefresh && (
              <button
                type="button"
                onClick={onRefresh}
                onDoubleClick={() => scrollMainViewToTop()}
                disabled={isSyncing}
                aria-label="Refresh live data"
                title="ធ្វើបច្ចុប្បន្នភាពទិន្នន័យ (Refresh)"
                className="touch-manipulation min-w-[36px] min-h-[36px] rounded-full hover:bg-[#FDF2F4] text-zinc-600 hover:text-[#A51438] flex items-center justify-center transition-colors disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#A51438]"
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
              className="touch-manipulation min-w-[36px] min-h-[36px] rounded-full hover:bg-[#FDF2F4] text-zinc-600 hover:text-[#A51438] flex items-center justify-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#A51438]"
            >
              <LogOut className="w-3.5 h-3.5" strokeWidth={2} />
            </button>
          </div>
        </div>
      </header>
    );
  }

  if (activeTab === 'rewards') {
    return (
      <header className="sticky top-0 z-30 bg-[#F5F5F7]/95 backdrop-blur-md text-zinc-900 border-b border-zinc-200/70">
        <div className="flex items-center justify-between gap-3 px-4 py-3">
          {/* Left: Concise Subtitle + Title */}
          <div className="min-w-0">
            <p className="text-[11px] font-medium text-zinc-500 truncate leading-tight">
              ប្តូរពិន្ទុយកផលិតផល LG
            </p>
            <h1 className="text-[22px] font-extrabold text-zinc-950 tracking-tight truncate leading-tight mt-0.5">
              រង្វាន់
            </h1>
          </div>

          {/* Right: Points Pill Badge + Compact Actions */}
          <div className="flex items-center gap-2 shrink-0">
            {isProfileLoading ? (
              <div className="h-9 w-24 rounded-full bg-zinc-200 animate-pulse" />
            ) : (
              <motion.div
                key={profile.points}
                initial={{ scale: 1.05 }}
                animate={{ scale: 1 }}
                transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
                className="inline-flex items-baseline gap-1.5 px-3.5 py-2 rounded-full bg-[#18181B] text-white shadow-xs"
              >
                <span className="text-[15px] font-bold font-mono tabular-nums leading-none">
                  {formatPointsValue(profile.points)}
                </span>
                <span className="text-[11px] font-medium text-zinc-300 leading-none">
                  ពិន្ទុ
                </span>
              </motion.div>
            )}

            {onRefresh && (
              <button
                type="button"
                onClick={onRefresh}
                onDoubleClick={() => scrollMainViewToTop()}
                disabled={isSyncing}
                aria-label="Refresh live data"
                title="ធ្វើបច្ចុប្បន្នភាពទិន្នន័យ (Refresh)"
                className="touch-manipulation min-w-[36px] min-h-[36px] rounded-full bg-white border border-zinc-200/90 hover:border-[#F3C6D0] hover:bg-[#FDF2F4] text-zinc-600 hover:text-[#A51438] flex items-center justify-center transition-colors disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#A51438]"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`}
                  strokeWidth={2}
                />
              </button>
            )}
          </div>
        </div>
      </header>
    );
  }

  return (
    <header className="sticky top-0 z-30 bg-white text-zinc-900 border-b border-zinc-200 shadow-xs">
      {/* Technician Identity & Points Balance Row */}
      <div className="flex items-center justify-between gap-3 px-4 py-2.5 bg-white">
        {/* Left: Avatar + Name + Tier Subtitle */}
        <div className="flex items-center gap-3 min-w-0">
          <div className="relative shrink-0">
            <div className="w-10 h-10 rounded-full bg-[#FDF2F4] border border-[#F3C6D0] flex items-center justify-center text-[#A51438]">
              <User className="w-5 h-5 text-[#A51438]" strokeWidth={1.8} />
            </div>
          </div>

          {isProfileLoading ? (
            <div className="min-w-0 space-y-1.5" aria-label="Loading profile">
              <div className="h-4 w-32 rounded bg-zinc-200 animate-pulse" />
              <div className="h-3.5 w-24 rounded bg-zinc-100 animate-pulse" />
            </div>
          ) : (
            <div className="min-w-0">
              <h1 className="text-[15px] font-bold text-zinc-900 tracking-tight truncate">
                {profile.displayName}
              </h1>
              <div className="inline-flex items-center gap-1 mt-0.5 text-[11px] text-[#A51438] font-semibold max-w-full">
                <Award
                  className="w-3.5 h-3.5 text-[#A51438] shrink-0"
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

        {/* Right: Points Counter + Action Icons */}
        <div className="flex items-center gap-1.5 shrink-0">
          <div className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full bg-[#18181B] text-white">
            <Star
              className="w-3.5 h-3.5 text-[#F3C6D0] fill-[#F3C6D0] shrink-0"
              strokeWidth={1.8}
            />
            {isProfileLoading ? (
              <div className="h-4 w-10 rounded bg-zinc-700 animate-pulse" />
            ) : (
              <span className="text-xs font-bold font-mono tabular-nums leading-none">
                {formatPointsValue(profile.points)}
              </span>
            )}
          </div>

          {onRefresh && (
            <button
              type="button"
              onClick={onRefresh}
              onDoubleClick={() => scrollMainViewToTop()}
              disabled={isSyncing}
              aria-label="Refresh live data"
              title="ធ្វើបច្ចុប្បន្នភាពទិន្នន័យ (Refresh)"
              className="touch-manipulation min-w-[36px] min-h-[36px] rounded-full bg-zinc-50 border border-zinc-200 hover:border-[#F3C6D0] hover:bg-[#FDF2F4] text-zinc-600 hover:text-[#A51438] flex items-center justify-center transition-colors disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#A51438]"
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
            className="touch-manipulation min-w-[36px] min-h-[36px] rounded-full bg-zinc-50 border border-zinc-200 hover:border-[#F3C6D0] hover:bg-[#FDF2F4] text-zinc-600 hover:text-[#A51438] flex items-center justify-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#A51438]"
          >
            <LogOut className="w-3.5 h-3.5" strokeWidth={2} />
          </button>
        </div>
      </div>
    </header>
  );
}
