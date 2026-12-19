'use client';

import { useMemo, useState } from 'react';
import Image from 'next/image';
import {
  AlertCircle,
  Camera,
  CameraOff,
  CheckCircle2,
  Clock,
  Loader2,
  Phone,
  Search,
  ShieldCheck,
  Trash2,
  User,
  X,
  XCircle,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { getInstallationStatusKind } from '@/components/InstallationDetailModal';
import {
  formatPointsValue,
  parsePointsValue,
  sumPointsValue,
} from '@/lib/pointsUtils';
import { scrollMainViewToTop } from '@/lib/scrollUtils';
import type { MutationResult } from '@/lib/supabaseClient';
import type {
  InstallationRecord,
  InstallationStatus,
  TechnicianProfile,
} from '@/types/club';

type ReviewFilterTab = 'all' | 'pending' | 'approved' | 'rejected';

const QUICK_REJECT_REASONS_KM = [
  'រូបភាពមិនត្រឹមត្រូវតាមម៉ូដែល',
  'រូបភាពមិនច្បាស់ ឬមិនអាចពិនិត្យបាន',
  'មិនមែនជារូបភាពដំឡើងពិតប្រាកដ',
  'លេខស៊េរីមិនត្រូវនឹងរូបភាព',
];

interface AdminSubmissionReviewProps {
  installations: InstallationRecord[];
  technicians: TechnicianProfile[];
  onUpdateInstallationStatus?: (
    installationId: string,
    status: InstallationStatus,
    rejectionReason?: string
  ) => Promise<MutationResult>;
  onDeleteInstallation?: (
    installationId: string,
    adjustBalanceAndSerial?: boolean
  ) => Promise<MutationResult>;
}

function getAwardedPoints(item: InstallationRecord): number {
  const explicitAwarded = parsePointsValue(item.pointsAwarded, 0);
  if (explicitAwarded > 0) return explicitAwarded;

  const rawTotal = parsePointsValue(item.totalPoints, 0);
  if (rawTotal > 0) return rawTotal;

  const combined = sumPointsValue(item.basePoints, item.bonusPoints);
  const rawPending =
    item.pendingPoints !== undefined && Number.isFinite(Number(item.pendingPoints))
      ? parsePointsValue(item.pendingPoints, combined)
      : combined;

  return rawPending > 0 ? rawPending : combined;
}

export default function AdminSubmissionReview({
  installations,
  technicians,
  onUpdateInstallationStatus,
  onDeleteInstallation,
}: AdminSubmissionReviewProps) {
  const [filterTab, setFilterTab] = useState<ReviewFilterTab>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  // Full-Size Image Inspection Modal State
  const [inspectItem, setInspectItem] = useState<InstallationRecord | null>(
    null
  );
  const [inspectPhotoTab, setInspectPhotoTab] = useState<'reference' | 'serial'>(
    'reference'
  );
  const [isZoomed, setIsZoomed] = useState<boolean>(false);

  // Reject Reason Modal State
  const [rejectTarget, setRejectTarget] = useState<InstallationRecord | null>(
    null
  );
  const [rejectReasonInput, setRejectReasonInput] = useState<string>('');
  const [rejectError, setRejectError] = useState<string | null>(null);

  // Safe Record Cleanup / Delete Confirmation Modal State
  const [deleteTarget, setDeleteTarget] = useState<InstallationRecord | null>(
    null
  );
  const [adjustBalanceAndSerial, setAdjustBalanceAndSerial] =
    useState<boolean>(true);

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
    let approved = 0;
    let rejected = 0;

    for (const item of installations) {
      const kind = getInstallationStatusKind(item.status);
      if (kind === 'pending') pending += 1;
      else if (kind === 'approved') approved += 1;
      else rejected += 1;
    }

    return {
      all: installations.length,
      pending,
      approved,
      rejected,
    };
  }, [installations]);

  const filteredSubmissions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return installations.filter((item) => {
      const kind = getInstallationStatusKind(item.status);
      if (filterTab !== 'all' && kind !== filterTab) return false;

      if (!q) return true;
      const tech = technicianById.get(item.technicianId);
      return (
        item.serialNumber.toLowerCase().includes(q) ||
        item.technicianName.toLowerCase().includes(q) ||
        item.modelCode.toLowerCase().includes(q) ||
        (item.modelName?.toLowerCase().includes(q) ?? false) ||
        (tech?.phone.toLowerCase().includes(q) ?? false) ||
        (tech?.username?.toLowerCase().includes(q) ?? false)
      );
    });
  }, [installations, filterTab, searchQuery, technicianById]);

  const handleApprove = async (item: InstallationRecord) => {
    if (!onUpdateInstallationStatus) return;
    setActionAlert(null);
    setBusyId(item.id);
    const res = await onUpdateInstallationStatus(item.id, 'approved');
    setBusyId(null);

    if (!res.success) {
      setActionAlert({
        type: 'error',
        message:
          res.error ??
          'មិនអាចអនុម័តកំណត់ត្រានេះបានទេ (Failed to approve installation).',
      });
      return;
    }

    const pts = getAwardedPoints(item);
    setActionAlert({
      type: 'success',
      message: `បានអនុម័ត ${item.serialNumber} (+${formatPointsValue(pts)} Pts) ជូនជាង ${item.technicianName} រួចរាល់!`,
    });
    if (inspectItem?.id === item.id) {
      setInspectItem(null);
    }
  };

  const openRejectModal = (item: InstallationRecord) => {
    setRejectError(null);
    setRejectReasonInput(item.rejectReason || item.rejectionReason || '');
    setRejectTarget(item);
  };

  const handleConfirmReject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rejectTarget || !onUpdateInstallationStatus) return;

    const cleanReason = rejectReasonInput.trim();
    if (cleanReason.length === 0) {
      setRejectError(
        'សូមបញ្ចូលមូលហេតុបដិសេធជាភាសាខ្មែរ (ឧ. រូបភាពមិនត្រឹមត្រូវតាមម៉ូដែល)។'
      );
      return;
    }

    setActionAlert(null);
    setRejectError(null);
    setBusyId(rejectTarget.id);
    const res = await onUpdateInstallationStatus(
      rejectTarget.id,
      'rejected',
      cleanReason
    );
    setBusyId(null);

    if (!res.success) {
      setRejectError(
        res.error ??
          'មិនអាចបដិសេធកំណត់ត្រានេះបានទេ (Failed to reject installation).'
      );
      return;
    }

    const prevKind = getInstallationStatusKind(rejectTarget.status);
    const pts = getAwardedPoints(rejectTarget);
    setActionAlert({
      type: 'success',
      message:
        prevKind === 'approved'
          ? `បានបដិសេធ ${rejectTarget.serialNumber} ដក -${formatPointsValue(pts)} Pts វិញ និងដោះលែងលេខស៊េរីឱ្យអាចស្កេនឡើងវិញរួចរាល់។`
          : `បានបដិសេធ ${rejectTarget.serialNumber} និងដោះលែងលេខស៊េរីរួចរាល់។`,
    });

    if (inspectItem?.id === rejectTarget.id) {
      setInspectItem(null);
    }
    setRejectTarget(null);
    setRejectReasonInput('');
  };

  const openDeleteModal = (item: InstallationRecord) => {
    setDeleteTarget(item);
    setAdjustBalanceAndSerial(
      getInstallationStatusKind(item.status) !== 'rejected'
    );
  };

  const handleConfirmDelete = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!deleteTarget || !onDeleteInstallation) return;

    setActionAlert(null);
    setDeletingId(deleteTarget.id);
    const res = await onDeleteInstallation(
      deleteTarget.id,
      adjustBalanceAndSerial
    );
    setDeletingId(null);

    if (!res.success) {
      setActionAlert({
        type: 'error',
        message:
          res.error ??
          'មិនអាចលុបកំណត់ត្រានេះបានទេ (Delete installation record failed).',
      });
      return;
    }

    const awardedPts = getAwardedPoints(deleteTarget);
    setActionAlert({
      type: 'success',
      message: adjustBalanceAndSerial
        ? `បានលុបកំណត់ត្រា ${deleteTarget.serialNumber} ដក -${formatPointsValue(awardedPts)} Pts វិញ និងដោះលែងលេខស៊េរីរួចរាល់។`
        : `បានលុបកំណត់ត្រា ${deleteTarget.serialNumber} ចេញពីប្រវត្តិរួចរាល់។`,
    });

    if (inspectItem?.id === deleteTarget.id) {
      setInspectItem(null);
    }
    setDeleteTarget(null);
  };

  const FILTER_TABS: { id: ReviewFilterTab; label: string; count: number }[] = [
    { id: 'all', label: 'All', count: counts.all },
    { id: 'pending', label: 'Pending', count: counts.pending },
    { id: 'approved', label: 'Approved', count: counts.approved },
    { id: 'rejected', label: 'Rejected', count: counts.rejected },
  ];

  const renderStatusBadge = (statusKind: 'approved' | 'pending' | 'rejected') => {
    if (statusKind === 'approved') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 border border-emerald-200 text-[10.5px] font-bold text-emerald-700 capitalize">
          <CheckCircle2 className="w-3 h-3 shrink-0" />
          <span>approved</span>
        </span>
      );
    }
    if (statusKind === 'pending') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-50 border border-amber-200 text-[10.5px] font-bold text-amber-800 capitalize">
          <Clock className="w-3 h-3 shrink-0" />
          <span>pending</span>
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-rose-50 border border-rose-200 text-[10.5px] font-bold text-rose-700 capitalize">
        <XCircle className="w-3 h-3 shrink-0" />
        <span>rejected</span>
      </span>
    );
  };

  return (
    <div className="space-y-5">
      <section className="rounded-2xl bg-white border border-zinc-200 shadow-sm p-5 sm:p-6 space-y-4">
        {/* Header & Search */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-200 pb-4">
          <div className="flex items-start gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#FDF2F4] border border-[#F3C6D0] flex items-center justify-center shrink-0 mt-0.5">
              <ShieldCheck className="w-5 h-5 text-[#A51438]" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900">
                ពិនិត្យ &amp; អនុម័តប្រវត្តិដំឡើង (Installation Review)
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                ពិនិត្យរូបភាព ម៉ូដែល និងលេខស៊េរី — ចុច Approve ដើម្បីផ្តល់ពិន្ទុ ឬ Reject ដើម្បីដកពិន្ទុវិញ និងដោះលែងលេខស៊េរី
              </p>
            </div>
          </div>

          <div className="relative w-full sm:w-72">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="ស្វែងរក Serial, ម៉ូដែល, ជាង, ទូរស័ព្ទ..."
              className="w-full min-h-[38px] rounded-xl bg-slate-50 border border-slate-300 focus:bg-white focus:border-[#A51438] focus:outline-none pl-8 pr-8 py-1.5 text-xs text-slate-900"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Clear search"
                className="absolute right-2 top-1/2 -translate-y-1/2 p-1 rounded-md text-slate-400 hover:text-slate-700"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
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
                    ? 'bg-[#A51438] border-[#A51438] text-white shadow-2xs'
                    : 'bg-[#f5f5f7] border-zinc-200 text-slate-700 hover:bg-[#FDF2F4]'
                }`}
              >
                <span>{tab.label}</span>
                <span
                  className={`px-1.5 py-0.2 rounded-md text-[10.5px] font-mono tabular-nums ${
                    active
                      ? 'bg-white text-[#A51438]'
                      : 'bg-white border border-zinc-200 text-slate-600'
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
            className={`flex items-start gap-2 rounded-xl px-3.5 py-2.5 text-xs font-medium border ${
              actionAlert.type === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-rose-50 border-rose-200 text-rose-800'
            }`}
          >
            {actionAlert.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
            ) : (
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
            )}
            <span>{actionAlert.message}</span>
          </div>
        )}

        {/* Installation History Review List */}
        {filteredSubmissions.length === 0 ? (
          <div className="py-10 text-center text-xs text-slate-500 border border-dashed border-zinc-200 rounded-2xl bg-[#f5f5f7] space-y-1.5">
            <Camera className="w-6 h-6 text-slate-400 mx-auto" />
            <p className="font-semibold text-slate-700">
              មិនមានកំណត់ត្រាដំឡើងនៅក្នុងប្រភេទនេះទេ។
            </p>
          </div>
        ) : (
          <div className="divide-y divide-zinc-200">
            {filteredSubmissions.map((item) => {
              const tech = technicianById.get(item.technicianId);
              const statusKind = getInstallationStatusKind(item.status);
              const isBusy = busyId === item.id || deletingId === item.id;
              const awardedPoints = getAwardedPoints(item);
              const primaryPhoto =
                item.referenceImageUrl ||
                item.referencePhotoUrl ||
                item.serialPhotoUrl;
              const rejectReason = item.rejectReason || item.rejectionReason;
              const showModelName =
                Boolean(item.modelName) &&
                item.modelName.trim().toLowerCase() !==
                  item.modelCode.trim().toLowerCase();

              return (
                <div
                  key={item.id}
                  className="py-4 first:pt-2 last:pb-1 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                >
                  {/* Left: Photo Preview + Metadata */}
                  <div className="flex items-start gap-3.5 min-w-0">
                    {primaryPhoto ? (
                      <button
                        type="button"
                        onClick={() => {
                          setIsZoomed(false);
                          setInspectPhotoTab('reference');
                          setInspectItem(item);
                        }}
                        onDoubleClick={() => scrollMainViewToTop()}
                        aria-label={`Inspect photo for ${item.serialNumber}`}
                        className="touch-manipulation group relative w-20 h-20 rounded-xl overflow-hidden bg-[#FDF2F4] border border-[#F3C6D0] shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#A51438]"
                      >
                        <Image
                          src={primaryPhoto}
                          alt={`Installation photo for ${item.serialNumber}`}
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
                      <div className="w-20 h-20 rounded-xl bg-[#f5f5f7] border border-zinc-200 flex flex-col items-center justify-center text-slate-400 shrink-0 text-[10px] gap-1">
                        <CameraOff className="w-5 h-5" />
                        <span>No Photo</span>
                      </div>
                    )}

                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-sm font-bold text-slate-900 font-mono">
                          {item.serialNumber}
                        </p>
                        <span className="px-2 py-0.5 rounded-md bg-[#FDF2F4] border border-[#F3C6D0] text-[10.5px] font-mono font-bold text-zinc-900">
                          {item.modelCode}
                        </span>
                        {renderStatusBadge(statusKind)}
                      </div>

                      {showModelName && (
                        <p className="text-xs font-medium text-slate-700 truncate">
                          {item.modelName}
                        </p>
                      )}

                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600">
                        <span className="inline-flex items-center gap-1 font-semibold text-slate-800">
                          <User className="w-3.5 h-3.5 text-[#A51438]" />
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
                          <span className="text-[11px] text-slate-400">
                            Reviewed: {item.reviewedAt}
                          </span>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        {statusKind === 'rejected' ? (
                          <p className="text-[11.5px] font-mono font-bold text-rose-700">
                            -{formatPointsValue(awardedPoints)} Pts reversed · Serial released
                          </p>
                        ) : statusKind === 'pending' ? (
                          <p className="text-[11.5px] font-mono font-bold text-amber-700">
                            {formatPointsValue(awardedPoints)} Pts pending review
                          </p>
                        ) : (
                          <p className="text-[11.5px] font-mono font-bold text-emerald-700">
                            +{formatPointsValue(awardedPoints)} Pts awarded
                          </p>
                        )}
                      </div>

                      {statusKind === 'rejected' && rejectReason && (
                        <p className="text-[11px] text-rose-800 bg-rose-50 border border-rose-200 rounded-lg px-2.5 py-1 inline-block max-w-xl break-words">
                          <span className="font-bold">មូលហេតុ៖ </span>
                          <span>{rejectReason}</span>
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Right: Review Actions */}
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {primaryPhoto && (
                      <button
                        type="button"
                        onClick={() => {
                          setIsZoomed(false);
                          setInspectPhotoTab('reference');
                          setInspectItem(item);
                        }}
                        onDoubleClick={() => scrollMainViewToTop()}
                        className="touch-manipulation min-h-[36px] px-3 py-1.5 rounded-xl bg-[#FDF2F4] hover:bg-[#FCE7EC] border border-[#F3C6D0] text-zinc-900 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
                      >
                        <ZoomIn className="w-3.5 h-3.5 text-[#A51438]" />
                        <span>Inspect</span>
                      </button>
                    )}

                    {onUpdateInstallationStatus && statusKind !== 'approved' && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleApprove(item)}
                        onDoubleClick={() => scrollMainViewToTop()}
                        aria-label={`Approve ${item.serialNumber}`}
                        className="touch-manipulation min-h-[36px] px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors disabled:opacity-50"
                      >
                        {busyId === item.id ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <CheckCircle2 className="w-3.5 h-3.5" />
                        )}
                        <span>Approve</span>
                      </button>
                    )}

                    {onUpdateInstallationStatus && statusKind !== 'rejected' && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => openRejectModal(item)}
                        onDoubleClick={() => scrollMainViewToTop()}
                        aria-label={`Reject ${item.serialNumber}`}
                        className="touch-manipulation min-h-[36px] px-3 py-1.5 rounded-xl bg-[#A51438] hover:bg-[#8A0F2E] text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors disabled:opacity-50"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        <span>Reject</span>
                      </button>
                    )}

                    {onDeleteInstallation && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => openDeleteModal(item)}
                        onDoubleClick={() => scrollMainViewToTop()}
                        aria-label={`Delete record ${item.serialNumber}`}
                        className="touch-manipulation min-h-[36px] px-2.5 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700 text-xs font-semibold inline-flex items-center gap-1 transition-colors disabled:opacity-50"
                      >
                        {deletingId === item.id ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Trash2 className="w-3.5 h-3.5" />
                        )}
                        <span>Delete</span>
                      </button>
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
          (inspectItem.referenceImageUrl ||
            inspectItem.referencePhotoUrl ||
            inspectItem.serialPhotoUrl) && (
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
                aria-label="Inspect Installation Photo"
                className="w-full max-w-2xl rounded-2xl bg-white border border-zinc-200 overflow-hidden shadow-2xl flex flex-col max-h-[90vh]"
              >
                <div className="px-4 py-3 border-b border-zinc-200 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-sm font-bold text-slate-900 font-mono truncate">
                        {inspectItem.serialNumber} · {inspectItem.technicianName}
                      </p>
                      {renderStatusBadge(
                        getInstallationStatusKind(inspectItem.status)
                      )}
                    </div>
                    <p className="text-[11px] text-slate-500">
                      {inspectItem.modelCode} •{' '}
                      {formatPointsValue(getAwardedPoints(inspectItem))} Pts •
                      Submitted {inspectItem.installedAt}
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => setIsZoomed((prev) => !prev)}
                      onDoubleClick={() => scrollMainViewToTop()}
                      className="touch-manipulation min-h-[34px] px-2.5 py-1 rounded-lg bg-[#FDF2F4] border border-[#F3C6D0] text-xs font-bold text-zinc-900 inline-flex items-center gap-1"
                    >
                      {isZoomed ? (
                        <>
                          <ZoomOut className="w-3.5 h-3.5 text-[#A51438]" />
                          <span>1x</span>
                        </>
                      ) : (
                        <>
                          <ZoomIn className="w-3.5 h-3.5 text-[#A51438]" />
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

                {inspectItem.serialPhotoUrl &&
                  (inspectItem.referenceImageUrl ||
                    inspectItem.referencePhotoUrl) && (
                    <div className="px-4 py-2 bg-[#f5f5f7] border-b border-zinc-200 flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setIsZoomed(false);
                          setInspectPhotoTab('reference');
                        }}
                        className={`touch-manipulation px-3 py-1 rounded-lg text-xs font-bold transition-colors ${
                          inspectPhotoTab === 'reference'
                            ? 'bg-[#A51438] text-white'
                            : 'bg-white border border-zinc-200 text-slate-700'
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
                        className={`touch-manipulation px-3 py-1 rounded-lg text-xs font-bold transition-colors ${
                          inspectPhotoTab === 'serial'
                            ? 'bg-[#A51438] text-white'
                            : 'bg-white border border-zinc-200 text-slate-700'
                        }`}
                      >
                        Serial Sticker Photo
                      </button>
                    </div>
                  )}

                <div className="relative bg-slate-950 overflow-auto flex-1 min-h-[320px] max-h-[60vh] flex items-center justify-center">
                  <div
                    className={`relative transition-transform duration-200 ${
                      isZoomed
                        ? 'w-[180%] h-[560px] cursor-zoom-out'
                        : 'w-full h-[380px] cursor-zoom-in'
                    }`}
                    onClick={() => setIsZoomed((prev) => !prev)}
                  >
                    <Image
                      src={
                        inspectPhotoTab === 'serial' && inspectItem.serialPhotoUrl
                          ? inspectItem.serialPhotoUrl
                          : inspectItem.referenceImageUrl ||
                            inspectItem.referencePhotoUrl ||
                            inspectItem.serialPhotoUrl ||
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

                <div className="px-4 py-3 bg-[#f5f5f7] border-t border-zinc-200 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    {onUpdateInstallationStatus &&
                      getInstallationStatusKind(inspectItem.status) !==
                        'approved' && (
                        <button
                          type="button"
                          disabled={busyId === inspectItem.id}
                          onClick={() => void handleApprove(inspectItem)}
                          className="touch-manipulation min-h-[36px] px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-50"
                        >
                          {busyId === inspectItem.id ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <CheckCircle2 className="w-3.5 h-3.5" />
                          )}
                          <span>Approve</span>
                        </button>
                      )}
                    {onUpdateInstallationStatus &&
                      getInstallationStatusKind(inspectItem.status) !==
                        'rejected' && (
                        <button
                          type="button"
                          disabled={busyId === inspectItem.id}
                          onClick={() => openRejectModal(inspectItem)}
                          className="touch-manipulation min-h-[36px] px-3 py-1.5 rounded-xl bg-[#A51438] hover:bg-[#8A0F2E] text-white text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-50"
                        >
                          <XCircle className="w-3.5 h-3.5" />
                          <span>Reject</span>
                        </button>
                      )}
                  </div>

                  <div className="flex items-center gap-2">
                    {onDeleteInstallation && (
                      <button
                        type="button"
                        disabled={deletingId === inspectItem.id}
                        onClick={() => openDeleteModal(inspectItem)}
                        className="touch-manipulation min-h-[36px] px-3 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700 text-xs font-bold inline-flex items-center gap-1.5"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Delete</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setInspectItem(null)}
                      className="touch-manipulation min-h-[36px] px-3.5 py-1.5 rounded-xl bg-white hover:bg-slate-100 border border-zinc-200 text-slate-700 text-xs font-bold"
                    >
                      Close
                    </button>
                  </div>
                </div>
              </motion.div>
            </motion.div>
          )}
      </AnimatePresence>

      {/* Reject Reason Modal */}
      <AnimatePresence>
        {rejectTarget && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[60] bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4"
            onClick={() => busyId !== rejectTarget.id && setRejectTarget(null)}
          >
            <motion.form
              initial={{ opacity: 0, y: 12, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 12, scale: 0.97 }}
              onClick={(e) => e.stopPropagation()}
              onSubmit={handleConfirmReject}
              role="dialog"
              aria-modal="true"
              aria-label="Reject Installation Record"
              className="w-full max-w-md rounded-2xl bg-white border border-zinc-200 p-5 shadow-2xl space-y-4"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    បដិសេធកំណត់ត្រាដំឡើង (Reject Installation)
                  </h3>
                  <p className="text-xs text-slate-500 font-mono mt-0.5">
                    {rejectTarget.serialNumber} · {rejectTarget.modelCode} ·{' '}
                    {rejectTarget.technicianName}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={busyId === rejectTarget.id}
                  onClick={() => setRejectTarget(null)}
                  className="touch-manipulation p-1 rounded-lg text-slate-400 hover:text-slate-800"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="rounded-xl bg-[#FDF2F4] border border-[#F3C6D0] px-3 py-2.5 text-xs text-[#4A0B1B] leading-relaxed">
                {getInstallationStatusKind(rejectTarget.status) === 'approved' ? (
                  <>
                    ពិន្ទុ{' '}
                    <span className="font-mono font-bold">
                      -{formatPointsValue(getAwardedPoints(rejectTarget))} Pts
                    </span>{' '}
                    នឹងត្រូវដកពីគណនីជាងវិញ ហើយលេខស៊េរី{' '}
                    <span className="font-mono font-bold">
                      {rejectTarget.serialNumber}
                    </span>{' '}
                    នឹងត្រូវដោះលែងឱ្យអាចស្កេនឡើងវិញ។
                  </>
                ) : (
                  <>
                    លេខស៊េរី{' '}
                    <span className="font-mono font-bold">
                      {rejectTarget.serialNumber}
                    </span>{' '}
                    នឹងត្រូវដោះលែងឱ្យអាចស្កេនឡើងវិញ។
                  </>
                )}
              </div>

              <div className="space-y-2">
                <p className="text-[11px] font-semibold text-slate-600">
                  ជ្រើសរើសមូលហេតុរហ័ស៖
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {QUICK_REJECT_REASONS_KM.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => {
                        setRejectReasonInput(preset);
                        setRejectError(null);
                      }}
                      className={`px-2.5 py-1 rounded-lg border text-[11px] font-medium transition-colors ${
                        rejectReasonInput.trim() === preset
                          ? 'bg-[#A51438] border-[#A51438] text-white'
                          : 'bg-slate-50 border-zinc-200 text-slate-700 hover:bg-[#FDF2F4]'
                      }`}
                    >
                      {preset}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="reject-reason-textarea"
                  className="block text-xs font-semibold text-slate-700"
                >
                  មូលហេតុបដិសេធ (Khmer Rejection Reason) *
                </label>
                <textarea
                  id="reject-reason-textarea"
                  rows={3}
                  maxLength={500}
                  value={rejectReasonInput}
                  onChange={(e) => {
                    setRejectReasonInput(e.target.value);
                    if (rejectError) setRejectError(null);
                  }}
                  placeholder="ឧ. រូបភាពមិនត្រឹមត្រូវតាមម៉ូដែល"
                  className="w-full rounded-xl bg-slate-50 border border-slate-300 focus:bg-white focus:border-[#A51438] focus:outline-none px-3 py-2 text-xs text-slate-900 resize-none"
                />
                {rejectError && (
                  <p className="text-[11px] font-semibold text-rose-700">
                    {rejectError}
                  </p>
                )}
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  disabled={busyId === rejectTarget.id}
                  onClick={() => setRejectTarget(null)}
                  className="touch-manipulation min-h-[40px] px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-bold text-slate-700"
                >
                  បោះបង់
                </button>
                <button
                  type="submit"
                  disabled={busyId === rejectTarget.id}
                  className="touch-manipulation min-h-[40px] px-3 py-2 rounded-xl bg-[#A51438] hover:bg-[#8A0F2E] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 disabled:opacity-50"
                >
                  {busyId === rejectTarget.id && (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  )}
                  <span>Confirm Reject</span>
                </button>
              </div>
            </motion.form>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Safe Record Delete / Cleanup Modal */}
      <AnimatePresence>
        {deleteTarget && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[60] bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4"
            onClick={() => !deletingId && setDeleteTarget(null)}
          >
            <motion.form
              initial={{ opacity: 0, y: 12, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 12, scale: 0.97 }}
              onClick={(e) => e.stopPropagation()}
              onSubmit={handleConfirmDelete}
              className="w-full max-w-sm rounded-2xl bg-white border border-zinc-200 p-5 shadow-2xl space-y-4"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    លុបកំណត់ត្រាសាកល្បង / មិនត្រឹមត្រូវ (Delete Record)
                  </h3>
                  <p className="text-xs text-slate-500 font-mono mt-0.5">
                    {deleteTarget.serialNumber} • {deleteTarget.technicianName}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setDeleteTarget(null)}
                  className="touch-manipulation p-1 rounded-lg text-slate-400 hover:text-slate-800"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <p className="text-xs text-slate-600 leading-relaxed">
                កំណត់ត្រាស្កេនម៉ូដែល{' '}
                <span className="font-mono font-bold text-slate-900">
                  {deleteTarget.modelCode}
                </span>{' '}
                ({formatPointsValue(getAwardedPoints(deleteTarget))} Pts) នឹងត្រូវលុបចេញពីប្រវត្តិ។
              </p>

              <label className="flex items-start gap-2.5 rounded-xl bg-[#f5f5f7] border border-zinc-200 p-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={adjustBalanceAndSerial}
                  onChange={(e) => setAdjustBalanceAndSerial(e.target.checked)}
                  className="mt-0.5 rounded border-slate-300 text-[#A51438] focus:ring-[#A51438]"
                />
                <span className="text-xs text-slate-700 leading-snug">
                  ដកពិន្ទុ -{formatPointsValue(getAwardedPoints(deleteTarget))} Pts ពីជាងវិញ និងបើកលេខស៊េរី{' '}
                  <span className="font-mono font-bold">
                    {deleteTarget.serialNumber}
                  </span>{' '}
                  ឱ្យអាចស្កេនឡើងវិញ (Reverse points &amp; release serial)
                </span>
              </label>

              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  disabled={Boolean(deletingId)}
                  onClick={() => setDeleteTarget(null)}
                  className="touch-manipulation min-h-[40px] px-3 py-2 rounded-xl bg-[#FDF2F4] hover:bg-[#FCE7EC] border border-[#F3C6D0] text-xs font-bold text-zinc-900"
                >
                  បោះបង់
                </button>
                <button
                  type="submit"
                  disabled={Boolean(deletingId)}
                  className="touch-manipulation min-h-[40px] px-3 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 disabled:opacity-50"
                >
                  {deletingId === deleteTarget.id && (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  )}
                  <span>Confirm Delete</span>
                </button>
              </div>
            </motion.form>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
