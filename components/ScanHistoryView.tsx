'use client';

import {
  type TouchEvent,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import Image from 'next/image';
import {
  AirVent,
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Clock,
  QrCode,
  RefreshCw,
  Search,
  X,
  XCircle,
} from 'lucide-react';
import InstallationDetailModal, {
  getInstallationStatusKind,
} from '@/components/InstallationDetailModal';
import { formatPointsValue, parsePointsValue, sumPointsValue } from '@/lib/pointsUtils';
import { scrollMainViewToTop } from '@/lib/scrollUtils';
import type { InstallationRecord } from '@/types/club';

interface ScanHistoryViewProps {
  installations: InstallationRecord[];
  isLoading?: boolean;
  error?: string | null;
  onRetry?: () => void;
  onBack: () => void;
  onNavigateToScan: () => void;
}

type HistoryFilter = 'all' | 'approved' | 'rejected';

const TAB_ORDER: readonly HistoryFilter[] = ['all', 'approved', 'rejected'];
const SWIPE_THRESHOLD_PX = 50;

const FILTER_OPTIONS: readonly { id: HistoryFilter; labelKm: string }[] = [
  { id: 'all', labelKm: 'ទាំងអស់' },
  { id: 'approved', labelKm: 'បានអនុម័ត' },
  { id: 'rejected', labelKm: 'បដិសេធ' },
];

export default function ScanHistoryView({
  installations,
  isLoading = false,
  error = null,
  onRetry,
  onBack,
  onNavigateToScan,
}: ScanHistoryViewProps) {
  const [selectedInstallation, setSelectedInstallation] =
    useState<InstallationRecord | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<HistoryFilter>('all');
  const [failedThumbIds, setFailedThumbIds] = useState<Record<string, boolean>>(
    {}
  );

  const touchStartRef = useRef<{ x: number; y: number } | null>(null);
  const tabButtonRefs = useRef<Partial<Record<HistoryFilter, HTMLButtonElement | null>>>({});
  const hasMountedTabScrollRef = useRef(false);

  useEffect(() => {
    if (!hasMountedTabScrollRef.current) {
      hasMountedTabScrollRef.current = true;
      return;
    }
    const activeTabEl = tabButtonRefs.current[statusFilter];
    if (activeTabEl) {
      activeTabEl.scrollIntoView({
        behavior: 'smooth',
        inline: 'center',
        block: 'nearest',
      });
    }
  }, [statusFilter]);

  const handleTouchStart = useCallback((e: TouchEvent<HTMLDivElement>) => {
    if (e.touches.length !== 1) {
      touchStartRef.current = null;
      return;
    }
    const target = e.target as HTMLElement | null;
    if (
      target &&
      (target.tagName === 'INPUT' ||
        target.tagName === 'TEXTAREA' ||
        target.tagName === 'SELECT')
    ) {
      touchStartRef.current = null;
      return;
    }
    const touch = e.touches[0];
    touchStartRef.current = { x: touch.clientX, y: touch.clientY };
  }, []);

  const handleTouchCancel = useCallback(() => {
    touchStartRef.current = null;
  }, []);

  const handleTouchEnd = useCallback(
    (e: TouchEvent<HTMLDivElement>) => {
      const start = touchStartRef.current;
      touchStartRef.current = null;
      if (!start || e.changedTouches.length === 0) return;

      const touch = e.changedTouches[0];
      const diffX = touch.clientX - start.x;
      const diffY = touch.clientY - start.y;

      if (
        Math.abs(diffX) <= Math.abs(diffY) ||
        Math.abs(diffX) <= SWIPE_THRESHOLD_PX
      ) {
        return;
      }

      const currentIndex = TAB_ORDER.indexOf(statusFilter);
      if (currentIndex === -1) return;

      if (diffX < 0 && currentIndex < TAB_ORDER.length - 1) {
        setStatusFilter(TAB_ORDER[currentIndex + 1]);
      } else if (diffX > 0 && currentIndex > 0) {
        setStatusFilter(TAB_ORDER[currentIndex - 1]);
      }
    },
    [statusFilter]
  );

  const statusCounts = useMemo(() => {
    const counts: Record<HistoryFilter, number> = {
      all: installations.length,
      approved: 0,
      rejected: 0,
    };
    for (const item of installations) {
      const kind = getInstallationStatusKind(item.status);
      if (kind === 'approved') counts.approved += 1;
      else if (kind === 'rejected') counts.rejected += 1;
    }
    return counts;
  }, [installations]);

  const filteredInstallations = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return installations.filter((item) => {
      if (
        statusFilter !== 'all' &&
        getInstallationStatusKind(item.status) !== statusFilter
      ) {
        return false;
      }
      if (!q) return true;
      return (
        item.modelCode.toLowerCase().includes(q) ||
        item.modelName.toLowerCase().includes(q) ||
        item.serialNumber.toLowerCase().includes(q) ||
        item.installedAt.toLowerCase().includes(q)
      );
    });
  }, [installations, searchQuery, statusFilter]);

  const hasActiveFilter = statusFilter !== 'all' || searchQuery.trim() !== '';

  return (
    <div className="space-y-4">
      {/* Top Back Bar & Title */}
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={onBack}
          onDoubleClick={() => scrollMainViewToTop()}
          className="touch-manipulation inline-flex items-center gap-1.5 min-h-[44px] px-3 py-2 -ml-1 rounded-xl bg-white border border-zinc-200/90 hover:border-[#A51438]/40 text-xs font-bold text-zinc-800 shadow-2xs active:scale-[0.98] transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#A51438]"
        >
          <ArrowLeft className="w-4 h-4 text-[#A51438] shrink-0" />
          <span>ត្រឡប់ក្រោយ</span>
        </button>

        <div className="text-right min-w-0">
          <h2 className="text-[17px] font-extrabold text-zinc-950 leading-tight truncate">
            ប្រវត្តិ
          </h2>
          <p className="text-[11px] text-zinc-500 font-mono tabular-nums mt-0.5">
            {filteredInstallations.length} កំណត់ត្រា
          </p>
        </div>
      </div>

      {/* Search & Status Pill Filters (shown when records exist) */}
      {installations.length > 0 && (
        <div className="space-y-3">
          <div className="relative">
            <Search className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="ស្វែងរកម៉ូដែល ឬ លេខស៊េរី"
              aria-label="ស្វែងរកម៉ូដែល ឬ លេខស៊េរី"
              className="w-full min-h-[44px] pl-10 pr-10 rounded-2xl bg-white border border-zinc-200/90 text-xs text-zinc-900 placeholder:text-zinc-400 focus:border-[#A51438] focus:outline-none focus:ring-1 focus:ring-[#A51438] shadow-2xs"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Clear search"
                className="touch-manipulation absolute right-1.5 top-1/2 -translate-y-1/2 min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg text-zinc-400 hover:text-zinc-700"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          <div
            role="tablist"
            aria-label="Filter scan history by status"
            className="flex items-center gap-2 overflow-x-auto py-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          >
            {FILTER_OPTIONS.map((option) => {
              const isActive = statusFilter === option.id;
              return (
                <button
                  key={option.id}
                  ref={(el) => {
                    tabButtonRefs.current[option.id] = el;
                  }}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  onClick={() => setStatusFilter(option.id)}
                  onDoubleClick={() => scrollMainViewToTop()}
                  className={`touch-manipulation min-h-[38px] px-4 py-1.5 rounded-full text-xs font-bold whitespace-nowrap inline-flex items-center gap-1.5 transition-all active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-1 focus-visible:ring-[#8A0B2B] ${
                    isActive
                      ? 'bg-[#8A0B2B] text-white shadow-xs'
                      : 'bg-white border border-zinc-200/90 text-zinc-700 hover:border-zinc-300'
                  }`}
                >
                  <span>{option.labelKm}</span>
                  <span
                    className={`font-mono tabular-nums text-[11px] ${
                      isActive ? 'text-white/85' : 'text-zinc-400'
                    }`}
                  >
                    {statusCounts[option.id]}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Swipeable History Content Area */}
      <div
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
        onTouchCancel={handleTouchCancel}
        className="touch-pan-y min-h-[240px] space-y-2.5"
      >
      {/* Error State */}
      {error && (
        <div
          role="alert"
          className="rounded-2xl bg-rose-50 border border-rose-200 p-4 flex items-center justify-between gap-3"
        >
          <div className="flex items-start gap-2.5 min-w-0">
            <AlertCircle className="w-4 h-4 text-rose-700 shrink-0 mt-0.5" />
            <div className="min-w-0">
              <p className="text-xs font-bold text-rose-900">
                មិនអាចទាញយកទិន្នន័យបានទេ
              </p>
              <p className="text-[11px] text-rose-700 mt-0.5 break-words">
                {error}
              </p>
            </div>
          </div>
          {onRetry && (
            <button
              type="button"
              onClick={onRetry}
              className="touch-manipulation min-h-[40px] px-3 py-1.5 rounded-xl bg-white border border-rose-200 text-xs font-bold text-rose-800 hover:bg-rose-100 inline-flex items-center gap-1.5 shrink-0"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>ព្យាយាមម្តងទៀត</span>
            </button>
          )}
        </div>
      )}

      {/* Loading Skeleton (only when initial list is empty & syncing) */}
      {isLoading && installations.length === 0 ? (
        <div
          className="space-y-2.5"
          aria-busy="true"
          aria-label="Loading scan history"
        >
          {[1, 2, 3, 4].map((skeleton) => (
            <div
              key={skeleton}
              className="rounded-2xl bg-white border border-zinc-200 p-3.5 flex items-center justify-between gap-3"
            >
              <div className="flex items-center gap-3 flex-1">
                <div className="w-14 h-14 rounded-xl bg-zinc-100 animate-pulse shrink-0" />
                <div className="space-y-2 flex-1">
                  <div className="h-3.5 w-28 rounded bg-zinc-200 animate-pulse" />
                  <div className="h-3 w-44 rounded bg-zinc-100 animate-pulse" />
                </div>
              </div>
              <div className="space-y-2 items-end flex flex-col">
                <div className="h-3.5 w-16 rounded bg-zinc-200 animate-pulse" />
                <div className="h-4 w-20 rounded bg-zinc-100 animate-pulse" />
              </div>
            </div>
          ))}
        </div>
      ) : installations.length === 0 ? (
        /* Empty State */
        <div className="rounded-2xl bg-white border border-zinc-200/80 shadow-xs p-6 text-center space-y-3">
          <div className="w-12 h-12 rounded-2xl bg-[#FDF2F4] border border-[#F3C6D0] flex items-center justify-center mx-auto">
            <AirVent className="w-6 h-6 text-[#A51438]" />
          </div>
          <div>
            <p className="text-sm font-bold text-zinc-900">
              មិនទាន់មានប្រវត្តិដំឡើងនៅឡើយទេ
            </p>
            <p className="text-xs text-zinc-500 mt-1">
              រាល់ម៉ូដែល និងលេខស៊េរីដែលអ្នកបានស្កេននឹងបង្ហាញនៅទីនេះ។
            </p>
          </div>
          <button
            type="button"
            onClick={onNavigateToScan}
            onDoubleClick={() => scrollMainViewToTop()}
            className="touch-manipulation min-h-[44px] px-4 py-2.5 rounded-xl bg-[#A51438] hover:bg-[#8A0F2E] text-white text-xs font-bold inline-flex items-center justify-center gap-2 shadow-xs transition-colors"
          >
            <QrCode className="w-4 h-4 shrink-0" />
            <span>ស្កេនបាកូដឥឡូវនេះ</span>
          </button>
        </div>
      ) : filteredInstallations.length === 0 ? (
        /* Filtered Empty State */
        <div className="rounded-2xl bg-white border border-zinc-200/80 shadow-xs p-6 text-center space-y-3">
          <p className="text-sm font-bold text-zinc-900">
            មិនមានកំណត់ត្រាត្រូវនឹងការស្វែងរកទេ
          </p>
          <p className="text-xs text-zinc-500">
            សូមសាកល្បងពាក្យគន្លឹះផ្សេងទៀត ឬបង្ហាញកំណត់ត្រាទាំងអស់។
          </p>
          {hasActiveFilter && (
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setStatusFilter('all');
              }}
              className="touch-manipulation min-h-[44px] px-4 py-2 rounded-xl bg-zinc-100 hover:bg-zinc-200 border border-zinc-300 text-xs font-bold text-zinc-800 transition-colors"
            >
              បង្ហាញទាំងអស់
            </button>
          )}
        </div>
      ) : (
        /* Full Scan History List with Technician-Captured Photos */
        <section
          aria-label="All submitted AC installations"
          className="space-y-2.5"
        >
          {filteredInstallations.map((item) => {
            const statusKind = getInstallationStatusKind(item.status);
            const showModelName =
              Boolean(item.modelName) &&
              item.modelName.trim().toLowerCase() !==
                item.modelCode.trim().toLowerCase();
            const photoUrl =
              item.referenceImageUrl ||
              item.referencePhotoUrl ||
              item.serialPhotoUrl;
            const hasPhoto = Boolean(photoUrl) && !failedThumbIds[item.id];
            const awardedFallback = sumPointsValue(
              item.basePoints,
              item.bonusPoints
            );
            const awardedPts =
              parsePointsValue(item.pointsAwarded, 0) > 0
                ? parsePointsValue(item.pointsAwarded, 0)
                : parsePointsValue(item.totalPoints, 0) > 0
                  ? parsePointsValue(item.totalPoints, 0)
                  : parsePointsValue(item.pendingPoints, 0) > 0
                    ? parsePointsValue(item.pendingPoints, 0)
                    : awardedFallback;
            const pointsDisplay =
              statusKind === 'rejected'
                ? `-${formatPointsValue(awardedPts)} Pts`
                : `+${formatPointsValue(awardedPts)} Pts`;
            const rejectReason = item.rejectReason || item.rejectionReason;

            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setSelectedInstallation(item)}
                onDoubleClick={() => scrollMainViewToTop()}
                className="touch-manipulation w-full min-h-[82px] text-left rounded-2xl bg-white border border-zinc-200/85 hover:border-[#A51438]/40 active:scale-[0.99] transition-all shadow-xs p-3.5 flex items-center justify-between gap-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#A51438]"
              >
                <div className="flex items-center gap-3 min-w-0 flex-1">
                  {/* Technician-Captured Photo Thumbnail (with clean placeholder fallback) */}
                  <div className="relative w-14 h-14 rounded-xl bg-[#F4F4F5] border border-zinc-200/80 overflow-hidden flex items-center justify-center shrink-0">
                    {hasPhoto && photoUrl ? (
                      <Image
                        src={photoUrl}
                        alt={`${item.modelCode} · ${item.serialNumber}`}
                        fill
                        sizes="56px"
                        loading="lazy"
                        decoding="async"
                        unoptimized
                        referrerPolicy="no-referrer"
                        onError={() =>
                          setFailedThumbIds((prev) => ({
                            ...prev,
                            [item.id]: true,
                          }))
                        }
                        className="object-cover"
                      />
                    ) : (
                      <AirVent
                        className="w-6 h-6 text-[#A51438]/75"
                        strokeWidth={1.75}
                      />
                    )}
                  </div>

                  {/* Model Code, Description, Serial & Date */}
                  <div className="min-w-0 flex-1">
                    <p className="text-[14px] font-bold text-zinc-950 font-mono tracking-tight truncate leading-snug">
                      {item.modelCode}
                    </p>
                    {showModelName && (
                      <p className="text-[11.5px] font-medium text-zinc-600 truncate mt-0.5">
                        {item.modelName}
                      </p>
                    )}
                    <p className="text-[11px] text-zinc-500 font-mono truncate mt-0.5">
                      {item.serialNumber} · {item.installedAt}
                    </p>
                    {statusKind === 'rejected' && rejectReason && (
                      <p className="text-[11px] font-medium text-[#A51438] mt-1 line-clamp-2 leading-snug">
                        មូលហេតុ៖ {rejectReason}
                      </p>
                    )}
                  </div>
                </div>

                {/* Points & Status Badge */}
                <div className="text-right shrink-0 flex flex-col items-end justify-center gap-1.5">
                  <p
                    className={`text-[14px] font-extrabold font-mono tabular-nums leading-none ${
                      statusKind === 'rejected'
                        ? 'text-[#A51438]'
                        : 'text-emerald-700'
                    }`}
                  >
                    {pointsDisplay}
                  </p>
                  {statusKind === 'approved' ? (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 border border-emerald-200 text-[10.5px] font-semibold text-emerald-700 whitespace-nowrap">
                      <CheckCircle2 className="w-3 h-3 shrink-0 text-emerald-600" />
                      <span>បានអនុម័ត</span>
                    </span>
                  ) : statusKind === 'pending' ? (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-50 border border-amber-200 text-[10.5px] font-semibold text-amber-800 whitespace-nowrap">
                      <Clock className="w-3 h-3 shrink-0 text-amber-700" />
                      <span>កំពុងពិនិត្យ</span>
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#FDF2F4] border border-[#A51438]/35 text-[10.5px] font-semibold text-[#A51438] whitespace-nowrap">
                      <XCircle className="w-3 h-3 shrink-0 text-[#A51438]" />
                      <span>បានបដិសេធ</span>
                    </span>
                  )}
                </div>
              </button>
            );
          })}
        </section>
      )}
      </div>

      <InstallationDetailModal
        installation={selectedInstallation}
        onClose={() => setSelectedInstallation(null)}
      />
    </div>
  );
}
