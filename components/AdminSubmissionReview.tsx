'use client';

import { useMemo, useState } from 'react';
import Image from 'next/image';
import {
  Camera,
  CameraOff,
  CheckCircle2,
  Loader2,
  Phone,
  Search,
  ShieldCheck,
  Trash2,
  User,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { formatPointsValue, parsePointsValue, sumPointsValue } from '@/lib/pointsUtils';
import { scrollMainViewToTop } from '@/lib/scrollUtils';
import type { MutationResult } from '@/lib/supabaseClient';
import type {
  InstallationRecord,
  TechnicianProfile,
} from '@/types/club';

type AuditFilterTab = 'all' | 'verified' | 'with_photo' | 'missing_photo';

interface AdminSubmissionReviewProps {
  installations: InstallationRecord[];
  technicians: TechnicianProfile[];
  onDeleteInstallation?: (
    installationId: string,
    adjustBalanceAndSerial?: boolean
  ) => Promise<MutationResult>;
}

function getCreditedPoints(item: InstallationRecord): number {
  if (item.status === 'rejected') return 0;

  const combined = sumPointsValue(item.basePoints, item.bonusPoints);
  const rawTotal = parsePointsValue(item.totalPoints, 0);
  if (rawTotal > 0) return rawTotal;

  const rawPending =
    item.pendingPoints !== undefined && Number.isFinite(Number(item.pendingPoints))
      ? parsePointsValue(item.pendingPoints, combined)
      : combined;

  return rawPending > 0 || combined === 0 ? rawPending : combined;
}

export default function AdminSubmissionReview({
  installations,
  technicians,
  onDeleteInstallation,
}: AdminSubmissionReviewProps) {
  const [filterTab, setFilterTab] = useState<AuditFilterTab>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [deletingId, setDeletingId] = useState<string | null>(null);

  // Full-Size Image Inspection Modal State
  const [inspectItem, setInspectItem] = useState<InstallationRecord | null>(
    null
  );
  const [inspectPhotoTab, setInspectPhotoTab] = useState<'reference' | 'serial'>(
    'reference'
  );
  const [isZoomed, setIsZoomed] = useState<boolean>(false);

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

  // Only show active/submitted records in the verified audit log (filter out legacy rejected if any, or show all non-rejected as verified)
  const auditSubmissions = useMemo(
    () => installations.filter((item) => item.status !== 'rejected'),
    [installations]
  );

  const counts = useMemo(() => {
    let verified = 0;
    let withPhoto = 0;
    let missingPhoto = 0;

    for (const item of auditSubmissions) {
      verified += 1;
      if (item.referenceImageUrl || item.referencePhotoUrl) {
        withPhoto += 1;
      } else {
        missingPhoto += 1;
      }
    }

    return {
      all: auditSubmissions.length,
      verified,
      withPhoto,
      missingPhoto,
    };
  }, [auditSubmissions]);

  const filteredSubmissions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return auditSubmissions.filter((item) => {
      const hasPhoto = Boolean(
        item.referenceImageUrl || item.referencePhotoUrl
      );
      if (filterTab === 'with_photo' && !hasPhoto) return false;
      if (filterTab === 'missing_photo' && hasPhoto) return false;

      if (!q) return true;
      const tech = technicianById.get(item.technicianId);
      return (
        item.serialNumber.toLowerCase().includes(q) ||
        item.technicianName.toLowerCase().includes(q) ||
        item.modelCode.toLowerCase().includes(q) ||
        (item.modelName?.toLowerCase().includes(q) ?? false) ||
        (tech?.phone.toLowerCase().includes(q) ?? false)
      );
    });
  }, [auditSubmissions, filterTab, searchQuery, technicianById]);

  const openDeleteModal = (item: InstallationRecord) => {
    setDeleteTarget(item);
    setAdjustBalanceAndSerial(true);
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

    const creditedPts = getCreditedPoints(deleteTarget);
    setActionAlert({
      type: 'success',
      message: adjustBalanceAndSerial
        ? `បានលុបកំណត់ត្រា ${deleteTarget.serialNumber} ដក -${formatPointsValue(creditedPts)} pts វិញ និងដោះលែងលេខស៊េរីរួចរាល់។`
        : `បានលុបកំណត់ត្រា ${deleteTarget.serialNumber} ចេញពីប្រវត្តិរួចរាល់។`,
    });

    if (inspectItem?.id === deleteTarget.id) {
      setInspectItem(null);
    }
    setDeleteTarget(null);
  };

  const FILTER_TABS: { id: AuditFilterTab; label: string; count: number }[] = [
    { id: 'all', label: 'All Verified', count: counts.all },
    { id: 'with_photo', label: 'With Photo', count: counts.withPhoto },
    ...(counts.missingPhoto > 0
      ? [
          {
            id: 'missing_photo' as const,
            label: 'No Photo',
            count: counts.missingPhoto,
          },
        ]
      : []),
  ];

  return (
    <div className="space-y-5">
      <section className="rounded-2xl bg-white border border-[#d5e0ec] shadow-sm p-5 sm:p-6 space-y-4">
        {/* Header & Search */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#e2e8f0] pb-4">
          <div className="flex items-start gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-center shrink-0 mt-0.5">
              <ShieldCheck className="w-5 h-5 text-emerald-700" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900">
                ផ្ទៀងផ្ទាត់រូបភាព &amp; ប្រវត្តិផ្តល់ពិន្ទុ (Photo Proof Audit)
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                ពិន្ទុត្រូវបានបញ្ចូលជូនជាងដោយស្វ័យប្រវត្តិភ្លាមៗពេលស្កេន និងថតរូបយោង — ពិនិត្យរូបភាព និងសម្អាតទិន្នន័យសាកល្បងនៅទីនេះ
              </p>
            </div>
          </div>

          <div className="relative w-full sm:w-64">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="ស្វែងរក Serial, ម៉ូដែល, ជាង, ទូរស័ព្ទ..."
              className="w-full min-h-[38px] rounded-xl bg-slate-50 border border-slate-300 focus:bg-white focus:border-[#2b5278] focus:outline-none pl-8 pr-3 py-1.5 text-xs text-slate-900"
            />
          </div>
        </div>

        {/* Filter Tabs */}
        <div className="flex flex-wrap items-center justify-between gap-2">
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

          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-[11px] font-semibold text-emerald-700">
            <CheckCircle2 className="w-3.5 h-3.5" />
            <span>Instant Auto-Credit Enabled</span>
          </span>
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

        {/* Verified Audit History List */}
        {filteredSubmissions.length === 0 ? (
          <div className="py-10 text-center text-xs text-slate-500 border border-dashed border-[#d5e0ec] rounded-2xl bg-[#f4f7fa] space-y-1.5">
            <Camera className="w-6 h-6 text-slate-400 mx-auto" />
            <p className="font-semibold text-slate-700">
              មិនមានកំណត់ត្រាស្កេន &amp; រូបភាពយោងនៅក្នុងប្រភេទនេះទេ។
            </p>
          </div>
        ) : (
          <div className="divide-y divide-[#e2e8f0]">
            {filteredSubmissions.map((item) => {
              const tech = technicianById.get(item.technicianId);
              const isBusy = deletingId === item.id;
              const pointsValue = getCreditedPoints(item);
              const primaryPhoto =
                item.referenceImageUrl || item.referencePhotoUrl;

              return (
                <div
                  key={item.id}
                  className="py-4 first:pt-2 last:pb-1 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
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
                    )}

                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-sm font-bold text-slate-900 font-mono">
                          {item.serialNumber}
                        </p>
                        <span className="px-2 py-0.5 rounded-md bg-[#e8eff5] border border-[#b8c7d9] text-[10.5px] font-mono font-bold text-[#1e293b]">
                          {item.modelCode}
                        </span>
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 border border-emerald-200 text-[10.5px] font-bold text-emerald-700">
                          <CheckCircle2 className="w-3 h-3" />
                          <span>Auto-Credited / Verified</span>
                        </span>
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
                      </div>

                      <p className="text-[11.5px] font-mono font-bold text-emerald-700">
                        +{formatPointsValue(pointsValue)} pts credited automatically
                      </p>
                    </div>
                  </div>

                  {/* Right: Audit Actions */}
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
                        className="touch-manipulation min-h-[36px] px-3 py-1.5 rounded-xl bg-[#e8eff5] hover:bg-[#dce6f0] border border-[#b8c7d9] text-[#1e293b] text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
                      >
                        <ZoomIn className="w-3.5 h-3.5 text-[#2b5278]" />
                        <span>Inspect Photo</span>
                      </button>
                    )}

                    {onDeleteInstallation && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => openDeleteModal(item)}
                        onDoubleClick={() => scrollMainViewToTop()}
                        aria-label={`Delete record ${item.serialNumber}`}
                        className="touch-manipulation min-h-[36px] px-3 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors disabled:opacity-50"
                      >
                        {isBusy ? (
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
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-sm font-bold text-slate-900 font-mono truncate">
                        {inspectItem.serialNumber} · {inspectItem.technicianName}
                      </p>
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 border border-emerald-200 text-[10px] font-bold text-emerald-700">
                        <CheckCircle2 className="w-3 h-3" />
                        <span>+{formatPointsValue(getCreditedPoints(inspectItem))} pts</span>
                      </span>
                    </div>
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

                <div className="px-4 py-3 bg-[#f4f7fa] border-t border-[#e2e8f0] flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold text-emerald-700 inline-flex items-center gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>
                      Auto-Credited / Verified (+{formatPointsValue(getCreditedPoints(inspectItem))} pts)
                    </span>
                  </span>

                  <div className="flex items-center gap-2">
                    {onDeleteInstallation && (
                      <button
                        type="button"
                        disabled={deletingId === inspectItem.id}
                        onClick={() => openDeleteModal(inspectItem)}
                        onDoubleClick={() => scrollMainViewToTop()}
                        className="touch-manipulation min-h-[36px] px-3 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700 text-xs font-bold inline-flex items-center gap-1.5"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Delete Record</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setInspectItem(null)}
                      onDoubleClick={() => scrollMainViewToTop()}
                      className="touch-manipulation min-h-[36px] px-3.5 py-1.5 rounded-xl bg-white hover:bg-slate-100 border border-[#d5e0ec] text-slate-700 text-xs font-bold"
                    >
                      Close
                    </button>
                  </div>
                </div>
              </motion.div>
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
            className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4"
            onClick={() => !deletingId && setDeleteTarget(null)}
          >
            <motion.form
              initial={{ opacity: 0, y: 12, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 12, scale: 0.97 }}
              onClick={(e) => e.stopPropagation()}
              onSubmit={handleConfirmDelete}
              className="w-full max-w-sm rounded-2xl bg-white border border-[#d5e0ec] p-5 shadow-2xl space-y-4"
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
                  onDoubleClick={() => scrollMainViewToTop()}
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
                (+{formatPointsValue(getCreditedPoints(deleteTarget))} pts) នឹងត្រូវលុបចេញពីប្រវត្តិ។
              </p>

              <label className="flex items-start gap-2.5 rounded-xl bg-[#f4f7fa] border border-[#d5e0ec] p-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={adjustBalanceAndSerial}
                  onChange={(e) => setAdjustBalanceAndSerial(e.target.checked)}
                  className="mt-0.5 rounded border-slate-300 text-[#2b5278] focus:ring-[#2b5278]"
                />
                <span className="text-xs text-slate-700 leading-snug">
                  ដកពិន្ទុ -{formatPointsValue(getCreditedPoints(deleteTarget))} pts ពីជាងវិញ និងបើកលេខស៊េរី{' '}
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
                  onDoubleClick={() => scrollMainViewToTop()}
                  className="touch-manipulation min-h-[40px] px-3 py-2 rounded-xl bg-[#e8eff5] hover:bg-[#dce6f0] border border-[#b8c7d9] text-xs font-bold text-[#1e293b]"
                >
                  បោះបង់
                </button>
                <button
                  type="submit"
                  disabled={Boolean(deletingId)}
                  onDoubleClick={() => scrollMainViewToTop()}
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
