'use client';

import { useMemo, useState } from 'react';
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
  type InstallationStatusKind,
} from '@/components/InstallationDetailModal';
import { formatPointsValue } from '@/lib/pointsUtils';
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

type HistoryFilter = 'all' | InstallationStatusKind;

const FILTER_OPTIONS: { id: HistoryFilter; labelKm: string }[] = [
  { id: 'all', labelKm: 'ទាំងអស់' },
  { id: 'approved', labelKm: 'បានអនុម័ត' },
  { id: 'pending', labelKm: 'កំពុងពិនិត្យ' },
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

  const statusCounts = useMemo(() => {
    const counts: Record<HistoryFilter, number> = {
      all: installations.length,
      approved: 0,
      pending: 0,
      rejected: 0,
    };
    for (const item of installations) {
      counts[getInstallationStatusKind(item.status)] += 1;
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
          className="touch-manipulation inline-flex items-center gap-1.5 min-h-[44px] px-3 py-2 -ml-1 rounded-xl bg-white border border-zinc-200 hover:border-[#9E0B32]/40 text-xs font-bold text-zinc-800 shadow-xs active:scale-[0.98] transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#9E0B32]"
        >
          <ArrowLeft className="w-4 h-4 text-[#9E0B32] shrink-0" />
          <span>ត្រឡប់ក្រោយ</span>
        </button>

        <div className="text-right min-w-0">
          <h2 className="text-[15px] font-bold text-zinc-900 leading-tight truncate">
            ប្រវត្តិស្កេនទាំងអស់
          </h2>
          <p className="text-[11px] text-zinc-500 font-mono tabular-nums mt-0.5">
            {installations.length} កំណត់ត្រា
          </p>
        </div>
      </div>

      {/* Search & Status Filters (shown when records exist) */}
      {installations.length > 0 && (
        <div className="space-y-2.5">
          <div className="relative">
            <Search className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="ស្វែងរកម៉ូដែល ឬ លេខស៊េរី (Search model / serial)..."
              aria-label="Search scan history by model or serial number"
              className="w-full min-h-[44px] pl-10 pr-10 rounded-xl bg-white border border-zinc-200 text-xs text-zinc-900 placeholder:text-zinc-400 focus:border-[#9E0B32] focus:outline-none focus:ring-1 focus:ring-[#9E0B32] shadow-xs"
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
            className="grid grid-cols-4 gap-1.5"
          >
            {FILTER_OPTIONS.map((option) => {
              const isActive = statusFilter === option.id;
              return (
                <button
                  key={option.id}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  onClick={() => setStatusFilter(option.id)}
                  onDoubleClick={() => scrollMainViewToTop()}
                  className={`touch-manipulation min-h-[40px] px-2 py-1.5 rounded-xl text-[11px] font-bold border transition-all flex flex-col items-center justify-center leading-tight ${
                    isActive
                      ? 'bg-[#9E0B32] border-[#9E0B32] text-white shadow-xs'
                      : 'bg-white border-zinc-200 text-zinc-700 hover:border-zinc-300'
                  }`}
                >
                  <span className="truncate max-w-full">{option.labelKm}</span>
                  <span
                    className={`text-[10px] font-mono tabular-nums mt-0.5 ${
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
        <div className="space-y-2.5" aria-busy="true" aria-label="Loading scan history">
          {[1, 2, 3, 4].map((skeleton) => (
            <div
              key={skeleton}
              className="rounded-2xl bg-white border border-zinc-200 p-3.5 flex items-center justify-between gap-3"
            >
              <div className="flex items-center gap-3 flex-1">
                <div className="w-10 h-10 rounded-xl bg-zinc-100 animate-pulse shrink-0" />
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
        <div className="rounded-2xl bg-white border border-zinc-200 shadow-sm p-6 text-center space-y-3">
          <div className="w-12 h-12 rounded-2xl bg-[#FDF2F4] border border-[#F3C6D0] flex items-center justify-center mx-auto">
            <AirVent className="w-6 h-6 text-[#9E0B32]" />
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
            className="touch-manipulation min-h-[44px] px-4 py-2.5 rounded-xl bg-[#9E0B32] hover:bg-[#7F0827] text-white text-xs font-bold inline-flex items-center justify-center gap-2 shadow-sm transition-colors"
          >
            <QrCode className="w-4 h-4 shrink-0" />
            <span>ស្កេនបាកូដឥឡូវនេះ</span>
          </button>
        </div>
      ) : filteredInstallations.length === 0 ? (
        /* Filtered Empty State */
        <div className="rounded-2xl bg-white border border-zinc-200 shadow-sm p-6 text-center space-y-3">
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
        /* Full Scan History List */
        <section aria-label="All submitted AC installations" className="space-y-2.5">
          {filteredInstallations.map((item) => {
            const statusKind = getInstallationStatusKind(item.status);
            const showModelName =
              Boolean(item.modelName) &&
              item.modelName.trim().toLowerCase() !==
                item.modelCode.trim().toLowerCase();

            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setSelectedInstallation(item)}
                onDoubleClick={() => scrollMainViewToTop()}
                className="touch-manipulation w-full min-h-[68px] text-left rounded-2xl bg-white border border-zinc-200 hover:border-[#9E0B32]/45 active:scale-[0.99] transition-all shadow-sm px-3.5 py-3.5 flex items-center justify-between gap-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#9E0B32]"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-xl bg-zinc-50 border border-zinc-200 flex items-center justify-center shrink-0">
                    <AirVent
                      className="w-5 h-5 text-zinc-700"
                      strokeWidth={1.8}
                    />
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-zinc-900 font-mono tracking-tight truncate">
                      {item.modelCode}
                    </p>
                    {showModelName && (
                      <p className="text-[11px] text-zinc-600 truncate">
                        {item.modelName}
                      </p>
                    )}
                    <p className="text-[11.5px] text-zinc-500 font-mono truncate mt-0.5">
                      {item.serialNumber} • {item.installedAt}
                    </p>
                  </div>
                </div>

                <div className="text-right shrink-0 flex flex-col items-end">
                  <p className="text-sm font-bold text-[#9E0B32] font-mono tabular-nums">
                    +{formatPointsValue(item.totalPoints)} Pts
                  </p>
                  {statusKind === 'approved' ? (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 border border-emerald-200 text-[10.5px] font-semibold text-emerald-700 mt-1 whitespace-nowrap">
                      <CheckCircle2 className="w-3 h-3 shrink-0 text-emerald-600" />
                      <span>ត្រូវបានអនុម័ត</span>
                    </span>
                  ) : statusKind === 'pending' ? (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-50 border border-amber-200 text-[10.5px] font-semibold text-amber-800 mt-1 whitespace-nowrap">
                      <Clock className="w-3 h-3 shrink-0 text-amber-700" />
                      <span>កំពុងពិនិត្យ</span>
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-rose-50 border border-rose-200 text-[10.5px] font-semibold text-rose-700 mt-1 whitespace-nowrap">
                      <XCircle className="w-3 h-3 shrink-0" />
                      <span>បដិសេធ</span>
                    </span>
                  )}
                </div>
              </button>
            );
          })}
        </section>
      )}

      <InstallationDetailModal
        installation={selectedInstallation}
        onClose={() => setSelectedInstallation(null)}
      />
    </div>
  );
}
