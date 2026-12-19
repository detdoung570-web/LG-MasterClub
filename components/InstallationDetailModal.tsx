'use client';

import { useEffect, useState } from 'react';
import Image from 'next/image';
import {
  AirVent,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Hash,
  Layers,
  X,
  XCircle,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { formatPointsValue, parsePointsValue, sumPointsValue } from '@/lib/pointsUtils';
import { scrollMainViewToTop } from '@/lib/scrollUtils';
import type { InstallationRecord } from '@/types/club';

export type InstallationStatusKind = 'approved' | 'pending' | 'rejected';

export function getInstallationStatusKind(
  status: string | undefined | null
): InstallationStatusKind {
  const rawStatus = String(status ?? '')
    .toLowerCase()
    .trim();

  if (
    rawStatus === 'successed' ||
    rawStatus === 'succeeded' ||
    rawStatus === 'verified' ||
    rawStatus === 'approved' ||
    rawStatus === 'accepted'
  ) {
    return 'approved';
  }

  if (rawStatus === 'pending' || rawStatus === '') {
    return 'pending';
  }

  return 'rejected';
}

interface InstallationDetailModalProps {
  installation: InstallationRecord | null;
  onClose: () => void;
}

export default function InstallationDetailModal({
  installation,
  onClose,
}: InstallationDetailModalProps) {
  const [copiedSerial, setCopiedSerial] = useState(false);
  const [failedPhotoId, setFailedPhotoId] = useState<string | null>(null);

  useEffect(() => {
    if (!installation) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setCopiedSerial(false);
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [installation, onClose]);

  const handleCopySerial = async (serialNumber: string) => {
    try {
      await navigator.clipboard.writeText(serialNumber);
      setCopiedSerial(true);
      window.setTimeout(() => setCopiedSerial(false), 2000);
    } catch {
      // Fallback ignored if clipboard blocked
    }
  };

  const statusKind = installation
    ? getInstallationStatusKind(installation.status)
    : 'pending';

  return (
    <AnimatePresence>
      {installation && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="installation-detail-title"
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
        >
          {/* Backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => {
              setCopiedSerial(false);
              onClose();
            }}
            className="fixed inset-0 bg-zinc-950/55 backdrop-blur-xs"
          />

          {/* Modal Card */}
          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 8 }}
            transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
            className="relative z-10 w-full max-w-sm rounded-2xl bg-white border border-zinc-200 shadow-2xl overflow-hidden"
          >
            {/* Modal Header */}
            <div className="px-4 py-3.5 border-b border-zinc-200 flex items-center justify-between gap-3 bg-white">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-[#FDF2F4] border border-[#F3C6D0] flex items-center justify-center shrink-0">
                  <AirVent className="w-4.5 h-4.5 text-[#A51438]" />
                </div>
                <div className="min-w-0">
                  <h4
                    id="installation-detail-title"
                    className="text-sm font-bold text-zinc-900 truncate"
                  >
                    ព័ត៌មានលម្អិតនៃការដំឡើង
                  </h4>
                  <p className="text-[11px] text-zinc-500">
                    Installation Record Details
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  setCopiedSerial(false);
                  onClose();
                }}
                onDoubleClick={() => scrollMainViewToTop()}
                aria-label="Close modal"
                className="touch-manipulation min-w-[36px] min-h-[36px] rounded-lg bg-white border border-zinc-200 hover:bg-zinc-50 text-zinc-500 hover:text-zinc-900 flex items-center justify-center transition-colors shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-4 space-y-3.5 bg-white">
              {/* Points & Status Highlight Box */}
              {(() => {
                const awardedFallback = sumPointsValue(
                  installation.basePoints,
                  installation.bonusPoints
                );
                const awardedPts =
                  parsePointsValue(installation.pointsAwarded, 0) > 0
                    ? parsePointsValue(installation.pointsAwarded, 0)
                    : parsePointsValue(installation.totalPoints, 0) > 0
                      ? parsePointsValue(installation.totalPoints, 0)
                      : parsePointsValue(installation.pendingPoints, 0) > 0
                        ? parsePointsValue(installation.pendingPoints, 0)
                        : awardedFallback;
                const rejectReason =
                  installation.rejectReason || installation.rejectionReason;

                return (
                  <>
                    <div className="rounded-xl bg-zinc-50 border border-zinc-200 p-3.5 flex items-center justify-between gap-2">
                      <div>
                        <p className="text-[11px] font-medium text-zinc-500">
                          {statusKind === 'rejected'
                            ? 'ពិន្ទុដែលបានដកវិញ'
                            : 'ពិន្ទុទទួលបានសរុប'}
                        </p>
                        <p
                          className={`text-xl font-bold font-mono tabular-nums mt-0.5 ${
                            statusKind === 'rejected'
                              ? 'text-[#A51438]'
                              : 'text-emerald-700'
                          }`}
                        >
                          {statusKind === 'rejected'
                            ? `-${formatPointsValue(awardedPts)} Pts`
                            : `+${formatPointsValue(awardedPts)} Pts`}
                        </p>
                        {installation.bonusPoints > 0 && (
                          <p className="text-[11px] text-zinc-500 font-mono mt-0.5">
                            ({formatPointsValue(installation.basePoints)} Base +{' '}
                            {formatPointsValue(installation.bonusPoints)} Bonus)
                          </p>
                        )}
                      </div>

                      <div>
                        {statusKind === 'approved' ? (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-700">
                            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                            <span>បានអនុម័ត</span>
                          </span>
                        ) : statusKind === 'pending' ? (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-50 border border-amber-200 text-xs font-semibold text-amber-800">
                            <Clock className="w-3.5 h-3.5 shrink-0" />
                            <span>កំពុងពិនិត្យ</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#FDF2F4] border border-[#A51438]/35 text-xs font-semibold text-[#A51438]">
                            <XCircle className="w-3.5 h-3.5 shrink-0" />
                            <span>បានបដិសេធ</span>
                          </span>
                        )}
                      </div>
                    </div>

                    {statusKind === 'rejected' && rejectReason && (
                      <div className="rounded-xl bg-[#FDF2F4] border border-[#A51438]/30 px-3 py-2.5 text-xs text-[#4A0B1B]">
                        <span className="font-bold">មូលហេតុ៖ </span>
                        <span>{rejectReason}</span>
                      </div>
                    )}
                  </>
                );
              })()}

              {(installation.referenceImageUrl ||
                installation.referencePhotoUrl ||
                installation.serialPhotoUrl) &&
                failedPhotoId !== installation.id && (
                  <div className="relative w-full h-40 rounded-xl overflow-hidden bg-zinc-100 border border-zinc-200">
                    <Image
                      src={
                        installation.referenceImageUrl ||
                        installation.referencePhotoUrl ||
                        installation.serialPhotoUrl ||
                        ''
                      }
                      alt={`${installation.modelCode} · ${installation.serialNumber}`}
                      fill
                      sizes="360px"
                      unoptimized
                      referrerPolicy="no-referrer"
                      onError={() => setFailedPhotoId(installation.id)}
                      className="object-cover"
                    />
                  </div>
                )}

              {/* Detailed Info Rows */}
              <div className="rounded-xl bg-white border border-zinc-200 divide-y divide-zinc-200">
                {/* Model Code */}
                <div className="p-3 space-y-1">
                  <div className="flex items-center gap-1.5 text-[11px] font-medium text-zinc-500">
                    <Layers className="w-3.5 h-3.5 text-[#A51438]" />
                    <span>លេខកូដម៉ូដែល (Model Code)</span>
                  </div>
                  <p className="text-sm font-bold text-zinc-900 font-mono break-all">
                    {installation.modelCode}
                  </p>
                  {installation.modelName && (
                    <p className="text-xs text-zinc-600">
                      {installation.modelName}
                    </p>
                  )}
                </div>

                {/* Serial Number + Copy Button */}
                <div className="p-3 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-[11px] font-medium text-zinc-500">
                      <Hash className="w-3.5 h-3.5 text-[#A51438]" />
                      <span>លេខស៊េរីម៉ាស៊ីន (Serial Number)</span>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        void handleCopySerial(installation.serialNumber)
                      }
                      onDoubleClick={() => scrollMainViewToTop()}
                      className="touch-manipulation inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white border border-zinc-300 hover:border-[#A51438] text-[10.5px] font-semibold text-[#A51438] transition-colors"
                    >
                      {copiedSerial ? (
                        <>
                          <Check className="w-3 h-3 text-emerald-600" />
                          <span className="text-emerald-700">បានចម្លង</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3 h-3" />
                          <span>Copy</span>
                        </>
                      )}
                    </button>
                  </div>
                  <p className="text-sm font-bold text-zinc-900 font-mono break-all select-all">
                    {installation.serialNumber}
                  </p>
                </div>

                {/* Installed Date */}
                <div className="p-3 space-y-1">
                  <div className="flex items-center gap-1.5 text-[11px] font-medium text-zinc-500">
                    <Calendar className="w-3.5 h-3.5 text-[#A51438]" />
                    <span>ថ្ងៃខែឆ្នាំដែលបានដំឡើង (Installed Date)</span>
                  </div>
                  <p className="text-sm font-bold text-zinc-900 font-mono">
                    {installation.installedAt}
                  </p>
                </div>
              </div>
            </div>

            {/* Modal Footer */}
            <div className="px-4 py-3 border-t border-zinc-200 bg-white">
              <button
                type="button"
                onClick={() => {
                  setCopiedSerial(false);
                  onClose();
                }}
                onDoubleClick={() => scrollMainViewToTop()}
                className="touch-manipulation w-full min-h-[44px] px-4 py-2 rounded-xl bg-[#A51438] hover:bg-[#8A0F2E] text-white text-xs font-bold transition-colors"
              >
                បិទ (Close)
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
