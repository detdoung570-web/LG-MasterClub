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
      <div className="max-w-md mx-auto bg-white/95 backdrop-blur-md border-t border-zinc-200/90 pb-safe shadow-[0_-4px_20px_rgba(0,0,0,0.04)]">
        <div className="grid grid-cols-5 h-16 items-center px-1">
          {/* 1. Home */}
          <button
            type="button"
            onClick={() => onSelectTab('home')}
            onDoubleClick={() => scrollMainViewToTop()}
            aria-current={isHomeActive ? 'page' : undefined}
            className={`touch-manipulation relative flex flex-col items-center justify-center min-h-[48px] px-1 transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#A51438] ${
              isHomeActive
                ? 'text-zinc-950 font-bold'
                : 'text-zinc-500 hover:text-[#A51438]'
            }`}
          >
            <Home
              className="w-[20px] h-[20px] shrink-0"
              strokeWidth={isHomeActive ? 2.4 : 1.8}
            />
            <span className="mt-1 text-[10.5px] leading-tight whitespace-nowrap truncate max-w-full">
              ទំព័រដើម
            </span>
          </button>

          {/* 2. Rewards */}
          <button
            type="button"
            onClick={() => onSelectTab('rewards')}
            onDoubleClick={() => scrollMainViewToTop()}
            aria-current={isRewardsActive ? 'page' : undefined}
            className={`touch-manipulation relative flex flex-col items-center justify-center min-h-[48px] px-1 transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#A51438] ${
              isRewardsActive
                ? 'text-zinc-950 font-bold'
                : 'text-zinc-500 hover:text-[#A51438]'
            }`}
          >
            <Gift
              className="w-[20px] h-[20px] shrink-0"
              strokeWidth={isRewardsActive ? 2.4 : 1.8}
            />
            <span className="mt-1 text-[10.5px] leading-tight whitespace-nowrap truncate max-w-full">
              រង្វាន់
            </span>
          </button>

          {/* 3. Centered Prominent Crimson Scan Button */}
          <button
            type="button"
            onClick={() => onSelectTab('scan')}
            onDoubleClick={() => scrollMainViewToTop()}
            aria-current={isScanActive ? 'page' : undefined}
            className="touch-manipulation relative flex flex-col items-center justify-end min-h-[54px] pb-1.5 px-1 group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#A51438] rounded-xl"
          >
            <span
              className={`-mt-6 w-12 h-12 rounded-2xl flex items-center justify-center text-white shadow-md transition-transform duration-150 active:scale-95 ${
                isScanActive
                  ? 'bg-[#8A0F2E] ring-4 ring-[#FDF2F4] shadow-[#A51438]/35'
                  : 'bg-[#A51438] group-hover:bg-[#8A0F2E] shadow-[#A51438]/30'
              }`}
            >
              <ScanBarcode className="w-[22px] h-[22px]" strokeWidth={2.2} />
            </span>
            <span
              className={`mt-1 text-[10.5px] leading-tight whitespace-nowrap ${
                isScanActive ? 'text-[#A51438] font-bold' : 'text-[#A51438] font-semibold'
              }`}
            >
              ស្កេន
            </span>
          </button>

          {/* 4. History */}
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
            aria-current={isHistSelected ? 'page' : undefined}
            className={`touch-manipulation relative flex flex-col items-center justify-center min-h-[48px] px-1 transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#A51438] ${
              isHistSelected
                ? 'text-zinc-950 font-bold'
                : 'text-zinc-500 hover:text-[#A51438]'
            }`}
          >
            <History
              className="w-[20px] h-[20px] shrink-0"
              strokeWidth={isHistSelected ? 2.4 : 1.8}
            />
            <span className="mt-1 text-[10.5px] leading-tight whitespace-nowrap truncate max-w-full">
              ប្រវត្តិ
            </span>
          </button>

          {/* 5. Tech Hub */}
          <button
            type="button"
            onClick={() => onSelectTab('tech')}
            onDoubleClick={() => scrollMainViewToTop()}
            aria-current={isTechActive ? 'page' : undefined}
            className={`touch-manipulation relative flex flex-col items-center justify-center min-h-[48px] px-1 transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#A51438] ${
              isTechActive
                ? 'text-zinc-950 font-bold'
                : 'text-zinc-500 hover:text-[#A51438]'
            }`}
          >
            <BookOpenCheck
              className="w-[20px] h-[20px] shrink-0"
              strokeWidth={isTechActive ? 2.4 : 1.8}
            />
            <span className="mt-1 text-[10.5px] leading-tight whitespace-nowrap truncate max-w-full">
              បច្ចេកទេស
            </span>
          </button>
        </div>
      </div>
    </nav>
  );
}
