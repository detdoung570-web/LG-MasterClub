'use client';

import { BookOpenCheck, Gift, Home, ScanBarcode } from 'lucide-react';
import { motion } from 'motion/react';
import { scrollMainViewToTop } from '@/lib/scrollUtils';
import type { TabId } from '@/types/club';

interface BottomNavProps {
  activeTab: TabId;
  onSelectTab: (tab: TabId) => void;
}

interface NavItem {
  id: TabId;
  labelKm: string;
  labelEn: string;
  icon: typeof Home;
}

const NAV_ITEMS: NavItem[] = [
  { id: 'home', labelKm: 'ទំព័រដើម', labelEn: 'Home', icon: Home },
  { id: 'scan', labelKm: 'ស្កេនបាកូដ', labelEn: 'Scan', icon: ScanBarcode },
  { id: 'rewards', labelKm: 'រង្វាន់', labelEn: 'Rewards', icon: Gift },
  { id: 'tech', labelKm: 'បច្ចេកទេស', labelEn: 'Tech Hub', icon: BookOpenCheck },
];

export default function BottomNav({ activeTab, onSelectTab }: BottomNavProps) {
  return (
    <nav
      aria-label="Primary navigation"
      className="fixed bottom-0 left-0 right-0 z-40"
    >
      <div className="max-w-md mx-auto bg-white border-t border-[#d5e0ec] pb-safe shadow-sm">
        <div className="grid grid-cols-4 h-16">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                onDoubleClick={() => scrollMainViewToTop()}
                aria-current={isActive ? 'page' : undefined}
                className={`touch-manipulation relative flex flex-col items-center justify-center min-h-[48px] px-1 transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#2b5278] ${
                  isActive
                    ? 'text-[#2b5278]'
                    : 'text-slate-500 hover:text-[#2b5278]/80'
                }`}
              >
                {isActive && (
                  <motion.span
                    layoutId="bottom-nav-indicator"
                    transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
                    className="absolute top-0 inset-x-4 h-[3px] rounded-b-full bg-[#2b5278]"
                  />
                )}
                <Icon
                  className="w-[21px] h-[21px] shrink-0"
                  strokeWidth={isActive ? 2.3 : 1.8}
                />
                <span className="mt-1 text-[10.5px] font-semibold leading-tight whitespace-nowrap truncate max-w-full">
                  {item.labelKm}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </nav>
  );
}
