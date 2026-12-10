'use client';

import { useMemo, useState } from 'react';
import Image from 'next/image';
import {
  CameraOff,
  CheckCircle2,
  Clock,
  Loader2,
  Phone,
  Search,
  User,
  X,
  XCircle,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { formatPointsValue, parsePointsValue, sumPointsValue } from '@/lib/pointsUtils';
import { scrollMainViewToTop } from '@/lib/scrollUtils';
import type { MutationResult } from '@/lib/supabaseClient';
import type {
  InstallationRecord,
  InstallationStatus,
  TechnicianProfile,
} from '@/types/club';

type FilterTab = 'all' | 'pending' | 'successed' | 'rejected';

interface AdminSubmissionReviewProps {
  installations: InstallationRecord[];
  technicians: TechnicianProfile[];
  onReviewSubmission: (
    installationId: string,
    status: InstallationStatus,
    rejectionReason?: string
  ) => Promise<MutationResult>;
}

function isSuccessedStatus(status: InstallationStatus): boolean {
  return status === 'successed' || status === 'verified';
}

function getSubmissionPoints(item: InstallationRecord): number {
  if (item.status === 'rejected') return 0;

  const combined = sumPointsValue(item.basePoints, item.bonusPoints);
  const rawPending =
    item.pendingPoints !== undefined && Number.isFinite(Number(item.pendingPoints))
      ? parsePointsValue(item.pendingPoints, combined)
      : combined;
  const resolvedPending =
    rawPending > 0 || combined === 0 ? rawPending : combined;

  if (isSuccessedStatus(item.status)) {
    const rawTotal = parsePointsValue(item.totalPoints, 0);
    return rawTotal > 0 ? rawTotal : resolvedPending;
  }

  return resolvedPending;
}

export default function AdminSubmissionReview({
  installations,
  technicians,
  onReviewSubmission,
}: AdminSubmissionReviewProps) {
  const [filterTab, setFilterTab] = useState<FilterTab>('pending');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [processingId, setProcessingId] = useState<string | null>(null);

  // Image Inspection Modal State
  const [inspectItem, setInspectItem] = useState<InstallationRecord | null>(
    null
  );
  const [inspectPhotoTab, setInspectPhotoTab] = useState<'reference' | 'serial'>(
    'reference'
  );
  const [isZoomed, setIsZoomed] = useState<boolean>(false);

  // Rejection Reason Modal State
  const [rejectTarget, setRejectTarget] = useState<InstallationRecord | null>(
    null
  );
  const [rejectionReason, setRejectionReason] = useState<string>('');
  const [actionAlert, setActionAlert] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  const technicianById = useMemo(
    () => new Map(technicians.map((t) => [t.id, t])),
    [technicians]
  );

  const counts = useMemo(() => {
    let pending = 0;
    let successed = 0;
    let rejected = 0;
    for (const item of installations) {
      if (item.status === 'pending') pending += 1;
      else if (isSuccessedStatus(item.status)) successed += 1;
      else if (item.status === 'rejected') rejected += 1;
    }
    return {
      all: installations.length,
      pending,
      successed,
      rejected,
    };
  }, [installations]);

  const filteredSubmissions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return installations.filter((item) => {
      if (filterTab === 'pending' && item.status !== 'pending') return false;
      if (filterTab === 'successed' && !isSuccessedStatus(item.status))
        return false;
      if (filterTab === 'rejected' && item.status !== 'rejected') return false;

      if (!q) return true;
      const tech = technicianById.get(item.technicianId);
      return (
        item.serialNumber.toLowerCase().includes(q) ||
        item.technicianName.toLowerCase().includes(q) ||
        item.modelCode.toLowerCase().includes(q) ||
        (tech?.phone.toLowerCase().includes(q) ?? false)
      );
    });
  }, [installations, filterTab, searchQuery, technicianById]);

  const handleApprove = async (item: InstallationRecord) => {
    setActionAlert(null);
    setProcessingId(item.id);
    const res = await onReviewSubmission(item.id, 'successed');
    setProcessingId(null);

    if (!res.success) {
      setActionAlert({
        type: 'error',
        message: res.error ?? 'មិនអាចអនុម័តសំណើបានទេ (Approve failed).',
      });
      return;
    }

    const credited = getSubmissionPoints(item);
    setActionAlert({
      type: 'success',
      message: `បានអនុម័ត ${item.serialNumber} និងបន្ថែម +${formatPointsValue(credited)} pts ជូន ${item.technicianName} រួចរាល់!`,
    });
    if (inspectItem?.id === item.id) {
      setInspectItem(null);
    }
  };

  const openRejectModal = (item: InstallationRecord) => {
    setRejectTarget(item);
    setRejectionReason('');
  };

  const handleConfirmReject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rejectTarget) return;

    setActionAlert(null);
    setProcessingId(rejectTarget.id);
    const res = await onReviewSubmission(
      rejectTarget.id,
      'rejected',
      rejectionReason.trim() || undefined
    );
    setProcessingId(null);

    if (!res.success) {
      setActionAlert({
        type: 'error',
        message: res.error ?? 'មិនអាចបដិសេធសំណើបានទេ (Reject failed).',
      });
      return;
    }

    setActionAlert({
      type: 'success',
      message: `បានបដិសេធ ${rejectTarget.serialNumber} (0 pts credited)។`,
    });
    if (inspectItem?.id === rejectTarget.id) {
      setInspectItem(null);
    }
    setRejectTarget(null);
    setRejectionReason('');
  };

  const FILTER_TABS: { id: FilterTab; label: string; count: number }[] = [
    { id: 'all', label: 'All', count: counts.all },
    { id: 'pending', label: 'Pending', count: counts.pending },
    { id: 'successed', label: 'Successed', count: counts.successed },
    { id: 'rejected', label: 'Rejected', count: counts.rejected },
  ];

  return (
    <div className="space-y-5">
      <section className="rounded-2xl bg-white border border-[#d5e0ec] shadow-sm p-5 sm:p-6 space-y-4">
        {/* Header & Search */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#e2e8f0] pb-4">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              ផ្ទៀងផ្ទាត់រូបភាព &amp; សំណើទាមទារពិន្ទុ (Submission Verification)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              ពិនិត្យរូបភាពកន្លែងលាងម៉ាស៊ីនត្រជាក់ និងលេខស៊េរី មុននឹងអនុម័តពិន្ទុ
            </p>
          </div>

          <div className="relative w-full sm:w-64">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="ស្វែងរក Serial, ជាង, ទូរស័ព្ទ..."
              className="w-full min-h-[38px] rounded-xl bg-slate-50 border border-slate-300 focus:bg-white focus:border-[#2b5278] focus:outline-none pl-8 pr-3 py-1.5 text-xs text-slate-900"
            />
          </div>
        </div>

        {/* Filter Tabs */}
        <div className="flex flex-wrap items-center gap-2">
          {FILTER_TABS.map((tab) => {
            const active = filterTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilterTab(tab.id)}
                onDoubleClick={() => scrollMainViewToTop()}
                className={`touch-manipulation min-h-[36px] px-3 py-1.5 rounded-xl text-xs font-bold border inline-flex items-center gap-1.5 transition-colors ${
                  active
                    ? 'bg-[#2b5278] border-[#2b5278] text-white shadow-2xs'
                    : 'bg-[#f4f7fa] border-[#d5e0ec] text-slate-700 hover:bg-[#e8eff5]'
                }`}
              >
                <span>{tab.label}</span>
                <span
                  className={`px-1.5 py-0.2 rounded-md text-[10.5px] font-mono tabular-nums ${
                    active
                      ? 'bg-white text-[#2b5278]'
                      : 'bg-white border border-[#d5e0ec] text-slate-600'
                  }`}
                >
                  {tab.count}
                </span>
              </button>
            );
          })}
        </div>

        {actionAlert && (
          <div
            role="alert"
            className={`rounded-xl px-3.5 py-2.5 text-xs font-medium border ${
              actionAlert.type === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-rose-50 border-rose-200 text-rose-800'
            }`}
          >
            {actionAlert.message}
          </div>
        )}

        {/* Submissions List */}
        {filteredSubmissions.length === 0 ? (
          <div className="py-10 text-center text-xs text-slate-500 border border-dashed border-[#d5e0ec] rounded-2xl bg-[#f4f7fa]">
            មិនមានសំណើផ្ទៀងផ្ទាត់នៅក្នុងប្រភេទ &ldquo;{filterTab}&rdquo; ទេ។
          </div>
        ) : (
          <div className="divide-y divide-[#e2e8f0]">
            {filteredSubmissions.map((item) => {
              const tech = technicianById.get(item.technicianId);
              const isSuccessed = isSuccessedStatus(item.status);
              const isRejected = item.status === 'rejected';
              const isPending = item.status === 'pending';
              const isBusy = processingId === item.id;
              const pointsValue = getSubmissionPoints(item);

              return (
                <div
                  key={item.id}
                  className="py-4 first:pt-2 last:pb-1 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                >
                  {/* Left: Photo Preview + Metadata */}
                  <div className="flex items-start gap-3.5 min-w-0">
                    {(() => {
                      const primaryPhoto =
                        item.referenceImageUrl || item.referencePhotoUrl;
                      return primaryPhoto ? (
                        <button
                          type="button"
                          onClick={() => {
                            setIsZoomed(false);
                            setInspectPhotoTab('reference');
                            setInspectItem(item);
                          }}
                          onDoubleClick={() => scrollMainViewToTop()}
                          aria-label={`Inspect photo for ${item.serialNumber}`}
                          className="touch-manipulation group relative w-20 h-20 rounded-xl overflow-hidden bg-[#e8eff5] border border-[#b8c7d9] shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2b5278]"
                        >
                          <Image
                            src={primaryPhoto}
                            alt={`AC cleaning reference for ${item.serialNumber}`}
                            fill
                            sizes="80px"
                            unoptimized
                            referrerPolicy="no-referrer"
                            className="object-cover group-hover:scale-105 transition-transform"
                          />
                          <span className="absolute bottom-1 right-1 w-6 h-6 rounded-md bg-slate-900/75 text-white flex items-center justify-center">
                            <ZoomIn className="w-3.5 h-3.5" />
                          </span>
                        </button>
                      ) : (
                        <div className="w-20 h-20 rounded-xl bg-[#f4f7fa] border border-[#d5e0ec] flex flex-col items-center justify-center text-slate-400 shrink-0 text-[10px] gap-1">
                          <CameraOff className="w-5 h-5" />
                          <span>No Photo</span>
                        </div>
                      );
                    })()}

                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-sm font-bold text-slate-900 font-mono">
                          {item.serialNumber}
                        </p>
                        <span className="px-2 py-0.5 rounded-md bg-[#e8eff5] border border-[#b8c7d9] text-[10.5px] font-mono font-bold text-[#1e293b]">
                          {item.modelCode}
                        </span>
                        {isSuccessed ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 border border-emerald-200 text-[10.5px] font-bold text-emerald-700">
                            <CheckCircle2 className="w-3 h-3" />
                            <span>Successed</span>
                          </span>
                        ) : isRejected ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-rose-50 border border-rose-200 text-[10.5px] font-bold text-rose-700">
                            <XCircle className="w-3 h-3" />
                            <span>Rejected</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-50 border border-amber-300 text-[10.5px] font-bold text-amber-800">
                            <Clock className="w-3 h-3" />
                            <span>Pending</span>
                          </span>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600">
                        <span className="inline-flex items-center gap-1 font-semibold text-slate-800">
                          <User className="w-3.5 h-3.5 text-[#2b5278]" />
                          <span>{item.technicianName}</span>
                        </span>
                        {tech?.phone && (
                          <span className="inline-flex items-center gap-1 font-mono text-[11px] text-slate-500">
                            <Phone className="w-3 h-3" />
                            <span>{tech.phone}</span>
                          </span>
                        )}
                        <span className="text-[11px] text-slate-500">
                          Submitted: {item.installedAt}
                        </span>
                        {item.reviewedAt && (
                          <span className="text-[11px] text-slate-500">
                            • Reviewed: {item.reviewedAt}
                          </span>
                        )}
                      </div>

                      <p className="text-[11.5px] font-mono font-bold text-[#2b5278]">
                        {isRejected
                          ? '0 pts awarded'
                          : isSuccessed
                            ? `+${formatPointsValue(pointsValue)} pts credited`
                            : `+${formatPointsValue(pointsValue)} pts pending approval`}
                      </p>

                      {isRejected && item.rejectionReason && (
                        <p className="text-[11px] text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-2.5 py-1 inline-block">
                          មូលហេតុ៖ {item.rejectionReason}
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Right: Action Buttons */}
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {(item.referenceImageUrl || item.referencePhotoUrl) && (
                      <button
                        type="button"
                        onClick={() => {
                          setIsZoomed(false);
                          setInspectPhotoTab('reference');
                          setInspectItem(item);
                        }}
                        onDoubleClick={() => scrollMainViewToTop()}
                        className="touch-manipulation min-h-[36px] px-3 py-1.5 rounded-xl bg-[#e8eff5] hover:bg-[#dce6f0] border border-[#b8c7d9] text-[#1e293b] text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
                      >
                        <ZoomIn className="w-3.5 h-3.5 text-[#2b5278]" />
                        <span>Inspect Photo</span>
                      </button>
                    )}

                    {isPending && (
                      <>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleApprove(item)}
                          onDoubleClick={() => scrollMainViewToTop()}
                          className="touch-manipulation min-h-[36px] px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors disabled:opacity-50"
                        >
                          {isBusy ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <CheckCircle2 className="w-3.5 h-3.5" />
                          )}
                          <span>Approve (+{formatPointsValue(pointsValue)} pts)</span>
                        </button>

                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => openRejectModal(item)}
                          onDoubleClick={() => scrollMainViewToTop()}
                          className="touch-manipulation min-h-[36px] px-3.5 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700 text-xs font-bold inline-flex items-center gap-1.5 transition-colors disabled:opacity-50"
                        >
                          <XCircle className="w-3.5 h-3.5" />
                          <span>Reject</span>
                        </button>
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Reference Photo Zoom & Inspection Modal */}
      <AnimatePresence>
        {inspectItem &&
          (inspectItem.referenceImageUrl || inspectItem.referencePhotoUrl) && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4"
            onClick={() => setInspectItem(null)}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.96 }}
              onClick={(e) => e.stopPropagation()}
              role="dialog"
              aria-modal="true"
              aria-label="Inspect AC Cleaning Reference Photo"
              className="w-full max-w-2xl rounded-2xl bg-white border border-[#d5e0ec] overflow-hidden shadow-2xl flex flex-col max-h-[90vh]"
            >
              <div className="px-4 py-3 border-b border-[#e2e8f0] flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-bold text-slate-900 font-mono truncate">
                    {inspectItem.serialNumber} · {inspectItem.technicianName}
                  </p>
                  <p className="text-[11px] text-slate-500">
                    {inspectItem.modelCode} • Submitted {inspectItem.installedAt}
                  </p>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => setIsZoomed((prev) => !prev)}
                    onDoubleClick={() => scrollMainViewToTop()}
                    className="touch-manipulation min-h-[34px] px-2.5 py-1 rounded-lg bg-[#e8eff5] border border-[#b8c7d9] text-xs font-bold text-[#1e293b] inline-flex items-center gap-1"
                  >
                    {isZoomed ? (
                      <>
                        <ZoomOut className="w-3.5 h-3.5 text-[#2b5278]" />
                        <span>1x</span>
                      </>
                    ) : (
                      <>
                        <ZoomIn className="w-3.5 h-3.5 text-[#2b5278]" />
                        <span>2x Zoom</span>
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => setInspectItem(null)}
                    onDoubleClick={() => scrollMainViewToTop()}
                    aria-label="Close inspection modal"
                    className="touch-manipulation p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {inspectItem.serialPhotoUrl && (
                <div className="px-4 py-2 bg-[#f4f7fa] border-b border-[#e2e8f0] flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setIsZoomed(false);
                      setInspectPhotoTab('reference');
                    }}
                    onDoubleClick={() => scrollMainViewToTop()}
                    className={`touch-manipulation px-3 py-1 rounded-lg text-xs font-bold transition-colors ${
                      inspectPhotoTab === 'reference'
                        ? 'bg-[#2b5278] text-white'
                        : 'bg-white border border-[#d5e0ec] text-slate-700'
                    }`}
                  >
                    Work Site Photo
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setIsZoomed(false);
                      setInspectPhotoTab('serial');
                    }}
                    onDoubleClick={() => scrollMainViewToTop()}
                    className={`touch-manipulation px-3 py-1 rounded-lg text-xs font-bold transition-colors ${
                      inspectPhotoTab === 'serial'
                        ? 'bg-[#2b5278] text-white'
                        : 'bg-white border border-[#d5e0ec] text-slate-700'
                    }`}
                  >
                    Serial Sticker Photo
                  </button>
                </div>
              )}

              <div className="relative bg-slate-950 overflow-auto flex-1 min-h-[320px] max-h-[62vh] flex items-center justify-center">
                <div
                  className={`relative transition-transform duration-200 ${
                    isZoomed ? 'w-[180%] h-[560px] cursor-zoom-out' : 'w-full h-[380px] cursor-zoom-in'
                  }`}
                  onClick={() => setIsZoomed((prev) => !prev)}
                >
                  <Image
                    src={
                      inspectPhotoTab === 'serial' && inspectItem.serialPhotoUrl
                        ? inspectItem.serialPhotoUrl
                        : inspectItem.referenceImageUrl ||
                          inspectItem.referencePhotoUrl ||
                          ''
                    }
                    alt={`Inspection photo for ${inspectItem.serialNumber}`}
                    fill
                    sizes="672px"
                    unoptimized
                    referrerPolicy="no-referrer"
                    className="object-contain"
                  />
                </div>
              </div>

              {inspectItem.status === 'pending' && (
                <div className="px-4 py-3 bg-[#f4f7fa] border-t border-[#e2e8f0] flex flex-wrap items-center justify-end gap-2">
                  <button
                    type="button"
                    disabled={processingId === inspectItem.id}
                    onClick={() => openRejectModal(inspectItem)}
                    onDoubleClick={() => scrollMainViewToTop()}
                    className="touch-manipulation min-h-[40px] px-4 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700 text-xs font-bold inline-flex items-center gap-1.5"
                  >
                    <XCircle className="w-4 h-4" />
                    <span>Reject (0 pts)</span>
                  </button>
                  <button
                    type="button"
                    disabled={processingId === inspectItem.id}
                    onClick={() => void handleApprove(inspectItem)}
                    onDoubleClick={() => scrollMainViewToTop()}
                    className="touch-manipulation min-h-[40px] px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5"
                  >
                    {processingId === inspectItem.id ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <CheckCircle2 className="w-4 h-4" />
                    )}
                    <span>
                      Approve &amp; Credit +{formatPointsValue(getSubmissionPoints(inspectItem))} pts
                    </span>
                  </button>
                </div>
              )}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Rejection Reason Modal */}
      <AnimatePresence>
        {rejectTarget && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4"
            onClick={() => !processingId && setRejectTarget(null)}
          >
            <motion.form
              initial={{ opacity: 0, y: 12, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 12, scale: 0.97 }}
              onClick={(e) => e.stopPropagation()}
              onSubmit={handleConfirmReject}
              className="w-full max-w-sm rounded-2xl bg-white border border-[#d5e0ec] p-5 shadow-2xl space-y-4"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    បដិសេធសំណើផ្ទៀងផ្ទាត់ (Reject Submission)
                  </h3>
                  <p className="text-xs text-slate-500 font-mono mt-0.5">
                    {rejectTarget.serialNumber} • {rejectTarget.technicianName}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setRejectTarget(null)}
                  onDoubleClick={() => scrollMainViewToTop()}
                  className="touch-manipulation p-1 rounded-lg text-slate-400 hover:text-slate-800"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="rejection-reason-input"
                  className="block text-xs font-semibold text-slate-700"
                >
                  មូលហេតុបដិសេធ (Optional Rejection Reason)
                </label>
                <textarea
                  id="rejection-reason-input"
                  rows={3}
                  value={rejectionReason}
                  onChange={(e) => setRejectionReason(e.target.value)}
                  placeholder="ឧ. រូបភាពមិនច្បាស់ ឬ មិនមែនរូបភាពម៉ាស៊ីនត្រជាក់ដែលបានលាង..."
                  className="w-full rounded-xl bg-slate-50 border border-slate-300 focus:bg-white focus:border-[#2b5278] focus:outline-none px-3 py-2 text-xs text-slate-900"
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  disabled={Boolean(processingId)}
                  onClick={() => setRejectTarget(null)}
                  onDoubleClick={() => scrollMainViewToTop()}
                  className="touch-manipulation min-h-[40px] px-3 py-2 rounded-xl bg-[#e8eff5] hover:bg-[#dce6f0] border border-[#b8c7d9] text-xs font-bold text-[#1e293b]"
                >
                  បោះបង់
                </button>
                <button
                  type="submit"
                  disabled={Boolean(processingId)}
                  onDoubleClick={() => scrollMainViewToTop()}
                  className="touch-manipulation min-h-[40px] px-3 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 disabled:opacity-50"
                >
                  {processingId === rejectTarget.id && (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  )}
                  <span>Confirm Reject (0 pts)</span>
                </button>
              </div>
            </motion.form>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
