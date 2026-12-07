'use client';

import { useMemo, useState } from 'react';
import {
  AlertCircle,
  Camera,
  CheckCircle2,
  ChevronDown,
  ScanBarcode,
  Sparkles,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { formatRacModelOptionLabel } from '@/lib/clubData';
import type { InstallationRecord, RacModel } from '@/types/club';

interface ScanTabProps {
  racModels: RacModel[];
  existingSerials: string[];
  onClaimSerial: (payload: {
    modelCode: string;
    modelName: string;
    serialNumber: string;
    basePoints: number;
    bonusPoints: number;
  }) => Promise<{
    success: boolean;
    error?: string;
    record?: InstallationRecord;
    newBalance?: number;
  }>;
  onTriggerNativeScanner: (
    prompt: string,
    onResult: (value: string) => void
  ) => boolean;
  onHapticImpact: (style?: 'light' | 'medium' | 'heavy') => void;
  onNavigateHome: () => void;
}

export default function ScanTab({
  racModels,
  existingSerials,
  onClaimSerial,
  onTriggerNativeScanner,
  onHapticImpact,
  onNavigateHome,
}: ScanTabProps) {
  const [selectedModelCode, setSelectedModelCode] = useState<string>(
    racModels[0]?.code ?? ''
  );
  const [serialNumber, setSerialNumber] = useState<string>('');
  const [isScanning, setIsScanning] = useState<boolean>(false);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [confirmedClaim, setConfirmedClaim] = useState<{
    record: InstallationRecord;
    newBalance: number;
  } | null>(null);

  const selectedModel: RacModel | undefined = useMemo(
    () =>
      racModels.find((m) => m.code === selectedModelCode) ?? racModels[0],
    [racModels, selectedModelCode]
  );

  const totalPreviewPoints = selectedModel
    ? selectedModel.basePoints + selectedModel.bonusPoints
    : 0;

  const isDuplicatePreview = useMemo(() => {
    const clean = serialNumber.trim().toUpperCase();
    if (!clean) return false;
    return existingSerials.some((s) => s.toUpperCase() === clean);
  }, [serialNumber, existingSerials]);

  const applyScannedValue = (rawValue: string) => {
    const cleaned = rawValue.trim().toUpperCase();
    setSerialNumber(cleaned);
    setErrorMessage(null);

    const matched = racModels.find(
      (model) =>
        cleaned.includes(model.serialPrefix) ||
        cleaned.includes(model.code.split('.')[0])
    );
    if (matched) {
      setSelectedModelCode(matched.code);
    }
  };

  const handleScanButtonClick = () => {
    onHapticImpact('medium');
    setErrorMessage(null);

    const openedNative = onTriggerNativeScanner(
      'ដាក់បាកូដលេខស៊េរីម៉ាស៊ីន LG ក្នុងប្រអប់ដើម្បីស្កេន',
      (scannedCode) => {
        applyScannedValue(scannedCode);
      }
    );

    if (openedNative) return;
    if (isScanning || !selectedModel) return;

    setIsScanning(true);
    window.setTimeout(() => {
      const targetModel = selectedModel;
      const randomSuffix = Math.floor(10000000 + Math.random() * 89999999);
      const generatedSerial = `${targetModel.serialPrefix || 'LG-RAC'}-${randomSuffix}`;
      setSelectedModelCode(targetModel.code);
      setSerialNumber(generatedSerial);
      setIsScanning(false);
      onHapticImpact('light');
    }, 650);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    if (!selectedModel) {
      setErrorMessage('មិនមានម៉ូដែលម៉ាស៊ីនត្រជាក់សម្រាប់ជ្រើសរើសទេ។');
      return;
    }

    const trimmed = serialNumber.trim().toUpperCase();
    if (!trimmed) {
      setErrorMessage('សូមបញ្ចូល ឬ ស្កេនលេខស៊េរីម៉ាស៊ីនត្រជាក់ជាមុនសិន (Serial required).');
      return;
    }

    setIsSubmitting(true);
    const result = await onClaimSerial({
      modelCode: selectedModel.code,
      modelName: `${selectedModel.series} ${selectedModel.capacity}`,
      serialNumber: trimmed,
      basePoints: selectedModel.basePoints,
      bonusPoints: selectedModel.bonusPoints,
    });
    setIsSubmitting(false);

    if (!result.success) {
      setErrorMessage(result.error ?? 'ការផ្ទៀងផ្ទាត់មិនបានជោគជ័យទេ។');
      return;
    }

    if (result.record) {
      setConfirmedClaim({
        record: result.record,
        newBalance: result.newBalance ?? 0,
      });
      setSerialNumber('');
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-[17px] font-bold text-white leading-snug">
          ស្កេនលេខស៊េរីម៉ាស៊ីន LG RAC
        </h2>
        <p className="mt-1 text-xs text-slate-400 leading-relaxed">
          Scan barcode on LG Indoor/Outdoor Unit box or nameplate
        </p>
      </div>

      {/* Camera Scanner Viewport */}
      <section
        aria-label="Barcode camera scanner viewport"
        className="rounded-2xl bg-[#070C17] border border-[#1E293B] p-4 space-y-4"
      >
        <div className="relative h-48 rounded-xl bg-[#0B1120] border border-slate-800/80 overflow-hidden flex flex-col items-center justify-center px-6 text-center">
          <span
            aria-hidden="true"
            className="absolute top-3.5 left-3.5 w-6 h-6 border-t-2 border-l-2 border-[#E11D48] rounded-tl-md"
          />
          <span
            aria-hidden="true"
            className="absolute top-3.5 right-3.5 w-6 h-6 border-t-2 border-r-2 border-[#E11D48] rounded-tr-md"
          />
          <span
            aria-hidden="true"
            className="absolute bottom-3.5 left-3.5 w-6 h-6 border-b-2 border-l-2 border-[#E11D48] rounded-bl-md"
          />
          <span
            aria-hidden="true"
            className="absolute bottom-3.5 right-3.5 w-6 h-6 border-b-2 border-r-2 border-[#E11D48] rounded-br-md"
          />

          <div
            aria-hidden="true"
            className={`pointer-events-none absolute inset-x-6 top-6 bottom-6 overflow-hidden transition-opacity duration-200 ${
              isScanning ? 'opacity-100' : 'opacity-40'
            }`}
          >
            <div className="h-full w-full relative">
              <div className="animate-scan-beam h-[2px] w-full bg-gradient-to-r from-transparent via-[#E11D48] to-transparent shadow-[0_0_12px_#E11D48]" />
            </div>
          </div>

          <div className="relative z-10 flex flex-col items-center">
            <div
              className={`w-12 h-12 rounded-2xl flex items-center justify-center border transition-colors ${
                isScanning
                  ? 'bg-[#E11D48]/20 border-[#E11D48]/60 text-[#E11D48]'
                  : 'bg-[#151E32] border-[#1E293B] text-slate-300'
              }`}
            >
              <Camera className="w-6 h-6" strokeWidth={1.8} />
            </div>
            <p className="mt-3 text-xs font-medium text-slate-200 max-w-[230px] leading-relaxed">
              {isScanning
                ? 'កំពុងស្កេនលេខស៊េរីបាកូដ...'
                : 'ដាក់បាកូដក្នុងប្រអប់ដើម្បីស្កេនស្វ័យប្រវត្តិ'}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={handleScanButtonClick}
          disabled={isScanning || racModels.length === 0}
          className="w-full min-h-[46px] px-4 py-2.5 rounded-xl bg-[#151E32] hover:bg-[#1B2640] border border-[#E11D48]/45 text-rose-100 text-xs font-semibold flex items-center justify-center gap-2 active:scale-[0.98] transition-all disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E11D48]"
        >
          <ScanBarcode className="w-4 h-4 text-[#E11D48] shrink-0" />
          <span>
            {isScanning
              ? 'កំពុងស្កេន... (Scanning Barcode)'
              : 'ស្កេនគំរូ (Simulate Barcode Scan)'}
          </span>
        </button>
      </section>

      {/* Manual Entry Form */}
      <form
        onSubmit={handleSubmit}
        className="rounded-2xl bg-[#151E32] border border-[#1E293B] p-4 space-y-4"
      >
        <div className="space-y-1.5">
          <label
            htmlFor="rac-model-select"
            className="block text-xs font-semibold text-slate-200"
          >
            ១. ជ្រើសរើសម៉ូដែលម៉ាស៊ីនត្រជាក់ (Select RAC Model) *
          </label>
          <div className="relative">
            <select
              id="rac-model-select"
              value={selectedModel?.code ?? ''}
              onChange={(e) => {
                setSelectedModelCode(e.target.value);
                setErrorMessage(null);
              }}
              className="w-full min-h-[48px] appearance-none rounded-xl bg-[#0B1120] border border-[#1E293B] focus:border-[#E11D48] focus:outline-none focus:ring-1 focus:ring-[#E11D48] pl-3.5 pr-10 py-2.5 text-xs font-medium text-white transition-colors"
            >
              {racModels.map((model) => (
                <option
                  key={model.id}
                  value={model.code}
                  className="bg-[#0B1120] text-white"
                >
                  {formatRacModelOptionLabel(model)}
                </option>
              ))}
            </select>
            <ChevronDown
              aria-hidden="true"
              className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400"
            />
          </div>

          {selectedModel && (
            <div className="flex items-center justify-between text-[11px] pt-0.5">
              <span className="text-slate-400">
                {selectedModel.bonusPoints > 0
                  ? `ពិន្ទុគោល ${selectedModel.basePoints} + បន្ថែម ${selectedModel.bonusPoints} Pts`
                  : 'ពិន្ទុស្តង់ដារប្រចាំម៉ូដែល'}
              </span>
              <span className="font-mono font-bold text-[#FBBF24] tabular-nums">
                +{totalPreviewPoints} Pts
              </span>
            </div>
          )}
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="serial-number-input"
            className="block text-xs font-semibold text-slate-200"
          >
            ២. លេខស៊េរី (Serial Number) *
          </label>
          <div className="relative flex items-center">
            <input
              id="serial-number-input"
              type="text"
              value={serialNumber}
              onChange={(e) => {
                setSerialNumber(e.target.value.toUpperCase());
                setErrorMessage(null);
              }}
              placeholder="LG-VM092C8-20278891"
              autoComplete="off"
              spellCheck={false}
              className={`w-full min-h-[48px] rounded-xl bg-[#0B1120] border pl-3.5 pr-11 py-2.5 text-sm font-mono uppercase tracking-wide text-white placeholder:text-slate-500 focus:outline-none focus:ring-1 transition-colors ${
                errorMessage || isDuplicatePreview
                  ? 'border-[#E11D48] focus:border-[#E11D48] focus:ring-[#E11D48]'
                  : 'border-[#1E293B] focus:border-[#E11D48] focus:ring-[#E11D48]'
              }`}
            />
            {serialNumber && (
              <button
                type="button"
                onClick={() => {
                  setSerialNumber('');
                  setErrorMessage(null);
                }}
                aria-label="Clear serial number"
                className="absolute right-1 min-w-[40px] min-h-[40px] flex items-center justify-center text-slate-400 hover:text-white transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        {(errorMessage || isDuplicatePreview) && (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-xl bg-[#2B121B] border border-[#E11D48]/50 px-3 py-2.5 text-xs text-rose-200"
          >
            <AlertCircle className="w-4 h-4 text-[#E11D48] shrink-0 mt-0.5" />
            <span className="leading-relaxed">
              {errorMessage ??
                'លេខស៊េរីនេះមាននៅក្នុងប្រព័ន្ធរួចហើយ (Duplicate serial detected).'}
            </span>
          </div>
        )}

        <button
          type="submit"
          disabled={
            isSubmitting ||
            !serialNumber.trim() ||
            isDuplicatePreview ||
            !selectedModel
          }
          className="w-full min-h-[50px] px-4 py-3 rounded-xl bg-gradient-to-r from-[#A50034] to-[#E11D48] hover:brightness-110 active:scale-[0.98] transition-all text-white font-bold text-sm flex items-center justify-center gap-2 shadow-lg shadow-[#A50034]/25 disabled:opacity-45 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-offset-[#151E32] focus-visible:ring-[#E11D48]"
        >
          <span>
            {isSubmitting
              ? 'កំពុងផ្ទៀងផ្ទាត់...'
              : `បញ្ជាក់ និង ទទួល +${totalPreviewPoints} Pts (Claim Points)`}
          </span>
        </button>
      </form>

      {/* Claim Confirmation Modal */}
      <AnimatePresence>
        {confirmedClaim && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-end sm:items-center justify-center p-4"
            onClick={() => setConfirmedClaim(null)}
          >
            <motion.div
              initial={{ opacity: 0, y: 24, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 16, scale: 0.96 }}
              transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
              onClick={(e) => e.stopPropagation()}
              role="dialog"
              aria-modal="true"
              aria-labelledby="claim-success-title"
              className="w-full max-w-sm rounded-3xl bg-[#151E32] border border-[#1E293B] p-5 shadow-2xl space-y-4"
            >
              <div className="flex flex-col items-center text-center">
                <div className="w-14 h-14 rounded-2xl bg-[#10B981]/15 border border-[#10B981]/40 flex items-center justify-center">
                  <CheckCircle2 className="w-8 h-8 text-[#10B981]" />
                </div>
                <h3
                  id="claim-success-title"
                  className="mt-3 text-lg font-bold text-white"
                >
                  ផ្ទៀងផ្ទាត់ជោគជ័យ!
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Serial Verified &amp; Points Added
                </p>
              </div>

              <div className="rounded-2xl bg-[#0B1120] border border-[#1E293B] p-3.5 space-y-2.5 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-400">ម៉ូដែល (Model)</span>
                  <span className="font-mono font-semibold text-white">
                    {confirmedClaim.record.modelCode}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-400">លេខស៊េរី (Serial)</span>
                  <span className="font-mono text-slate-200">
                    {confirmedClaim.record.serialNumber}
                  </span>
                </div>
                <div className="border-t border-[#1E293B] pt-2.5 flex items-center justify-between gap-2">
                  <span className="text-slate-400 inline-flex items-center gap-1">
                    <Sparkles className="w-3.5 h-3.5 text-[#FBBF24]" />
                    <span>ពិន្ទុទទួលបាន</span>
                  </span>
                  <span className="font-mono text-base font-bold text-[#FBBF24] tabular-nums">
                    +{confirmedClaim.record.totalPoints} Pts
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2 text-[11px] text-slate-400">
                  <span>ពិន្ទុសរុបបច្ចុប្បន្ន (New Balance)</span>
                  <span className="font-mono font-semibold text-emerald-400 tabular-nums">
                    {confirmedClaim.newBalance.toLocaleString('en-US')} Pts
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => setConfirmedClaim(null)}
                  className="min-h-[44px] px-3 py-2.5 rounded-xl bg-[#0B1120] border border-[#1E293B] text-slate-200 text-xs font-semibold hover:bg-slate-800 transition-colors"
                >
                  ស្កេនបន្ថែម
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setConfirmedClaim(null);
                    onNavigateHome();
                  }}
                  className="min-h-[44px] px-3 py-2.5 rounded-xl bg-[#E11D48] text-white text-xs font-semibold hover:brightness-110 transition-all"
                >
                  ទៅទំព័រដើម
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
