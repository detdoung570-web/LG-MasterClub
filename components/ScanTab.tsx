'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Camera,
  CameraOff,
  CheckCircle2,
  ChevronDown,
  ImageUp,
  Loader2,
  ScanBarcode,
  Sparkles,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import type { Html5Qrcode } from 'html5-qrcode';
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

const READER_ELEMENT_ID = 'lg-qr-reader';
const PHOTO_READER_ELEMENT_ID = 'lg-photo-qr-reader';
const AUTO_SELECT_VALUE = '__AUTO__';

/**
 * Extract clean Serial Number from raw barcode / QR / OCR text
 * Example: "S/N: 408KTHK00141" or "408KTHK00141" -> "408KTHK00141"
 */
function extractSerialNumber(rawValue: string): string {
  const upper = rawValue.trim().toUpperCase();
  if (!upper) return '';

  const labeledMatch = upper.match(
    /(?:S\/N|SN|SERIAL(?:\s*NO)?|SER)\s*[:#=-]?\s*([A-Z0-9-]{6,30})/i
  );
  if (labeledMatch?.[1]) {
    return labeledMatch[1].trim();
  }

  const parts = upper
    .split(/[\r\n,|;]+/)
    .map((p) => p.trim())
    .filter(Boolean);

  for (const part of parts) {
    const tokenMatch = part.match(
      /\b([0-9]{2,3}[A-Z]{2,6}[A-Z0-9-]{4,20}|LG-[A-Z0-9-]{5,24}|[A-Z0-9-]{8,26})\b/
    );
    if (tokenMatch?.[1]) {
      return tokenMatch[1];
    }
  }

  return upper.replace(/\s+/g, '');
}

/**
 * Grab a still frame from an active <video> element (or a canvas container)
 * so we can run OCR on it when no barcode was found.
 */
function captureFrameFromVideoElement(
  container: HTMLElement
): { dataUrl: string; blob: Blob } | null {
  const video = container.querySelector('video');
  if (!video || !video.videoWidth || !video.videoHeight) return null;

  const canvas = document.createElement('canvas');
  canvas.width = video.videoWidth;
  canvas.height = video.videoHeight;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
  const dataUrl = canvas.toDataURL('image/jpeg', 0.9);

  // Convert dataURL to Blob synchronously-ish
  const byteString = atob(dataUrl.split(',')[1]);
  const mimeString = dataUrl.split(',')[0].split(':')[1].split(';')[0];
  const ab = new ArrayBuffer(byteString.length);
  const ia = new Uint8Array(ab);
  for (let i = 0; i < byteString.length; i++) {
    ia[i] = byteString.charCodeAt(i);
  }
  const blob = new Blob([ab], { type: mimeString });

  return { dataUrl, blob };
}

export default function ScanTab({
  racModels,
  existingSerials,
  onClaimSerial,
  onTriggerNativeScanner,
  onHapticImpact,
  onNavigateHome,
}: ScanTabProps) {
  const [selectedModelCode, setSelectedModelCode] =
    useState<string>(AUTO_SELECT_VALUE);
  const [serialNumber, setSerialNumber] = useState<string>('');
  const [isCameraActive, setIsCameraActive] = useState<boolean>(false);
  const [isStartingCamera, setIsStartingCamera] = useState<boolean>(false);
  const [isScanningPhoto, setIsScanningPhoto] = useState<boolean>(false);
  const [isOcrScanning, setIsOcrScanning] = useState<boolean>(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [scanSuccessNote, setScanSuccessNote] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [confirmedClaim, setConfirmedClaim] = useState<{
    record: InstallationRecord;
    newBalance: number;
  } | null>(null);

  const html5QrRef = useRef<Html5Qrcode | null>(null);
  const photoScannerRef = useRef<Html5Qrcode | null>(null);
  const photoFileInputRef = useRef<HTMLInputElement | null>(null);
  const serialInputRef = useRef<HTMLInputElement | null>(null);
  const isMountedRef = useRef<boolean>(true);
  const hasDecodedRef = useRef<boolean>(false);
  const ocrTimerRef = useRef<number | null>(null);
  const ocrWorkerRef = useRef<Awaited<
    ReturnType<typeof import('tesseract.js')['createWorker']>
  > | null>(null);

  const isAutoMode = selectedModelCode === AUTO_SELECT_VALUE;

  const autoMatchedModel: RacModel | undefined = useMemo(() => {
    const cleanSerial = serialNumber.trim().toUpperCase();
    if (!cleanSerial || racModels.length === 0) return undefined;

    return racModels.find((model) => {
      const prefix = model.serialPrefix.trim().toUpperCase();
      const code = model.code.trim().toUpperCase();
      const codeRoot = code.split('.')[0]?.trim().toUpperCase();

      const matchesPrefix =
        prefix.length >= 3 &&
        (cleanSerial.startsWith(prefix) || cleanSerial.includes(prefix));
      const matchesCode =
        code.length >= 3 &&
        (cleanSerial.includes(code) ||
          (codeRoot && codeRoot.length >= 3 && cleanSerial.includes(codeRoot)));

      return matchesPrefix || matchesCode;
    });
  }, [serialNumber, racModels]);

  const selectedModel: RacModel | undefined = useMemo(() => {
    if (isAutoMode) {
      return autoMatchedModel ?? racModels[0];
    }
    return racModels.find((m) => m.code === selectedModelCode) ?? racModels[0];
  }, [isAutoMode, autoMatchedModel, racModels, selectedModelCode]);

  const totalPreviewPoints = selectedModel
    ? selectedModel.basePoints + selectedModel.bonusPoints
    : 0;

  const isDuplicatePreview = useMemo(() => {
    const clean = serialNumber.trim().toUpperCase();
    if (!clean) return false;
    return existingSerials.some((s) => s.toUpperCase() === clean);
  }, [serialNumber, existingSerials]);

  const clearOcrTimer = useCallback(() => {
    if (ocrTimerRef.current !== null) {
      window.clearInterval(ocrTimerRef.current);
      ocrTimerRef.current = null;
    }
  }, []);

  const stopCameraScanner = useCallback(async () => {
    clearOcrTimer();
    const instance = html5QrRef.current;
    html5QrRef.current = null;
    if (instance) {
      try {
        if (instance.isScanning) {
          await instance.stop();
        }
      } catch {
        // Ignore already-stopped scanner errors
      }
      try {
        instance.clear();
      } catch {
        // Ignore clear errors if DOM already unmounted
      }
    }
    if (isMountedRef.current) {
      setIsCameraActive(false);
      setIsStartingCamera(false);
      setIsOcrScanning(false);
    }
  }, [clearOcrTimer]);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      void stopCameraScanner();
      if (photoScannerRef.current) {
        try {
          photoScannerRef.current.clear();
        } catch {
          // Ignore cleanup error
        }
      }
      if (ocrWorkerRef.current) {
        void ocrWorkerRef.current.terminate().catch(() => {});
        ocrWorkerRef.current = null;
      }
    };
  }, [stopCameraScanner]);

  const applyScannedValue = useCallback(
    (rawValue: string) => {
      const parsedSerial = extractSerialNumber(rawValue);
      const upperRaw = rawValue.trim().toUpperCase();
      setSerialNumber(parsedSerial);
      setErrorMessage(null);
      setCameraError(null);
      setScanSuccessNote(
        parsedSerial === upperRaw
          ? `បានស្កេនជោគជ័យ: ${parsedSerial}`
          : `បានស្កេន Serial: ${parsedSerial} (ពីកូដ: ${upperRaw})`
      );

      if (!isAutoMode) {
        const matched = racModels.find(
          (model) =>
            upperRaw.includes(model.serialPrefix.toUpperCase()) ||
            upperRaw.includes(model.code.toUpperCase()) ||
            upperRaw.includes(model.code.split('.')[0].toUpperCase())
        );
        if (matched) {
          setSelectedModelCode(matched.code);
        }
      }
    },
    [racModels, isAutoMode]
  );

  // Lazily create a shared OCR worker (english-only is enough for serials).
  const getOcrWorker = useCallback(async () => {
    if (ocrWorkerRef.current) return ocrWorkerRef.current;
    const { createWorker } = await import('tesseract.js');
    const worker = await createWorker('eng');
    ocrWorkerRef.current = worker;
    return worker;
  }, []);

  const runOcrOnBlob = useCallback(
    async (blob: Blob): Promise<string> => {
      const worker = await getOcrWorker();
      const {
        data: { text },
      } = await worker.recognize(blob);
      return extractSerialNumber(text);
    },
    [getOcrWorker]
  );

  /**
   * Periodic OCR on live camera frames. Runs every ~2.5s while camera is
   * active AND no barcode has been decoded yet. If a plausible serial is
   * found in the OCR text, we auto-apply it and stop the camera.
   */
  const startCameraOcrPolling = useCallback(() => {
    clearOcrTimer();
    ocrTimerRef.current = window.setInterval(async () => {
      if (!isMountedRef.current) {
        clearOcrTimer();
        return;
      }
      if (hasDecodedRef.current) {
        clearOcrTimer();
        return;
      }
      const container = document.getElementById(READER_ELEMENT_ID);
      if (!container) return;

      const frame = captureFrameFromVideoElement(container);
      if (!frame) return;

      try {
        if (isMountedRef.current) setIsOcrScanning(true);
        const serial = await runOcrOnBlob(frame.blob);
        if (!isMountedRef.current) return;
        setIsOcrScanning(false);

        if (
          !hasDecodedRef.current &&
          serial &&
          serial.length >= 8 &&
          /[0-9]/.test(serial) &&
          /[A-Z]/.test(serial)
        ) {
          hasDecodedRef.current = true;
          applyScannedValue(serial);
          onHapticImpact('light');
          void stopCameraScanner();
        }
      } catch {
        if (isMountedRef.current) setIsOcrScanning(false);
      }
    }, 2500);
  }, [applyScannedValue, clearOcrTimer, onHapticImpact, runOcrOnBlob, stopCameraScanner]);

  const handleOpenCameraScan = async () => {
    onHapticImpact('medium');
    setErrorMessage(null);
    setCameraError(null);
    setScanSuccessNote(null);

    if (isCameraActive || isStartingCamera) {
      await stopCameraScanner();
      return;
    }

    const openedNative = onTriggerNativeScanner(
      'ដាក់ Barcode, QR Code ឬ អក្សរលេខស៊េរីម៉ាស៊ីន LG (ឧ. 408KTHK00141) ក្នុងប្រអប់ដើម្បីស្កេន',
      (scannedCode) => {
        applyScannedValue(scannedCode);
        onHapticImpact('light');
      }
    );

    if (openedNative) {
      return;
    }

    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices?.getUserMedia
    ) {
      setCameraError(
        'កម្មវិធីរុករកនេះមិនគាំទ្រការបើកកាមេរ៉ាផ្ទាល់ទេ — សូមប្រើ «ស្កេនពីរូបភាព» ឬ បញ្ចូលលេខស៊េរីដោយដៃ។'
      );
      return;
    }

    setIsStartingCamera(true);
    hasDecodedRef.current = false;

    try {
      const { Html5Qrcode, Html5QrcodeSupportedFormats } = await import(
        'html5-qrcode'
      );

      if (!isMountedRef.current) return;

      const scanner = new Html5Qrcode(READER_ELEMENT_ID, {
        verbose: false,
        experimentalFeatures: {
          useBarCodeDetectorIfSupported: true,
        },
        formatsToSupport: [
          Html5QrcodeSupportedFormats.CODE_128,
          Html5QrcodeSupportedFormats.CODE_39,
          Html5QrcodeSupportedFormats.CODE_93,
          Html5QrcodeSupportedFormats.QR_CODE,
          Html5QrcodeSupportedFormats.DATA_MATRIX,
          Html5QrcodeSupportedFormats.EAN_13,
          Html5QrcodeSupportedFormats.EAN_8,
          Html5QrcodeSupportedFormats.UPC_A,
          Html5QrcodeSupportedFormats.UPC_E,
          Html5QrcodeSupportedFormats.ITF,
          Html5QrcodeSupportedFormats.CODABAR,
        ],
      });

      html5QrRef.current = scanner;

      await scanner.start(
        { facingMode: 'environment' },
        {
          fps: 12,
          qrbox: (viewfinderWidth: number, viewfinderHeight: number) => {
            const width = Math.min(
              310,
              Math.max(190, Math.floor(viewfinderWidth * 0.88))
            );
            const height = Math.min(
              155,
              Math.max(95, Math.floor(viewfinderHeight * 0.62))
            );
            return { width, height };
          },
          aspectRatio: 1.5,
        },
        (decodedText: string) => {
          if (hasDecodedRef.current) return;
          hasDecodedRef.current = true;
          applyScannedValue(decodedText);
          onHapticImpact('light');
          void stopCameraScanner();
        },
        () => {
          // Per-frame no-barcode-found callback — OCR polling handles text
        }
      );

      if (isMountedRef.current) {
        setIsCameraActive(true);
        setIsStartingCamera(false);
        // Start OCR polling only after camera is live, and only if we didn't
        // already decode a barcode during start.
        if (!hasDecodedRef.current) {
          startCameraOcrPolling();
        }
      }
    } catch (err: unknown) {
      await stopCameraScanner();
      if (!isMountedRef.current) return;

      const errName =
        err instanceof Error ? err.name : typeof err === 'string' ? err : '';
      const errMsg =
        err instanceof Error ? err.message : String(err ?? '');

      if (
        errName === 'NotAllowedError' ||
        errName === 'PermissionDeniedError' ||
        errMsg.toLowerCase().includes('permission')
      ) {
        setCameraError(
          'សិទ្ធិប្រើកាមេរ៉ាត្រូវបានបដិសេធ — សូមអនុញ្ញាតកាមេរ៉ាក្នុង Browser ឬ ប្រើប៊ូតុង «ស្កេនពីរូបភាព» ខាងក្រោម។'
        );
      } else if (
        errName === 'NotFoundError' ||
        errMsg.toLowerCase().includes('not found') ||
        errMsg.toLowerCase().includes('no camera')
      ) {
        setCameraError(
          'រកមិនឃើញកាមេរ៉ានៅលើឧបករណ៍នេះទេ — សូមប្រើប៊ូតុង «ស្កេនពីរូបភាព» ខាងក្រោម។'
        );
      } else {
        setCameraError(
          'មិនអាចបើកកាមេរ៉ាផ្ទាល់បានទេ — សូមប្រើប៊ូតុង «ស្កេនពីរូបភាព» ខាងក្រោមដើម្បីស្កេន Barcode/Serial ពីរូបភាព។'
        );
      }
    }
  };

  // Scan from Photo: try barcode/QR first, then OCR fallback for text serials.
  const handlePhotoFileChange = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (photoFileInputRef.current) {
      photoFileInputRef.current.value = '';
    }
    if (!file) return;

    onHapticImpact('medium');
    setErrorMessage(null);
    setCameraError(null);
    setScanSuccessNote(null);

    if (isCameraActive) {
      await stopCameraScanner();
    }

    if (!file.type.startsWith('image/')) {
      setCameraError(
        'សូមជ្រើសរើសឯកសាររូបភាព (JPG, PNG, WebP) ដែលមាន Barcode ឬ Serial Number លើម៉ាស៊ីនត្រជាក់។'
      );
      return;
    }

    setIsScanningPhoto(true);
    try {
      const { Html5Qrcode, Html5QrcodeSupportedFormats } = await import(
        'html5-qrcode'
      );

      if (!photoScannerRef.current) {
        photoScannerRef.current = new Html5Qrcode(PHOTO_READER_ELEMENT_ID, {
          verbose: false,
          experimentalFeatures: {
            useBarCodeDetectorIfSupported: true,
          },
          formatsToSupport: [
            Html5QrcodeSupportedFormats.CODE_128,
            Html5QrcodeSupportedFormats.CODE_39,
            Html5QrcodeSupportedFormats.CODE_93,
            Html5QrcodeSupportedFormats.QR_CODE,
            Html5QrcodeSupportedFormats.DATA_MATRIX,
            Html5QrcodeSupportedFormats.EAN_13,
            Html5QrcodeSupportedFormats.EAN_8,
            Html5QrcodeSupportedFormats.UPC_A,
            Html5QrcodeSupportedFormats.UPC_E,
            Html5QrcodeSupportedFormats.ITF,
            Html5QrcodeSupportedFormats.CODABAR,
          ],
        });
      }

      const decodedText = await photoScannerRef.current.scanFile(file, true);
      if (!isMountedRef.current) return;

      applyScannedValue(decodedText);
      onHapticImpact('light');
    } catch {
      // Barcode/QR failed → OCR fallback for plain-text serials
      try {
        const extracted = await runOcrOnBlob(file);
        if (!isMountedRef.current) return;

        if (extracted && extracted.length >= 6) {
          applyScannedValue(extracted);
          onHapticImpact('light');
        } else {
          setCameraError(
            'មិនអាចអាន Barcode/Serial ពីរូបភាពនេះបានទេ — សូមថតឱ្យច្បាស់ ឃើញបន្ទាត់បាកូដ ឬ អក្សរលេខស៊េរីពេញលេញ ឬ វាយបញ្ចូល Serial Number (ឧ. 408KTHK00141) ដោយផ្ទាល់។'
          );
          window.setTimeout(() => {
            serialInputRef.current?.focus();
          }, 100);
        }
      } catch {
        if (!isMountedRef.current) return;
        setCameraError(
          'មិនអាចអាន Barcode/Serial ពីរូបភាពនេះបានទេ — សូមថតឱ្យច្បាស់ ឃើញបន្ទាត់បាកូដ ឬ អក្សរលេខស៊េរីពេញលេញ ឬ វាយបញ្ចូល Serial Number (ឧ. 408KTHK00141) ដោយផ្ទាល់។'
        );
        window.setTimeout(() => {
          serialInputRef.current?.focus();
        }, 100);
      }
    } finally {
      if (isMountedRef.current) {
        setIsScanningPhoto(false);
      }
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    if (!selectedModel) {
      setErrorMessage('មិនមានម៉ូដែលម៉ាស៊ីនត្រជាក់សម្រាប់ជ្រើសរើសទេ។');
      return;
    }

    const trimmed = extractSerialNumber(serialNumber);
    if (!trimmed) {
      setErrorMessage(
        'សូមបញ្ចូល ឬ ស្កេនលេខស៊េរីម៉ាស៊ីនត្រជាក់ជាមុនសិន (Serial required).'
      );
      return;
    }

    if (isCameraActive) {
      await stopCameraScanner();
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
      setScanSuccessNote(null);
    }
  };

  return (
    <div className="space-y-5">
      <div id={PHOTO_READER_ELEMENT_ID} className="hidden" aria-hidden="true" />

      <input
        ref={photoFileInputRef}
        type="file"
        accept="image/*"
        onChange={(e) => void handlePhotoFileChange(e)}
        className="hidden"
      />

      <div>
        <h2 className="text-[17px] font-bold text-slate-900 leading-snug">
          ស្កេន Barcode &amp; អក្សរលេខស៊េរី ម៉ាស៊ីន LG RAC
        </h2>
        <p className="mt-1 text-xs text-slate-500 leading-relaxed">
          ស្កេន Barcode, QR Code ឬ អក្សរ Serial (ឧ. 408KTHK00141) · ស្កេនបានតែ ១ ដងគត់
        </p>
      </div>

      <section
        aria-label="Barcode camera scanner viewport"
        className="rounded-2xl bg-white border border-[#8da4bc]/50 shadow-sm p-4 space-y-3.5"
      >
        <div
          onClick={() => {
            if (!isCameraActive && !isStartingCamera) {
              void handleOpenCameraScan();
            }
          }}
          role={!isCameraActive ? 'button' : undefined}
          tabIndex={!isCameraActive ? 0 : undefined}
          onKeyDown={(e) => {
            if (
              !isCameraActive &&
              !isStartingCamera &&
              (e.key === 'Enter' || e.key === ' ')
            ) {
              e.preventDefault();
              void handleOpenCameraScan();
            }
          }}
          aria-label={
            !isCameraActive
              ? 'បើកកាមេរ៉ាស្កេន Barcode និង Serial Number'
              : undefined
          }
          className={`relative h-56 rounded-xl bg-slate-900 border border-slate-800 overflow-hidden flex flex-col items-center justify-center text-center ${
            !isCameraActive
              ? 'cursor-pointer hover:border-[#38bdf8]/60 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2b5278]'
              : ''
          }`}
        >
          <div
            id={READER_ELEMENT_ID}
            className={`absolute inset-0 w-full h-full ${
              isCameraActive || isStartingCamera ? 'block' : 'hidden'
            }`}
          />

          <span
            aria-hidden="true"
            className="pointer-events-none z-20 absolute top-3.5 left-3.5 w-6 h-6 border-t-2 border-l-2 border-[#7dd3fc] rounded-tl-md"
          />
          <span
            aria-hidden="true"
            className="pointer-events-none z-20 absolute top-3.5 right-3.5 w-6 h-6 border-t-2 border-r-2 border-[#7dd3fc] rounded-tr-md"
          />
          <span
            aria-hidden="true"
            className="pointer-events-none z-20 absolute bottom-3.5 left-3.5 w-6 h-6 border-b-2 border-l-2 border-[#7dd3fc] rounded-bl-md"
          />
          <span
            aria-hidden="true"
            className="pointer-events-none z-20 absolute bottom-3.5 right-3.5 w-6 h-6 border-b-2 border-r-2 border-[#7dd3fc] rounded-br-md"
          />

          <div
            aria-hidden="true"
            className={`pointer-events-none z-20 absolute inset-x-5 top-7 bottom-7 overflow-hidden transition-opacity duration-200 ${
              isCameraActive || isScanningPhoto ? 'opacity-100' : 'opacity-45'
            }`}
          >
            <div className="h-full w-full relative">
              <div className="animate-scan-beam h-[2px] w-full bg-gradient-to-r from-transparent via-[#38bdf8] to-transparent shadow-[0_0_12px_#38bdf8]" />
            </div>
          </div>

          {!isCameraActive && (
            <div className="relative z-10 flex flex-col items-center px-6">
              <div
                className={`w-12 h-12 rounded-2xl flex items-center justify-center border transition-colors ${
                  isStartingCamera || isScanningPhoto
                    ? 'bg-[#2b5278]/40 border-[#7dd3fc]/60 text-[#7dd3fc]'
                    : 'bg-slate-800 border-slate-700 text-slate-200'
                }`}
              >
                {isScanningPhoto ? (
                  <Loader2 className="w-6 h-6 animate-spin" />
                ) : (
                  <ScanBarcode className="w-6 h-6" strokeWidth={1.8} />
                )}
              </div>
              <p className="mt-3 text-xs font-medium text-slate-200 max-w-[260px] leading-relaxed">
                {isStartingCamera
                  ? 'កំពុងស្នើសុំបើកកាមេរ៉ាក្រោយ... (Starting rear camera)'
                  : isScanningPhoto
                    ? 'កំពុងអាន Barcode / Serial ពីរូបភាព...'
                    : 'ចុចដើម្បីស្កេន Barcode / QR ឬ អក្សរ Serial ផ្ទាល់'}
              </p>
            </div>
          )}

          {isCameraActive && (
            <>
              <div className="pointer-events-none z-20 absolute bottom-2.5 inset-x-4 flex justify-center">
                <span className="px-3 py-1 rounded-full bg-black/70 backdrop-blur-sm text-[11px] font-medium text-white border border-white/15">
                  {isOcrScanning
                    ? 'កំពុងអានអក្សរ... (Reading text)'
                    : 'តម្រង់កាមេរ៉ាលើ Barcode / QR / Serial'}
                </span>
              </div>
            </>
          )}
        </div>

        {cameraError && (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-xl bg-rose-50 border border-rose-200 px-3 py-2.5 text-xs text-rose-800"
          >
            <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
            <span className="leading-relaxed">{cameraError}</span>
          </div>
        )}

        {scanSuccessNote && !cameraError && (
          <div className="flex items-center gap-2 rounded-xl bg-emerald-50 border border-emerald-200 px-3 py-2 text-xs font-medium text-emerald-800">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span className="font-mono truncate">{scanSuccessNote}</span>
          </div>
        )}

        <div className="space-y-2">
          <button
            type="button"
            onClick={() => void handleOpenCameraScan()}
            disabled={isStartingCamera || isScanningPhoto}
            className={`w-full min-h-[48px] px-4 py-2.5 rounded-xl text-xs font-bold flex items-center justify-center gap-2 active:scale-[0.98] transition-all disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2b5278] ${
              isCameraActive
                ? 'bg-gradient-to-b from-[#dfe6ed] to-[#c3d1e0] border border-[#8da4bc] text-[#1e293b] hover:brightness-95'
                : 'bg-gradient-to-r from-[#2b5278] via-[#325e87] to-[#386289] text-white shadow-md shadow-[#2b5278]/20 hover:brightness-105'
            }`}
          >
            {isCameraActive ? (
              <>
                <CameraOff className="w-4 h-4 text-[#2b5278] shrink-0" />
                <span>បិទកាមេរ៉ាស្កេន (Stop Camera)</span>
              </>
            ) : (
              <>
                <Camera className="w-4 h-4 shrink-0" />
                <span>
                  {isStartingCamera
                    ? 'កំពុងបើកកាមេរ៉ា... (Opening Camera)'
                    : 'ស្កេន Barcode / QR / Serial ផ្ទាល់ (Open Camera)'}
                </span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={() => {
              onHapticImpact('light');
              photoFileInputRef.current?.click();
            }}
            disabled={isScanningPhoto || isStartingCamera}
            className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-white hover:bg-[#e8eff5] border border-[#8da4bc] text-[#1e293b] text-xs font-bold flex items-center justify-center gap-2 active:scale-[0.98] transition-all disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2b5278]"
          >
            {isScanningPhoto ? (
              <>
                <Loader2 className="w-4 h-4 text-[#2b5278] animate-spin shrink-0" />
                <span>កំពុងអានរូបភាព...</span>
              </>
            ) : (
              <>
                <ImageUp className="w-4 h-4 text-[#2b5278] shrink-0" />
                <span>ស្កេនពីរូបភាព (Scan Photo)</span>
              </>
            )}
          </button>
        </div>
      </section>

      <form
        onSubmit={handleSubmit}
        className="rounded-2xl bg-white border border-[#8da4bc]/50 shadow-sm p-4 space-y-4"
      >
        <div className="space-y-1.5">
          <label
            htmlFor="rac-model-select"
            className="block text-xs font-semibold text-slate-700"
          >
            ១. ជ្រើសរើសម៉ូដែលម៉ាស៊ីនត្រជាក់ (Select RAC Model) *
          </label>
          <div className="relative">
            <select
              id="rac-model-select"
              value={selectedModelCode}
              onChange={(e) => {
                setSelectedModelCode(e.target.value);
                setErrorMessage(null);
              }}
              className="w-full min-h-[48px] appearance-none rounded-xl bg-slate-50 border border-slate-300 focus:bg-white focus:border-[#2b5278] focus:outline-none focus:ring-1 focus:ring-[#2b5278] pl-3.5 pr-10 py-2.5 text-xs font-medium text-slate-900 transition-colors"
            >
              <option
                value={AUTO_SELECT_VALUE}
                className="bg-white text-slate-900 font-bold"
              >
                Auto Select
              </option>
              {racModels.map((model) => (
                <option
                  key={model.id}
                  value={model.code}
                  className="bg-white text-slate-900"
                >
                  {formatRacModelOptionLabel(model)}
                </option>
              ))}
            </select>
            <ChevronDown
              aria-hidden="true"
              className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[#2b5278]"
            />
          </div>

          {selectedModel && (
            <div className="flex items-center justify-between text-[11px] pt-0.5">
              <span className="text-slate-500">
                {isAutoMode
                  ? autoMatchedModel
                    ? `Auto Select: ${autoMatchedModel.code} (${selectedModel.basePoints} + ${selectedModel.bonusPoints} Pts)`
                    : 'Auto Select: វាយ ឬ Scan S/N ដើម្បីរកម៉ូដែលស្វ័យប្រវត្តិ'
                  : selectedModel.bonusPoints > 0
                    ? `ពិន្ទុគោល ${selectedModel.basePoints} + បន្ថែម ${selectedModel.bonusPoints} Pts`
                    : `ពិន្ទុគោល ${selectedModel.basePoints} Pts (ស្តង់ដារ)`}
              </span>
              <span className="px-2 py-0.5 rounded-md border border-[#8da4bc] font-mono font-bold text-[#1e293b] tabular-nums">
                +{totalPreviewPoints} Pts
              </span>
            </div>
          )}
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="serial-number-input"
            className="block text-xs font-semibold text-slate-700"
          >
            ២. លេខស៊េរី (Serial Number) *
          </label>
          <div className="relative flex items-center">
            <input
              ref={serialInputRef}
              id="serial-number-input"
              type="text"
              value={serialNumber}
              onChange={(e) => {
                setSerialNumber(e.target.value.toUpperCase());
                setErrorMessage(null);
                setScanSuccessNote(null);
              }}
              placeholder="408KTHK00141"
              autoComplete="off"
              spellCheck={false}
              className={`w-full min-h-[48px] rounded-xl bg-slate-50 border pl-3.5 pr-11 py-2.5 text-sm font-mono uppercase tracking-wide text-slate-900 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:ring-1 transition-colors ${
                errorMessage || isDuplicatePreview
                  ? 'border-rose-500 focus:border-rose-500 focus:ring-rose-500'
                  : 'border-slate-300 focus:border-[#2b5278] focus:ring-[#2b5278]'
              }`}
            />
            {serialNumber && (
              <button
                type="button"
                onClick={() => {
                  setSerialNumber('');
                  setErrorMessage(null);
                  setScanSuccessNote(null);
                }}
                aria-label="Clear serial number"
                className="absolute right-1 min-w-[40px] min-h-[40px] flex items-center justify-center text-slate-400 hover:text-[#2b5278] transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        {(errorMessage || isDuplicatePreview) && (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-xl bg-rose-50 border border-rose-200 px-3 py-2.5 text-xs text-rose-800"
          >
            <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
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
          className="w-full min-h-[50px] px-4 py-3 rounded-xl bg-gradient-to-r from-[#2b5278] via-[#325e87] to-[#386289] hover:brightness-105 active:scale-[0.98] transition-all text-white font-bold text-sm flex items-center justify-center gap-2 shadow-md shadow-[#2b5278]/20 disabled:opacity-45 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-offset-white focus-visible:ring-[#2b5278]"
        >
          <span>
            {isSubmitting
              ? 'កំពុងផ្ទៀងផ្ទាត់...'
              : `បញ្ជាក់ និង ទទួលបាន +${totalPreviewPoints} Pts`}
          </span>
        </button>
      </form>

      <AnimatePresence>
        {confirmedClaim && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-sm flex items-end sm:items-center justify-center p-4"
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
              className="w-full max-w-sm rounded-3xl bg-white border border-[#8da4bc]/60 p-5 shadow-2xl space-y-4"
            >
              <div className="flex flex-col items-center text-center">
                <div className="w-14 h-14 rounded-2xl bg-gradient-to-b from-[#dfe6ed] to-[#9fb3c8] border border-[#8da4bc] flex items-center justify-center shadow-xs">
                  <CheckCircle2 className="w-8 h-8 text-[#2b5278]" />
                </div>
                <h3
                  id="claim-success-title"
                  className="mt-3 text-lg font-bold text-slate-900"
                >
                  ផ្ទៀងផ្ទាត់ជោគជ័យ!
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Serial Verified &amp; Points Added
                </p>
              </div>

              <div className="rounded-2xl bg-gradient-to-b from-[#dfe6ed]/50 to-[#eef2f6] border border-[#8da4bc]/50 p-3.5 space-y-2.5 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-600">ម៉ូដែល (Model)</span>
                  <span className="font-mono font-semibold text-slate-900">
                    {confirmedClaim.record.modelCode}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-600">លេខស៊េរី (Serial)</span>
                  <span className="font-mono text-slate-800">
                    {confirmedClaim.record.serialNumber}
                  </span>
                </div>
                <div className="border-t border-[#8da4bc]/40 pt-2.5 flex items-center justify-between gap-2">
                  <span className="text-slate-700 font-medium inline-flex items-center gap-1">
                    <Sparkles className="w-3.5 h-3.5 text-[#2b5278]" />
                    <span>ពិន្ទុទទួលបាន</span>
                  </span>
                  <span className="font-mono text-base font-bold text-[#2b5278] tabular-nums">
                    +{confirmedClaim.record.totalPoints} Pts
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2 text-[11px] text-slate-600">
                  <span>ពិន្ទុសរុបបច្ចុប្បន្ន (New Balance)</span>
                  <span className="font-mono font-bold text-emerald-700 tabular-nums">
                    {confirmedClaim.newBalance.toLocaleString('en-US')} Pts
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => setConfirmedClaim(null)}
                  className="min-h-[44px] px-3 py-2.5 rounded-xl bg-gradient-to-b from-[#dfe6ed] to-[#c3d1e0] border border-[#8da4bc] text-[#1e293b] text-xs font-bold hover:brightness-95 transition-all"
                >
                  ស្កេនបន្ថែម
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setConfirmedClaim(null);
                    onNavigateHome();
                  }}
                  className="min-h-[44px] px-3 py-2.5 rounded-xl bg-gradient-to-r from-[#2b5278] to-[#386289] hover:brightness-105 text-white text-xs font-bold shadow-sm transition-all"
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
