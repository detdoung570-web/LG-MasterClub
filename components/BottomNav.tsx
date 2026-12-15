'use client';

import {
  BookOpenCheck,
  Gift,
  History,
  Home,
  ScanBarcode,
} from 'lucide-react';
import { scrollMainViewToTop } from '@/lib/scrollUtils';
import type { TabId } from '@/types/club';

interface BottomNavProps {
  activeTab: TabId;
  isHistoryActive?: boolean;
  onSelectTab: (tab: TabId) => void;
  onOpenHistory?: () => void;
}

export default function BottomNav({
  activeTab,
  isHistoryActive = false,
  onSelectTab,
  onOpenHistory,
}: BottomNavProps) {
  const isHomeActive = activeTab === 'home' && !isHistoryActive;
  const isRewardsActive = activeTab === 'rewards';
  const isScanActive = activeTab === 'scan';
  const isHistSelected = activeTab === 'home' && isHistoryActive;
  const isTechActive = activeTab === 'tech';

  return (
    <nav
      aria-label="Primary navigation"
      className="fixed bottom-0 left-0 right-0 z-40"
    >
      <div className="max-w-md mx-auto bg-white/95 backdrop-blur-md border-t border-zinc-200/90 pb-safe shadow-[0_-6px_24px_rgba(0,0,0,0.05)]">
        <div className="grid grid-cols-5 h-14 items-center px-2">
          {/* 1. Home (Icon Only) */}
          <button
            type="button"
            onClick={() => onSelectTab('home')}
            onDoubleClick={() => scrollMainViewToTop()}
            aria-label="ទំព័រដើម"
            title="ទំព័រដើម"
            aria-current={isHomeActive ? 'page' : undefined}
            className="touch-manipulation relative flex items-center justify-center min-h-[44px] min-w-[44px] rounded-xl transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#A51438]"
          >
            {isHomeActive && (
              <span
                aria-hidden="true"
                className="absolute top-0 left-1/2 -translate-x-1/2 w-7 h-[3px] rounded-full bg-[#A51438]"
              />
            )}
            <span
              className={`w-10 h-10 rounded-xl flex items-center justify-center transition-colors ${
                isHomeActive
                  ? 'bg-[#FDF2F4] text-[#A51438]'
                  : 'text-zinc-400 hover:text-zinc-700 hover:bg-zinc-100/70'
              }`}
            >
              <Home
                className="w-[22px] h-[22px] shrink-0"
                strokeWidth={isHomeActive ? 2.35 : 1.85}
              />
            </span>
          </button>

          {/* 2. Rewards (Icon Only) */}
          <button
            type="button"
            onClick={() => onSelectTab('rewards')}
            onDoubleClick={() => scrollMainViewToTop()}
            aria-label="រង្វាន់"
            title="រង្វាន់"
            aria-current={isRewardsActive ? 'page' : undefined}
            className="touch-manipulation relative flex items-center justify-center min-h-[44px] min-w-[44px] rounded-xl transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#A51438]"
          >
            {isRewardsActive && (
              <span
                aria-hidden="true"
                className="absolute top-0 left-1/2 -translate-x-1/2 w-7 h-[3px] rounded-full bg-[#A51438]"
              />
            )}
            <span
              className={`w-10 h-10 rounded-xl flex items-center justify-center transition-colors ${
                isRewardsActive
                  ? 'bg-[#FDF2F4] text-[#A51438]'
                  : 'text-zinc-400 hover:text-zinc-700 hover:bg-zinc-100/70'
              }`}
            >
              <Gift
                className="w-[22px] h-[22px] shrink-0"
                strokeWidth={isRewardsActive ? 2.35 : 1.85}
              />
            </span>
          </button>

          {/* 3. Centered Prominent Crimson Scan Button (Icon Only) */}
          <button
            type="button"
            onClick={() => onSelectTab('scan')}
            onDoubleClick={() => scrollMainViewToTop()}
            aria-label="ស្កេន"
            title="ស្កេន"
            aria-current={isScanActive ? 'page' : undefined}
            className="touch-manipulation relative flex items-center justify-center min-h-[48px] min-w-[48px] group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#A51438] rounded-2xl"
          >
            <span
              className={`-mt-4 w-12 h-12 rounded-2xl flex items-center justify-center text-white shadow-lg transition-all duration-150 active:scale-95 ${
                isScanActive
                  ? 'bg-[#8A0F2E] ring-4 ring-[#FDF2F4] shadow-[#A51438]/40'
                  : 'bg-[#A51438] group-hover:bg-[#8A0F2E] shadow-[#A51438]/30'
              }`}
            >
              <ScanBarcode className="w-[23px] h-[23px]" strokeWidth={2.2} />
            </span>
          </button>

          {/* 4. History (Icon Only) */}
          <button
            type="button"
            onClick={() => {
              if (onOpenHistory) {
                onOpenHistory();
              } else {
                onSelectTab('home');
              }
            }}
            onDoubleClick={() => scrollMainViewToTop()}
            aria-label="ប្រវត្តិ"
            title="ប្រវត្តិ"
            aria-current={isHistSelected ? 'page' : undefined}
            className="touch-manipulation relative flex items-center justify-center min-h-[44px] min-w-[44px] rounded-xl transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#A51438]"
          >
            {isHistSelected && (
              <span
                aria-hidden="true"
                className="absolute top-0 left-1/2 -translate-x-1/2 w-7 h-[3px] rounded-full bg-[#A51438]"
              />
            )}
            <span
              className={`w-10 h-10 rounded-xl flex items-center justify-center transition-colors ${
                isHistSelected
                  ? 'bg-[#FDF2F4] text-[#A51438]'
                  : 'text-zinc-400 hover:text-zinc-700 hover:bg-zinc-100/70'
              }`}
            >
              <History
                className="w-[22px] h-[22px] shrink-0"
                strokeWidth={isHistSelected ? 2.35 : 1.85}
              />
            </span>
          </button>

          {/* 5. Tech Hub (Icon Only) */}
          <button
            type="button"
            onClick={() => onSelectTab('tech')}
            onDoubleClick={() => scrollMainViewToTop()}
            aria-label="បច្ចេកទេស"
            title="បច្ចេកទេស"
            aria-current={isTechActive ? 'page' : undefined}
            className="touch-manipulation relative flex items-center justify-center min-h-[44px] min-w-[44px] rounded-xl transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#A51438]"
          >
            {isTechActive && (
              <span
                aria-hidden="true"
                className="absolute top-0 left-1/2 -translate-x-1/2 w-7 h-[3px] rounded-full bg-[#A51438]"
              />
            )}
            <span
              className={`w-10 h-10 rounded-xl flex items-center justify-center transition-colors ${
                isTechActive
                  ? 'bg-[#FDF2F4] text-[#A51438]'
                  : 'text-zinc-400 hover:text-zinc-700 hover:bg-zinc-100/70'
              }`}
            >
              <BookOpenCheck
                className="w-[22px] h-[22px] shrink-0"
                strokeWidth={isTechActive ? 2.35 : 1.85}
              />
            </span>
          </button>
        </div>
      </div>
    </nav>
  );
}
