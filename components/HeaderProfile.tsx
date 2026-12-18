'use client';

import { useState } from 'react';
import { Award, LogOut, RefreshCw, Star, User } from 'lucide-react';
import { motion } from 'motion/react';
import { formatPointsValue } from '@/lib/pointsUtils';
import { scrollMainViewToTop } from '@/lib/scrollUtils';
import type { TabId, TechnicianProfile } from '@/types/club';

interface HeaderProfileProps {
  profile: TechnicianProfile;
  activeTab?: TabId;
  isAccountSettingsOpen?: boolean;
  isSyncing?: boolean;
  isProfileLoading?: boolean;
  onOpenAccountSettings?: () => void;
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
  isAccountSettingsOpen = false,
  isSyncing = false,
  isProfileLoading = false,
  onOpenAccountSettings,
  onRefresh,
  onLogout,
}: HeaderProfileProps) {
  const [failedPhotoUrl, setFailedPhotoUrl] = useState<string | null>(null);
  const activeHeaderPhotoUrl =
    profile.photoUrl && failedPhotoUrl !== profile.photoUrl
      ? profile.photoUrl
      : null;

  if (isAccountSettingsOpen || activeTab === 'home' || activeTab === 'rewards') {
    const monogram = getInitialMonogram(profile.displayName);
    const isRewardsHeader = activeTab === 'rewards' && !isAccountSettingsOpen;

    return (
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-md text-zinc-900 border-b border-zinc-200/70">
        <div className="flex items-center justify-between gap-2 px-4 py-3">
          {/* Left: Avatar / Monogram Badge + Stacked Greeting & Name */}
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={onOpenAccountSettings}
              onDoubleClick={() => scrollMainViewToTop()}
              aria-label="Open account settings"
              title="ការកំណត់គណនី (Account Setting)"
              className={`touch-manipulation w-11 h-11 bg-[#FDF2F4] flex items-center justify-center text-[#A51438] font-bold text-[17px] shrink-0 overflow-hidden hover:border-[#A51438] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#A51438] ${
                isRewardsHeader
                  ? 'rounded-full border-[1.5px] border-[#C83B5E]/85'
                  : 'rounded-xl border border-[#E8BCC6]'
              }`}
            >
              {activeHeaderPhotoUrl ? (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img
                  key={activeHeaderPhotoUrl}
                  src={activeHeaderPhotoUrl}
                  alt={profile.displayName}
                  onError={() => setFailedPhotoUrl(activeHeaderPhotoUrl)}
                  className="w-full h-full object-cover"
                />
              ) : monogram ? (
                <span aria-hidden="true">{monogram}</span>
              ) : (
                <User className="w-5 h-5 text-[#A51438]" strokeWidth={1.9} />
              )}
            </button>

            {isProfileLoading ? (
              <div className="min-w-0 space-y-1.5" aria-label="Loading profile">
                <div className="h-3 w-16 rounded bg-zinc-200 animate-pulse" />
                <div className="h-4 w-32 rounded bg-zinc-200 animate-pulse" />
              </div>
            ) : (
              <div className="min-w-0">
                <p className="text-[12px] font-medium text-zinc-500 truncate leading-tight">
                  សួស្តី
                </p>
                <h1 className="text-[16px] font-extrabold text-zinc-950 tracking-tight truncate leading-snug">
                  {profile.displayName}
                </h1>
              </div>
            )}
          </div>

          {/* Right: Clean Unboxed Action Icons (Account, Refresh, Logout) */}
          <div className="flex items-center shrink-0">
            {onOpenAccountSettings && !isRewardsHeader && (
              <button
                type="button"
                onClick={onOpenAccountSettings}
                onDoubleClick={() => scrollMainViewToTop()}
                aria-label="Account settings"
                aria-pressed={isAccountSettingsOpen}
                title="ការកំណត់គណនី (Account Setting)"
                className={`touch-manipulation min-w-[40px] min-h-[44px] rounded-xl flex items-center justify-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#A51438] ${
                  isAccountSettingsOpen
                    ? 'bg-[#FDF2F4] text-[#A51438]'
                    : 'hover:bg-zinc-100 text-zinc-600 hover:text-[#A51438]'
                }`}
              >
                <User className="w-[19px] h-[19px]" strokeWidth={1.85} />
              </button>
            )}

            {onRefresh && (
              <button
                type="button"
                onClick={onRefresh}
                onDoubleClick={() => scrollMainViewToTop()}
                disabled={isSyncing}
                aria-label="Refresh live data"
                title="ធ្វើបច្ចុប្បន្នភាពទិន្នន័យ (Refresh)"
                className="touch-manipulation min-w-[40px] min-h-[44px] rounded-xl hover:bg-zinc-100 text-zinc-600 hover:text-[#A51438] flex items-center justify-center transition-colors disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#A51438]"
              >
                <RefreshCw
                  className={`w-[19px] h-[19px] ${isSyncing ? 'animate-spin' : ''}`}
                  strokeWidth={1.85}
                />
              </button>
            )}

            <button
              type="button"
              onClick={onLogout}
              onDoubleClick={() => scrollMainViewToTop()}
              aria-label="Log out or switch account"
              title="ចាកចេញ (Logout)"
              className="touch-manipulation min-w-[40px] min-h-[44px] rounded-xl hover:bg-zinc-100 text-zinc-600 hover:text-[#A51438] flex items-center justify-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#A51438]"
            >
              <LogOut className="w-[19px] h-[19px]" strokeWidth={1.85} />
            </button>
          </div>
        </div>
      </header>
    );
  }

  return (
    <header className="sticky top-0 z-30 bg-white text-zinc-900 border-b border-zinc-200 shadow-xs">
      {/* Technician Identity & Points Balance Row */}
      <div className="flex items-center justify-between gap-2 px-4 py-2.5 bg-white">
        {/* Left: Avatar + Name + Tier Subtitle */}
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onOpenAccountSettings}
            onDoubleClick={() => scrollMainViewToTop()}
            aria-label="Open account settings"
            title="ការកំណត់គណនី (Account Setting)"
            className="touch-manipulation relative shrink-0 w-10 h-10 rounded-full bg-[#FDF2F4] border border-[#F3C6D0] flex items-center justify-center text-[#A51438] overflow-hidden hover:border-[#A51438]/50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#A51438]"
          >
            {activeHeaderPhotoUrl ? (
              /* eslint-disable-next-line @next/next/no-img-element */
              <img
                key={activeHeaderPhotoUrl}
                src={activeHeaderPhotoUrl}
                alt={profile.displayName}
                onError={() => setFailedPhotoUrl(activeHeaderPhotoUrl)}
                className="w-full h-full object-cover"
              />
            ) : (
              <User className="w-5 h-5 text-[#A51438]" strokeWidth={1.8} />
            )}
          </button>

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
        <div className="flex items-center gap-1 shrink-0">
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

          {onOpenAccountSettings && (
            <button
              type="button"
              onClick={onOpenAccountSettings}
              onDoubleClick={() => scrollMainViewToTop()}
              aria-label="Account settings"
              title="ការកំណត់គណនី (Account Setting)"
              className="touch-manipulation min-w-[36px] min-h-[36px] rounded-full bg-zinc-50 border border-zinc-200 hover:border-[#F3C6D0] hover:bg-[#FDF2F4] text-zinc-600 hover:text-[#A51438] flex items-center justify-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#A51438]"
            >
              <User className="w-3.5 h-3.5" strokeWidth={2} />
            </button>
          )}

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
