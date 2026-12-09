'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Image from 'next/image';
import {
  AirVent,
  AlertCircle,
  Camera,
  CameraOff,
  CheckCircle2,
  ChevronDown,
  Clock,
  ImageUp,
  Loader2,
  RefreshCw,
  ScanBarcode,
  Sparkles,
  X,
  XCircle,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import type { Html5Qrcode } from 'html5-qrcode';
import { formatRacModelOptionLabel } from '@/lib/clubData';
import { uploadCleaningReferenceToSupabase } from '@/lib/supabaseClient';
import type { InstallationRecord, RacModel } from '@/types/club';

export interface CameraScanTabProps {
  racModels: RacModel[];
  existingSerials: string[];
  installations?: InstallationRecord[];
  onClaimSerial: (payload: {
    modelCode: string;
    modelName: string;
    serialNumber: string;
    basePoints: number;
    bonusPoints: number;
    referenceImageUrl?: string;
    pendingPoints?: number;
    submissionStatus?: 'pending';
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
const PENDING_VERIFICATION_POINTS = 150;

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
 * Compress captured reference photo via Canvas for reliable mobile upload
 */
async function compressReferenceImage(file: File): Promise<File> {
  if (typeof window === 'undefined' || !file.type.startsWith('image/')) {
    return file;
  }

  try {
    const objectUrl = URL.createObjectURL(file);
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const element = new window.Image();
      element.onload = () => resolve(element);
      element.onerror = () => reject(new Error('Image load failed'));
      element.src = objectUrl;
    });

    const maxDim = 1280;
    let width = img.naturalWidth || img.width;
    let height = img.naturalHeight || img.height;

    if (width > maxDim || height > maxDim) {
      if (width >= height) {
        height = Math.round((height * maxDim) / width);
        width = maxDim;
      } else {
        width = Math.round((width * maxDim) / height);
        height = maxDim;
      }
    }

    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, width);
    canvas.height = Math.max(1, height);
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      URL.revokeObjectURL(objectUrl);
      return file;
    }

    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    URL.revokeObjectURL(objectUrl);

    const compressedBlob = await new Promise<Blob | null>((resolve) => {
      canvas.toBlob((blob) => resolve(blob), 'image/jpeg', 0.78);
    });

    if (!compressedBlob || compressedBlob.size >= file.size) {
      return file;
    }

    const baseName = file.name.replace(/\.[^.]+$/, '') || 'cleaning-photo';
    return new File([compressedBlob], `${baseName}.jpg`, {
      type: 'image/jpeg',
      lastModified: Date.now(),
    });
  } catch {
    return file;
  }
}

export default function CameraScanTab({
  racModels,
  existingSerials,
  installations = [],
  onClaimSerial,
  onTriggerNativeScanner,
  onHapticImpact,
  onNavigateHome,
}: CameraScanTabProps) {
  const [selectedModelCode, setSelectedModelCode] =
    useState<string>(AUTO_SELECT_VALUE);
  const [serialNumber, setSerialNumber] = useState<string>('');
  const [isCameraActive, setIsCameraActive] = useState<boolean>(false);
  const [isStartingCamera, setIsStartingCamera] = useState<boolean>(false);
  const [isScanningPhoto, setIsScanningPhoto] = useState<boolean>(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [scanSuccessNote, setScanSuccessNote] = useState<string | null>(null);

  // Step 2: Reference cleaning site photo capture state
  const [referenceFile, setReferenceFile] = useState<File | null>(null);
  const [referencePreviewUrl, setReferencePreviewUrl] = useState<string | null>(
    null
  );
  const [isCompressingPhoto, setIsCompressingPhoto] = useState<boolean>(false);
  const [referencePhotoError, setReferencePhotoError] = useState<string | null>(
    null
  );

  // Step 3: Submit & confirmation state
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [confirmedClaim, setConfirmedClaim] = useState<{
    record: InstallationRecord;
    newBalance: number;
  } | null>(null);
  const [lightboxImageUrl, setLightboxImageUrl] = useState<string | null>(null);

  const html5QrRef = useRef<Html5Qrcode | null>(null);
  const photoScannerRef = useRef<Html5Qrcode | null>(null);
  const photoFileInputRef = useRef<HTMLInputElement | null>(null);
  const referenceCaptureInputRef = useRef<HTMLInputElement | null>(null);
  const serialInputRef = useRef<HTMLInputElement | null>(null);
  const isMountedRef = useRef<boolean>(true);
  const hasDecodedRef = useRef<boolean>(false);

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

  const normalizedSerialPreview = useMemo(
    () => extractSerialNumber(serialNumber),
    [serialNumber]
  );

  const isDuplicatePreview = useMemo(() => {
    if (!normalizedSerialPreview) return false;
    return existingSerials.some(
      (s) => s.toUpperCase() === normalizedSerialPreview
    );
  }, [normalizedSerialPreview, existingSerials]);

  const isSerialValid =
    normalizedSerialPreview.length >= 6 && !isDuplicatePreview;

  const clearReferencePhoto = useCallback(() => {
    setReferencePreviewUrl((prev) => {
      if (prev && prev.startsWith('blob:')) {
        URL.revokeObjectURL(prev);
      }
      return null;
    });
    setReferenceFile(null);
    setReferencePhotoError(null);
    if (referenceCaptureInputRef.current) {
      referenceCaptureInputRef.current.value = '';
    }
  }, []);

  const stopCameraScanner = useCallback(async () => {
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
    }
  }, []);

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
    };
  }, [stopCameraScanner]);

  useEffect(() => {
    return () => {
      if (referencePreviewUrl && referencePreviewUrl.startsWith('blob:')) {
        URL.revokeObjectURL(referencePreviewUrl);
      }
    };
  }, [referencePreviewUrl]);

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
      'ដាក់ Barcode ឬ QR Code លេខស៊េរីម៉ាស៊ីន LG (ឧ. 408KTHK00141) ក្នុងប្រអប់ដើម្បីស្កេន',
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
          // Per-frame no-barcode-found callback — intentionally quiet
        }
      );

      if (isMountedRef.current) {
        setIsCameraActive(true);
        setIsStartingCamera(false);
      }
    } catch (err: unknown) {
      await stopCameraScanner();
      if (!isMountedRef.current) return;

      const errName =
        err instanceof Error ? err.name : typeof err === 'string' ? err : '';
      const errMsg = err instanceof Error ? err.message : String(err ?? '');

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

  // Scan Barcode / QR first, then fallback to OCR (tesseract.js) for text serials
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
      try {
        const { createWorker } = await import('tesseract.js');
        const worker = await createWorker('eng');
        const {
          data: { text },
        } = await worker.recognize(file);
        await worker.terminate();

        if (!isMountedRef.current) return;

        const extracted = extractSerialNumber(text);
        if (extracted && extracted.length >= 6) {
          applyScannedValue(extracted);
          onHapticImpact('light');
        } else {
          setCameraError(
            'មិនអាចអាន Barcode/Serial ពីរូបភាពនេះបានទេ — សូមថតឱ្យច្បាស់ ឃើញបន្ទាត់បាកូដពេញលេញ ឬ វាយបញ្ចូល Serial Number (ឧ. 408KTHK00141) ដោយផ្ទាល់។'
          );
          window.setTimeout(() => {
            serialInputRef.current?.focus();
          }, 100);
        }
      } catch {
        if (!isMountedRef.current) return;
        setCameraError(
          'មិនអាចអាន Barcode/Serial ពីរូបភាពនេះបានទេ — សូមថតឱ្យច្បាស់ ឃើញបន្ទាត់បាកូដពេញលេញ ឬ វាយបញ្ចូល Serial Number (ឧ. 408KTHK00141) ដោយផ្ទាល់។'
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

  // Step 2: Capture & compress cleaning site reference photo
  const handleReferencePhotoChange = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (referenceCaptureInputRef.current) {
      referenceCaptureInputRef.current.value = '';
    }
    if (!file) return;

    setReferencePhotoError(null);
    setErrorMessage(null);

    if (!file.type.startsWith('image/')) {
      setReferencePhotoError(
        'សូមថត ឬ ជ្រើសរើសឯកសាររូបភាពប៉ុណ្ណោះ (JPG, PNG, WebP)។'
      );
      return;
    }

    if (file.size > 15 * 1024 * 1024) {
      setReferencePhotoError(
        'ទំហំរូបភាពធំពេក — សូមថតរូបភាពតូចជាង 15MB។'
      );
      return;
    }

    onHapticImpact('light');
    setIsCompressingPhoto(true);
    const compressed = await compressReferenceImage(file);
    if (!isMountedRef.current) return;

    const nextPreview = URL.createObjectURL(compressed);
    setReferencePreviewUrl((prev) => {
      if (prev && prev.startsWith('blob:')) {
        URL.revokeObjectURL(prev);
      }
      return nextPreview;
    });
    setReferenceFile(compressed);
    setIsCompressingPhoto(false);
  };

  // Step 3: Upload reference photo -> Submit pending record to Supabase
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setReferencePhotoError(null);

    if (!selectedModel) {
      setErrorMessage('មិនមានម៉ូដែលម៉ាស៊ីនត្រជាក់សម្រាប់ជ្រើសរើសទេ។');
      return;
    }

    const trimmed = extractSerialNumber(serialNumber);
    if (!trimmed || trimmed.length < 6) {
      setErrorMessage(
        'សូមបញ្ចូល ឬ ស្កេនលេខស៊េរីម៉ាស៊ីនត្រជាក់យ៉ាងតិច ៦ តួអក្សរជាមុនសិន (Serial required).'
      );
      return;
    }

    if (isDuplicatePreview) {
      setErrorMessage(
        'លេខស៊េរីនេះមាននៅក្នុងប្រព័ន្ធរួចហើយ (Duplicate serial detected).'
      );
      return;
    }

    if (!referenceFile) {
      setReferencePhotoError(
        'សូមចុច «ថតកន្លែងលាងម៉ាស៊ីនត្រជាក់» ដើម្បីភ្ជាប់រូបភាពជាក់ស្តែងជាមុនសិន។'
      );
      return;
    }

    if (isCameraActive) {
      await stopCameraScanner();
    }

    setIsSubmitting(true);
    let uploadedPhotoUrl = '';
    try {
      uploadedPhotoUrl = await uploadCleaningReferenceToSupabase(referenceFile);
    } catch (err: unknown) {
      setIsSubmitting(false);
      setReferencePhotoError(
        err instanceof Error
          ? err.message
          : 'មិនអាច Upload រូបភាពកន្លែងលាងម៉ាស៊ីនត្រជាក់ទៅ Supabase Storage បានទេ។'
      );
      return;
    }

    const result = await onClaimSerial({
      modelCode: selectedModel.code,
      modelName: `${selectedModel.series} ${selectedModel.capacity}`,
      serialNumber: trimmed,
      basePoints: PENDING_VERIFICATION_POINTS,
      bonusPoints: 0,
      referenceImageUrl: uploadedPhotoUrl,
      pendingPoints: PENDING_VERIFICATION_POINTS,
      submissionStatus: 'pending',
    });
    setIsSubmitting(false);

    if (!result.success) {
      setErrorMessage(result.error ?? 'ការផ្ញើសំណើមិនបានជោគជ័យទេ។');
      return;
    }

    if (result.record) {
      setConfirmedClaim({
        record: result.record,
        newBalance: result.newBalance ?? 0,
      });
      setSerialNumber('');
      setScanSuccessNote(null);
      clearReferencePhoto();
    }
  };

  return (
    <div className="space-y-5">
      {/* Hidden DOM container required by html5-qrcode.scanFile */}
      <div id={PHOTO_READER_ELEMENT_ID} className="hidden" aria-hidden="true" />

      {/* Hidden File Input for Barcode/OCR Scan from Photo */}
      <input
        ref={photoFileInputRef}
        type="file"
        accept="image/*"
        onChange={(e) => void handlePhotoFileChange(e)}
        className="hidden"
      />

      {/* Hidden Camera Input for Step 2: Cleaning Site Reference Photo */}
      <input
        ref={referenceCaptureInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        onChange={(e) => void handleReferencePhotoChange(e)}
        className="hidden"
      />

      <div>
        <h2 className="text-[17px] font-bold text-slate-900 leading-snug">
          ស្កេន Serial Number &amp; ថតរូបកន្លែងលាងម៉ាស៊ីនត្រជាក់
        </h2>
        <p className="mt-1 text-xs text-slate-500 leading-relaxed">
          ជំហានទី ១: ស្កេន S/N · ជំហានទី ២: ថតរូបទីតាំងលាងម៉ាស៊ីនត្រជាក់ · ទទួល +{PENDING_VERIFICATION_POINTS} pts ក្រោយ Admin អនុម័ត
        </p>
      </div>

      {/* Step 1A: Live HTML5 Camera / Telegram QR & Barcode Scanner Viewport */}
      <section
        aria-label="Barcode camera scanner viewport"
        className="rounded-2xl bg-white border border-[#d5e0ec] shadow-sm p-4 space-y-3.5"
      >
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md bg-[#e8eff5] border border-[#b8c7d9] text-[11px] font-bold text-[#1e293b]">
            <span>ជំហានទី ១ · Step 1</span>
          </span>
          {isSerialValid && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 border border-emerald-200 text-[11px] font-bold text-emerald-700">
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>Serial Captured</span>
            </span>
          )}
        </div>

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
          className={`relative h-52 rounded-xl bg-slate-900 border border-slate-800 overflow-hidden flex flex-col items-center justify-center text-center ${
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
              <div className="animate-scan-beam h-[2px] w-full bg-[#38bdf8] shadow-[0_0_12px_#38bdf8]" />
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
                    : 'ចុចដើម្បី Scan Barcode ផ្ទាល់ ឬ ជ្រើសរូបភាពស្លាកម៉ាស៊ីន'}
              </p>
            </div>
          )}

          {isCameraActive && (
            <div className="pointer-events-none z-20 absolute bottom-2.5 inset-x-4 flex justify-center">
              <span className="px-3 py-1 rounded-full bg-black/70 backdrop-blur-sm text-[11px] font-medium text-white border border-white/15">
                តម្រង់កាមេរ៉ាលើ Barcode (1D) ឬ QR ម៉ាស៊ីន LG
              </span>
            </div>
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

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => void handleOpenCameraScan()}
            disabled={isStartingCamera || isScanningPhoto}
            className={`w-full min-h-[46px] px-4 py-2.5 rounded-xl text-xs font-bold flex items-center justify-center gap-2 active:scale-[0.98] transition-all disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2b5278] ${
              isCameraActive
                ? 'bg-[#e8eff5] hover:bg-[#dce6f0] border border-[#b8c7d9] text-[#1e293b]'
                : 'bg-[#2b5278] hover:bg-[#1e3a5f] text-white shadow-sm'
            }`}
          >
            {isCameraActive ? (
              <>
                <CameraOff className="w-4 h-4 text-[#2b5278] shrink-0" />
                <span>បិទកាមេរ៉ាស្កេន</span>
              </>
            ) : (
              <>
                <Camera className="w-4 h-4 shrink-0" />
                <span>
                  {isStartingCamera
                    ? 'កំពុងបើកកាមេរ៉ា...'
                    : 'ស្កេន Barcode / QR ផ្ទាល់'}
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
            className="w-full min-h-[46px] px-3.5 py-2 rounded-xl bg-white hover:bg-[#e8eff5] border border-[#b8c7d9] text-[#1e293b] text-xs font-bold flex items-center justify-center gap-2 active:scale-[0.98] transition-all disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2b5278]"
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

      {/* Step 1B + Step 2 + Step 3: Serial Entry, Reference Photo Capture & Submit */}
      <form
        onSubmit={handleSubmit}
        className="rounded-2xl bg-white border border-[#d5e0ec] shadow-sm p-4 space-y-4"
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
              className="w-full min-h-[46px] appearance-none rounded-xl bg-slate-50 border border-slate-300 focus:bg-white focus:border-[#2b5278] focus:outline-none focus:ring-1 focus:ring-[#2b5278] pl-3.5 pr-10 py-2.5 text-xs font-medium text-slate-900 transition-colors"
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
                    ? `Auto Select: ${autoMatchedModel.code}`
                    : 'Auto Select: វាយ ឬ Scan S/N ដើម្បីរកម៉ូដែលស្វ័យប្រវត្តិ'
                  : selectedModel.name}
              </span>
              <span className="px-2 py-0.5 rounded-md bg-[#e8eff5] border border-[#b8c7d9] font-mono font-bold text-[#1e293b] tabular-nums">
                +{PENDING_VERIFICATION_POINTS} Pts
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
              className={`w-full min-h-[46px] rounded-xl bg-slate-50 border pl-3.5 pr-11 py-2.5 text-sm font-mono uppercase tracking-wide text-slate-900 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:ring-1 transition-colors ${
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
                  clearReferencePhoto();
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

        {/* STEP 2: Revealed once Serial Number is captured & valid */}
        <AnimatePresence initial={false}>
          {isSerialValid && (
            <motion.div
              key="step-2-reference-photo"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
              className="rounded-xl bg-[#e8eff5] border border-[#b8c7d9] p-3.5 space-y-3"
            >
              <div className="flex items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-bold text-[#1e293b]">
                    ជំហានទី ២ · រូបភាពបញ្ជាក់ទីតាំង (Reference Photo)
                  </p>
                  <p className="text-[11px] text-slate-600 mt-0.5">
                    សូមថតរូបម៉ាស៊ីនត្រជាក់ និងកន្លែងលាងសម្អាតជាក់ស្តែង
                  </p>
                </div>
                {referencePreviewUrl && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 border border-emerald-200 text-[10.5px] font-bold text-emerald-700 shrink-0">
                    <CheckCircle2 className="w-3 h-3" />
                    <span>រួចរាល់</span>
                  </span>
                )}
              </div>

              {!referencePreviewUrl ? (
                <button
                  type="button"
                  disabled={isCompressingPhoto || isSubmitting}
                  onClick={() => {
                    onHapticImpact('medium');
                    referenceCaptureInputRef.current?.click();
                  }}
                  className="w-full min-h-[48px] px-4 py-2.5 rounded-xl bg-white hover:bg-slate-50 border border-[#2b5278] text-[#2b5278] text-xs font-bold flex items-center justify-center gap-2 shadow-2xs active:scale-[0.98] transition-all disabled:opacity-60"
                >
                  {isCompressingPhoto ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                      <span>កំពុងរៀបចំរូបភាព...</span>
                    </>
                  ) : (
                    <>
                      <Camera className="w-4 h-4 shrink-0" />
                      <span>ថតកន្លែងលាងម៉ាស៊ីនត្រជាក់</span>
                    </>
                  )}
                </button>
              ) : (
                <div className="rounded-xl bg-white border border-[#d5e0ec] p-2.5 flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => setLightboxImageUrl(referencePreviewUrl)}
                    className="relative w-16 h-16 rounded-lg overflow-hidden border border-[#b8c7d9] shrink-0 bg-slate-100"
                    aria-label="Preview captured reference photo"
                  >
                    <Image
                      src={referencePreviewUrl}
                      alt="AC Cleaning Site Reference"
                      fill
                      sizes="64px"
                      unoptimized
                      referrerPolicy="no-referrer"
                      className="object-cover"
                    />
                  </button>

                  <div className="flex-1 min-w-0">
                    <p className="text-xs font-bold text-slate-900 truncate">
                      រូបភាពទីតាំងលាងម៉ាស៊ីនត្រជាក់
                    </p>
                    <p className="text-[11px] text-slate-500 mt-0.5 truncate">
                      {referenceFile
                        ? `${Math.max(1, Math.round(referenceFile.size / 1024))} KB · Ready to upload`
                        : 'Ready'}
                    </p>
                  </div>

                  <button
                    type="button"
                    disabled={isSubmitting || isCompressingPhoto}
                    onClick={() => {
                      onHapticImpact('light');
                      referenceCaptureInputRef.current?.click();
                    }}
                    className="min-h-[36px] px-3 py-1.5 rounded-lg bg-[#e8eff5] hover:bg-[#dce6f0] border border-[#b8c7d9] text-[#1e293b] text-[11px] font-bold inline-flex items-center gap-1.5 shrink-0 transition-colors"
                  >
                    <RefreshCw className="w-3.5 h-3.5 text-[#2b5278]" />
                    <span>Retake</span>
                  </button>
                </div>
              )}

              {referencePhotoError && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-lg bg-rose-50 border border-rose-200 px-3 py-2 text-[11.5px] text-rose-800"
                >
                  <AlertCircle className="w-3.5 h-3.5 text-rose-600 shrink-0 mt-0.5" />
                  <span>{referencePhotoError}</span>
                </div>
              )}
            </motion.div>
          )}
        </AnimatePresence>

        {/* STEP 3: Final Submit Button */}
        <button
          type="submit"
          disabled={
            isSubmitting ||
            isCompressingPhoto ||
            !isSerialValid ||
            !referenceFile ||
            !selectedModel
          }
          className="w-full min-h-[50px] px-4 py-3 rounded-xl bg-[#2b5278] hover:bg-[#1e3a5f] active:scale-[0.98] transition-all text-white font-bold text-sm flex items-center justify-center gap-2 shadow-md shadow-[#2b5278]/20 disabled:opacity-45 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-offset-white focus-visible:ring-[#2b5278]"
        >
          {isSubmitting ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin shrink-0" />
              <span>កំពុង Upload &amp; បញ្ជូនសំណើ...</span>
            </>
          ) : (
            <span>បញ្ជាក់និងទទួល +{PENDING_VERIFICATION_POINTS}pts</span>
          )}
        </button>
      </form>

      {/* Recent Submission History UI ("ប្រវត្តិដំឡើងចុងក្រោយ") */}
      <section
        aria-label="Recent submission history"
        className="rounded-2xl bg-white border border-[#d5e0ec] shadow-sm p-4 space-y-3"
      >
        <div className="flex items-center justify-between gap-2 border-b border-[#e2e8f0] pb-2.5">
          <h3 className="text-[15px] font-bold text-slate-900">
            ប្រវត្តិដំឡើងចុងក្រោយ
          </h3>
          <span className="px-2.5 py-0.5 rounded-md bg-[#e8eff5] border border-[#b8c7d9] text-[11px] font-bold text-[#1e293b] tabular-nums">
            {installations.length} កំណត់ត្រា
          </span>
        </div>

        {installations.length === 0 ? (
          <div className="py-6 text-center space-y-1">
            <p className="text-xs font-semibold text-slate-700">
              មិនទាន់មានប្រវត្តិផ្ញើសំណើនៅឡើយទេ
            </p>
            <p className="text-[11px] text-slate-500">
              ស្កេន Serial Number និងថតរូបកន្លែងលាងម៉ាស៊ីនត្រជាក់ដើម្បីទទួលពិន្ទុ
            </p>
          </div>
        ) : (
          <div className="divide-y divide-[#e2e8f0]">
            {installations.map((item) => {
              const isSuccessed =
                item.status === 'successed' || item.status === 'verified';
              const isRejected = item.status === 'rejected';
              const displayPts = isRejected
                ? 0
                : isSuccessed
                  ? item.totalPoints || item.pendingPoints || PENDING_VERIFICATION_POINTS
                  : item.pendingPoints || PENDING_VERIFICATION_POINTS;

              return (
                <article
                  key={item.id}
                  className="py-3 first:pt-1 last:pb-1 flex items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    {item.referenceImageUrl ? (
                      <button
                        type="button"
                        onClick={() =>
                          setLightboxImageUrl(item.referenceImageUrl ?? null)
                        }
                        aria-label={`View reference photo for ${item.serialNumber}`}
                        className="relative w-12 h-12 rounded-xl overflow-hidden bg-[#e8eff5] border border-[#b8c7d9] shrink-0"
                      >
                        <Image
                          src={item.referenceImageUrl}
                          alt={item.serialNumber}
                          fill
                          sizes="48px"
                          unoptimized
                          referrerPolicy="no-referrer"
                          className="object-cover"
                        />
                      </button>
                    ) : (
                      <div className="w-12 h-12 rounded-xl bg-[#e8eff5] border border-[#b8c7d9] flex items-center justify-center shrink-0">
                        <AirVent
                          className="w-5 h-5 text-[#2b5278]"
                          strokeWidth={1.8}
                        />
                      </div>
                    )}

                    <div className="min-w-0">
                      <p className="text-xs font-bold text-slate-900 font-mono truncate">
                        {item.serialNumber}
                      </p>
                      <p className="text-[11px] text-slate-500 truncate mt-0.5">
                        {item.modelCode} • {item.installedAt}
                      </p>
                      {isRejected && item.rejectionReason && (
                        <p className="text-[10.5px] text-rose-600 truncate mt-0.5">
                          មូលហេតុ៖ {item.rejectionReason}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="text-right shrink-0 flex flex-col items-end">
                    <span
                      className={`text-xs font-bold font-mono tabular-nums ${
                        isSuccessed
                          ? 'text-emerald-700'
                          : isRejected
                            ? 'text-rose-600'
                            : 'text-amber-700'
                      }`}
                    >
                      {isRejected ? '0 pts' : `+${displayPts} pts`}
                    </span>

                    {isSuccessed ? (
                      <span className="mt-1 inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 border border-emerald-200 text-[10.5px] font-bold text-emerald-700 whitespace-nowrap">
                        <CheckCircle2 className="w-3 h-3 shrink-0" />
                        <span>Successed</span>
                      </span>
                    ) : isRejected ? (
                      <span className="mt-1 inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-rose-50 border border-rose-200 text-[10.5px] font-bold text-rose-700 whitespace-nowrap">
                        <XCircle className="w-3 h-3 shrink-0" />
                        <span>Rejected</span>
                      </span>
                    ) : (
                      <span className="mt-1 inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-50 border border-amber-300 text-[10.5px] font-bold text-amber-800 whitespace-nowrap">
                        <Clock className="w-3 h-3 shrink-0" />
                        <span>Pending</span>
                      </span>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Submission Confirmation Modal */}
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
              className="w-full max-w-sm rounded-3xl bg-white border border-[#d5e0ec] p-5 shadow-2xl space-y-4"
            >
              <div className="flex flex-col items-center text-center">
                <div className="w-14 h-14 rounded-2xl bg-amber-50 border border-amber-300 flex items-center justify-center shadow-xs">
                  <Clock className="w-8 h-8 text-amber-700" />
                </div>
                <h3
                  id="claim-success-title"
                  className="mt-3 text-lg font-bold text-slate-900"
                >
                  បានបញ្ជូនសំណើជោគជ័យ!
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  រង់ចាំការផ្ទៀងផ្ទាត់ពី Admin (Pending Verification)
                </p>
              </div>

              <div className="rounded-2xl bg-[#e8eff5] border border-[#b8c7d9] p-3.5 space-y-2.5 text-xs">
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
                <div className="border-t border-[#b8c7d9] pt-2.5 flex items-center justify-between gap-2">
                  <span className="text-slate-700 font-medium inline-flex items-center gap-1">
                    <Sparkles className="w-3.5 h-3.5 text-[#2b5278]" />
                    <span>ពិន្ទុរង់ចាំអនុម័ត</span>
                  </span>
                  <span className="font-mono text-base font-bold text-amber-700 tabular-nums">
                    +{confirmedClaim.record.pendingPoints ?? PENDING_VERIFICATION_POINTS} Pts
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2 text-[11px] text-slate-600">
                  <span>ពិន្ទុអាចប្រើបានបច្ចុប្បន្ន</span>
                  <span className="font-mono font-bold text-[#2b5278] tabular-nums">
                    {confirmedClaim.newBalance.toLocaleString('en-US')} Pts
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => setConfirmedClaim(null)}
                  className="min-h-[44px] px-3 py-2.5 rounded-xl bg-[#e8eff5] hover:bg-[#dce6f0] border border-[#b8c7d9] text-[#1e293b] text-xs font-bold transition-all"
                >
                  ស្កេនបន្ថែម
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setConfirmedClaim(null);
                    onNavigateHome();
                  }}
                  className="min-h-[44px] px-3 py-2.5 rounded-xl bg-[#2b5278] hover:bg-[#1e3a5f] text-white text-xs font-bold shadow-sm transition-all"
                >
                  ទៅទំព័រដើម
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Lightbox Modal for Reference Photo Preview */}
      <AnimatePresence>
        {lightboxImageUrl && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4"
            onClick={() => setLightboxImageUrl(null)}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              onClick={(e) => e.stopPropagation()}
              className="relative w-full max-w-md rounded-2xl bg-white border border-[#d5e0ec] overflow-hidden shadow-2xl"
            >
              <div className="px-4 py-2.5 border-b border-[#e2e8f0] flex items-center justify-between">
                <span className="text-xs font-bold text-slate-900">
                  រូបភាពកន្លែងលាងម៉ាស៊ីនត្រជាក់
                </span>
                <button
                  type="button"
                  onClick={() => setLightboxImageUrl(null)}
                  aria-label="Close image preview"
                  className="p-1 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="relative w-full aspect-[4/3] bg-slate-900">
                <Image
                  src={lightboxImageUrl}
                  alt="Reference Cleaning Photo"
                  fill
                  sizes="448px"
                  unoptimized
                  referrerPolicy="no-referrer"
                  className="object-contain"
                />
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
