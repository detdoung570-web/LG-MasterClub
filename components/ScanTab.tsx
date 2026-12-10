'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Image from 'next/image';
import {
  AirVent,
  AlertCircle,
  Camera,
  CameraOff,
  CheckCircle2,
  Clock,
  FolderOpen,
  ImageUp,
  Loader2,
  Lock,
  RefreshCw,
  ScanBarcode,
  Sparkles,
  UploadCloud,
  X,
  XCircle,
  ZoomIn,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import type { Html5Qrcode } from 'html5-qrcode';
import { formatPointsValue, sumPointsValue } from '@/lib/pointsUtils';
import { scrollMainViewToTop } from '@/lib/scrollUtils';
import {
  lookupProductSerialModelInSupabase,
  uploadVerificationPhotoToSupabase,
} from '@/lib/supabaseClient';
import type {
  InstallationRecord,
  InstallationStatus,
  ProductSerialRecord,
  RacModel,
} from '@/types/club';

export interface ScanTabProps {
  technicianId?: string;
  racModels?: RacModel[];
  productSerials?: ProductSerialRecord[];
  existingSerials: string[];
  installations?: InstallationRecord[];
  onClaimSerial: (payload: {
    modelCode: string;
    modelName: string;
    serialNumber: string;
    basePoints: number;
    bonusPoints: number;
    referencePhotoUrl?: string;
    referenceImageUrl?: string;
    pendingPoints?: number;
    submissionStatus?: InstallationStatus;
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

const IGNORED_SERIAL_WORDS = new Set([
  'SERIAL',
  'SERIALNO',
  'SERIALNUMBER',
  'MODEL',
  'MODELNO',
  'LG',
  'LGRAC',
  'INVERTER',
  'DUALINVERTER',
  'UNKNOWN',
]);

/**
 * Extract clean Serial Number from raw barcode / QR / OCR / manual text.
 * Normalizes, trims, strips S/N prefixes, and uppercases.
 */
function extractSerialNumber(rawValue: string): string {
  const upper = rawValue.trim().toUpperCase();
  if (!upper) return '';

  const labeledMatch = upper.match(
    /(?:S\/N|S\.N\.|SN|SERIAL(?:\s*(?:NO\.?|NUMBER))?|SER(?:\s*NO\.?)?)\s*[:#=-]?\s*([A-Z0-9-]{4,30})/i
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
      /\b([0-9]{2,3}[A-Z]{2,6}[A-Z0-9-]{4,20}|LG-[A-Z0-9-]{5,24}|[A-Z0-9-]{6,26})\b/
    );
    if (
      tokenMatch?.[1] &&
      /[A-Z]/.test(tokenMatch[1]) &&
      /[0-9]/.test(tokenMatch[1])
    ) {
      return tokenMatch[1];
    }
  }

  return upper.replace(/\s+/g, '');
}

/**
 * Validates that a normalized serial string has a valid alphanumeric serial format.
 */
function isValidSerialFormat(normalized: string): boolean {
  if (!normalized) return false;
  if (IGNORED_SERIAL_WORDS.has(normalized)) return false;
  if (!/^[A-Z0-9-]{6,26}$/.test(normalized)) return false;
  if (!/[A-Z]/.test(normalized) || !/[0-9]/.test(normalized)) return false;
  return true;
}

/**
 * Grab a still frame from an active <video> element so we can run OCR on it
 * when no barcode was found.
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

/**
 * Client-side Canvas resize & JPEG compression so mobile uploads stay fast on cellular data.
 */
async function compressMobileImage(
  file: File,
  options?: { maxDimension?: number; quality?: number; defaultName?: string }
): Promise<File> {
  if (typeof window === 'undefined' || !file.type.startsWith('image/')) {
    return file;
  }

  const maxDim = options?.maxDimension ?? 1280;
  const quality = options?.quality ?? 0.78;

  try {
    const objectUrl = URL.createObjectURL(file);
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const element = new window.Image();
      element.onload = () => resolve(element);
      element.onerror = () => reject(new Error('Image decode failed'));
      element.src = objectUrl;
    });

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
      canvas.toBlob((blob) => resolve(blob), 'image/jpeg', quality);
    });

    if (!compressedBlob) {
      return file;
    }

    if (compressedBlob.size >= file.size && file.type === 'image/jpeg') {
      return file;
    }

    const baseName =
      file.name.replace(/\.[^.]+$/, '') ||
      options?.defaultName ||
      'verification-photo';
    return new File([compressedBlob], `${baseName}.jpg`, {
      type: 'image/jpeg',
      lastModified: Date.now(),
    });
  } catch {
    return file;
  }
}

export default function ScanTab({
  technicianId,
  racModels = [],
  productSerials = [],
  existingSerials,
  installations = [],
  onClaimSerial,
  onTriggerNativeScanner,
  onHapticImpact,
  onNavigateHome,
}: ScanTabProps) {
  const [serialNumber, setSerialNumber] = useState<string>('');
  const [isCameraActive, setIsCameraActive] = useState<boolean>(false);
  const [isStartingCamera, setIsStartingCamera] = useState<boolean>(false);
  const [isScanningPhoto, setIsScanningPhoto] = useState<boolean>(false);
  const [isOcrScanning, setIsOcrScanning] = useState<boolean>(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [scanAttemptFailed, setScanAttemptFailed] = useState<boolean>(false);

  // Mandatory Step 2: Reference / Job site photo
  const [referenceFile, setReferenceFile] = useState<File | null>(null);
  const [referencePreviewUrl, setReferencePreviewUrl] = useState<string | null>(
    null
  );
  const [isCompressingRefPhoto, setIsCompressingRefPhoto] =
    useState<boolean>(false);
  const [referencePhotoError, setReferencePhotoError] = useState<string | null>(
    null
  );

  // Submit & Upload states
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [uploadStatusText, setUploadStatusText] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [confirmedClaim, setConfirmedClaim] = useState<{
    record: InstallationRecord;
    newBalance: number;
    referencePhotoUrl: string;
    pendingPoints: number;
  } | null>(null);
  const [lightboxImageUrl, setLightboxImageUrl] = useState<string | null>(null);

  const html5QrRef = useRef<Html5Qrcode | null>(null);
  const photoScannerRef = useRef<Html5Qrcode | null>(null);
  const photoFileInputRef = useRef<HTMLInputElement | null>(null);

  // Separate camera & gallery inputs for mandatory reference work-site photo
  const referenceCameraInputRef = useRef<HTMLInputElement | null>(null);
  const referenceGalleryInputRef = useRef<HTMLInputElement | null>(null);

  const serialInputRef = useRef<HTMLInputElement | null>(null);
  const step2ContainerRef = useRef<HTMLDivElement | null>(null);
  const step2PrimaryButtonRef = useRef<HTMLButtonElement | null>(null);
  const isMountedRef = useRef<boolean>(true);
  const hasDecodedRef = useRef<boolean>(false);
  const ocrTimerRef = useRef<number | null>(null);
  const ocrWorkerRef = useRef<Awaited<
    ReturnType<typeof import('tesseract.js')['createWorker']>
  > | null>(null);

  const normalizedSerial = useMemo(
    () => extractSerialNumber(serialNumber),
    [serialNumber]
  );

  const [remoteLookupMatch, setRemoteLookupMatch] = useState<{
    serial: string;
    productSerial?: ProductSerialRecord;
    racModel?: RacModel;
  } | null>(null);

  const localMatchedSerial = useMemo(() => {
    if (!normalizedSerial || productSerials.length === 0) return undefined;
    return productSerials.find(
      (ps) => ps.serialNumber.trim().toUpperCase() === normalizedSerial
    );
  }, [normalizedSerial, productSerials]);

  useEffect(() => {
    if (!normalizedSerial || normalizedSerial.length < 6 || localMatchedSerial) {
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(() => {
      void lookupProductSerialModelInSupabase(normalizedSerial).then((res) => {
        if (cancelled) return;
        if (res && (res.productSerial || res.racModel)) {
          setRemoteLookupMatch({
            serial: normalizedSerial,
            productSerial: res.productSerial,
            racModel: res.racModel,
          });
        }
      });
    }, 180);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [normalizedSerial, localMatchedSerial]);

  const matchedProductSerial =
    localMatchedSerial ??
    (remoteLookupMatch?.serial === normalizedSerial
      ? remoteLookupMatch.productSerial
      : undefined);

  // Resolve RAC model from product_serials (model_id / model_code -> rac_models), then prefix/code fallback
  const resolvedModel: RacModel | undefined = useMemo(() => {
    if (!normalizedSerial) return undefined;

    if (matchedProductSerial) {
      const targetModelId = matchedProductSerial.modelId?.trim();
      const targetModelCode = matchedProductSerial.modelCode
        .trim()
        .toUpperCase();

      const fromList = racModels.find(
        (m) =>
          (targetModelId && m.id === targetModelId) ||
          (targetModelCode && m.code.trim().toUpperCase() === targetModelCode)
      );
      if (fromList) return fromList;
    }

    if (
      remoteLookupMatch?.serial === normalizedSerial &&
      remoteLookupMatch.racModel
    ) {
      return remoteLookupMatch.racModel;
    }

    if (racModels.length > 0) {
      const sortedModels = [...racModels].sort(
        (a, b) =>
          b.serialPrefix.trim().length - a.serialPrefix.trim().length
      );
      const matched = sortedModels.find((model) => {
        const prefix = model.serialPrefix.trim().toUpperCase();
        const code = model.code.trim().toUpperCase();
        const codeRoot = code.split('.')[0]?.trim().toUpperCase();

        const matchesPrefix =
          prefix.length >= 3 &&
          (normalizedSerial.startsWith(prefix) ||
            normalizedSerial.includes(prefix));
        const matchesCode =
          code.length >= 3 &&
          (normalizedSerial.includes(code) ||
            (Boolean(codeRoot) &&
              codeRoot.length >= 3 &&
              normalizedSerial.includes(codeRoot)));

        return matchesPrefix || matchesCode;
      });
      if (matched) return matched;
    }

    return undefined;
  }, [
    normalizedSerial,
    matchedProductSerial,
    remoteLookupMatch,
    racModels,
  ]);

  const totalPreviewPoints = resolvedModel
    ? sumPointsValue(resolvedModel.basePoints, resolvedModel.bonusPoints)
    : 0;
  const formattedPreviewPoints = formatPointsValue(totalPreviewPoints);

  const isDuplicateSerial = useMemo(() => {
    if (!normalizedSerial) return false;
    return existingSerials.some(
      (s) => s.trim().toUpperCase() === normalizedSerial
    );
  }, [normalizedSerial, existingSerials]);

  const isFormatValid = useMemo(
    () => isValidSerialFormat(normalizedSerial),
    [normalizedSerial]
  );

  const isSerialValid = isFormatValid && !isDuplicateSerial;

  const serialInputStatus: {
    kind: 'error' | 'warning' | 'success';
    message: string;
  } | null = useMemo(() => {
    const hasInput = serialNumber.trim().length > 0;
    if (!hasInput) {
      if (scanAttemptFailed) {
        return {
          kind: 'error',
          message: 'ខុសលេខស៊េរី',
        };
      }
      return null;
    }

    if (isDuplicateSerial) {
      return {
        kind: 'warning',
        message: 'លេខស៊េរីនោះមាននៅក្នុងប្រព័ន្ធរួចហើយ',
      };
    }

    if (!isFormatValid) {
      return {
        kind: 'error',
        message: 'ខុសលេខស៊េរី',
      };
    }

    return {
      kind: 'success',
      message: `បានស្កេនជោគជ័យ: ${normalizedSerial}`,
    };
  }, [
    serialNumber,
    scanAttemptFailed,
    isDuplicateSerial,
    isFormatValid,
    normalizedSerial,
  ]);

  const advanceToStep2 = useCallback(() => {
    window.setTimeout(() => {
      if (!isMountedRef.current) return;
      step2ContainerRef.current?.scrollIntoView({
        behavior: 'smooth',
        block: 'center',
      });
      step2PrimaryButtonRef.current?.focus({ preventScroll: true });
    }, 180);
  }, []);

  const clearReferencePhoto = useCallback(() => {
    setReferencePreviewUrl((prev) => {
      if (prev && prev.startsWith('blob:')) {
        URL.revokeObjectURL(prev);
      }
      return null;
    });
    setReferenceFile(null);
    setReferencePhotoError(null);
    if (referenceCameraInputRef.current) {
      referenceCameraInputRef.current.value = '';
    }
    if (referenceGalleryInputRef.current) {
      referenceGalleryInputRef.current.value = '';
    }
  }, []);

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
      setSerialNumber(parsedSerial);
      setScanAttemptFailed(false);
      setErrorMessage(null);
      setCameraError(null);

      const isAlreadyClaimed = existingSerials.some(
        (s) => s.trim().toUpperCase() === parsedSerial
      );
      if (isValidSerialFormat(parsedSerial) && !isAlreadyClaimed) {
        advanceToStep2();
      }
    },
    [existingSerials, advanceToStep2]
  );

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

  const decodeSerialFromImageFile = useCallback(
    async (file: File): Promise<string | null> => {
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
        if (decodedText.trim()) {
          return decodedText;
        }
      } catch {
        // Fallback to OCR below
      }

      try {
        const extracted = await runOcrOnBlob(file);
        if (isValidSerialFormat(extracted)) {
          return extracted;
        }
      } catch {
        // Ignore OCR error
      }

      return null;
    },
    [runOcrOnBlob]
  );

  const startCameraOcrPolling = useCallback(() => {
    clearOcrTimer();
    ocrTimerRef.current = window.setInterval(async () => {
      if (!isMountedRef.current || hasDecodedRef.current) {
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

        if (!hasDecodedRef.current && isValidSerialFormat(serial)) {
          hasDecodedRef.current = true;
          applyScannedValue(serial);
          onHapticImpact('light');
          void stopCameraScanner();
        }
      } catch {
        if (isMountedRef.current) setIsOcrScanning(false);
      }
    }, 2500);
  }, [
    applyScannedValue,
    clearOcrTimer,
    onHapticImpact,
    runOcrOnBlob,
    stopCameraScanner,
  ]);

  const handleOpenCameraScan = async () => {
    onHapticImpact('medium');
    setErrorMessage(null);
    setCameraError(null);
    setScanAttemptFailed(false);

    if (isCameraActive || isStartingCamera) {
      await stopCameraScanner();
      return;
    }

    const openedNative = onTriggerNativeScanner(
      'ដាក់ Barcode, QR Code ឬ អក្សរលេខស៊េរីម៉ាស៊ីន LG (ឧ. HS485040CA) ក្នុងប្រអប់ដើម្បីស្កេន',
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

  // Scan barcode/OCR from uploaded photo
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
    setScanAttemptFailed(false);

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
      const detected = await decodeSerialFromImageFile(file);
      if (!isMountedRef.current) return;

      if (detected) {
        applyScannedValue(detected);
        onHapticImpact('light');
      } else {
        setScanAttemptFailed(true);
        setCameraError(
          'មិនអាចអាន Barcode/Serial ពីរូបភាពនេះបានទេ — សូមថតឱ្យច្បាស់ ឬ វាយបញ្ចូល Serial Number ដោយផ្ទាល់។'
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

  // Mandatory Step 2 reference photo handler (compress + preview)
  const handleReferencePhotoSelected = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setReferencePhotoError(null);
    setErrorMessage(null);
    if (!file.type.startsWith('image/')) {
      setReferencePhotoError(
        'សូមជ្រើសរើសឯកសាររូបភាពប៉ុណ្ណោះ (JPG, PNG, WebP) — Invalid image format.'
      );
      return;
    }

    onHapticImpact('medium');
    setIsCompressingRefPhoto(true);
    try {
      const compressed = await compressMobileImage(file, {
        maxDimension: 1280,
        quality: 0.78,
        defaultName: 'jobsite-reference',
      });
      if (!isMountedRef.current) return;

      const previewUrl = URL.createObjectURL(compressed);
      setReferencePreviewUrl((prev) => {
        if (prev && prev.startsWith('blob:')) URL.revokeObjectURL(prev);
        return previewUrl;
      });
      setReferenceFile(compressed);
      onHapticImpact('light');
    } catch {
      if (isMountedRef.current) {
        setReferencePhotoError(
          'មិនអាចរៀបចំរូបភាពយោងបានទេ — សូមថតម្តងទៀត (Could not process image).'
        );
      }
    } finally {
      if (isMountedRef.current) {
        setIsCompressingRefPhoto(false);
      }
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setReferencePhotoError(null);

    const trimmed = normalizedSerial;
    if (!trimmed || !isFormatValid) {
      setErrorMessage('ខុសលេខស៊េរី');
      return;
    }

    if (isDuplicateSerial) {
      setErrorMessage('លេខស៊េរីនោះមាននៅក្នុងប្រព័ន្ធរួចហើយ');
      return;
    }

    if (!referenceFile) {
      setReferencePhotoError(
        'ជំហានទី ២៖ សូមថត ឬ ជ្រើសរើសរូបភាពយោងទីតាំងការងារជាមុនសិន (Step 2: Reference photo is required).'
      );
      return;
    }

    if (isCameraActive) {
      await stopCameraScanner();
    }

    const modelCode =
      resolvedModel?.code ??
      matchedProductSerial?.modelCode ??
      'LG-RAC';
    const modelName = resolvedModel
      ? resolvedModel.displayName ||
        resolvedModel.name ||
        `${resolvedModel.series} ${resolvedModel.capacity}`.trim()
      : matchedProductSerial?.modelName || 'LG RAC Unit';
    const basePoints = resolvedModel?.basePoints ?? 0;
    const bonusPoints = resolvedModel?.bonusPoints ?? 0;
    const claimPendingPoints = sumPointsValue(basePoints, bonusPoints);

    setIsSubmitting(true);
    try {
      setUploadStatusText(
        'កំពុង Upload រូបភាពយោង... (Uploading reference photo)'
      );
      const uploadedReferencePhotoUrl = await uploadVerificationPhotoToSupabase(
        referenceFile,
        {
          technicianId,
          serialNumber: trimmed,
          kind: 'reference',
        }
      );

      setUploadStatusText(
        'កំពុងរក្សាទុក និង បញ្ជូនសំណើ... (Saving verification record)'
      );
      const result = await onClaimSerial({
        modelCode,
        modelName,
        serialNumber: trimmed,
        basePoints,
        bonusPoints,
        referencePhotoUrl: uploadedReferencePhotoUrl,
        referenceImageUrl: uploadedReferencePhotoUrl,
        pendingPoints: claimPendingPoints,
        submissionStatus: 'pending',
      });

      if (!result.success) {
        setErrorMessage(
          result.error ??
            'ការផ្ទៀងផ្ទាត់មិនបានជោគជ័យទេ (Submission failed).'
        );
        return;
      }

      if (result.record) {
        setConfirmedClaim({
          record: result.record,
          newBalance: result.newBalance ?? 0,
          referencePhotoUrl: uploadedReferencePhotoUrl,
          pendingPoints: claimPendingPoints,
        });
        setSerialNumber('');
        setScanAttemptFailed(false);
        clearReferencePhoto();
      }
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : 'មានបញ្ហាក្នុងការ Upload រូបភាព — សូមពិនិត្យអ៊ីនធឺណិត ហើយសាកល្បងម្តងទៀត។';
      setErrorMessage(msg);
    } finally {
      if (isMountedRef.current) {
        setIsSubmitting(false);
        setUploadStatusText(null);
      }
    }
  };

  const canSubmit =
    !isSubmitting &&
    !isCompressingRefPhoto &&
    isSerialValid &&
    Boolean(referenceFile);

  return (
    <div className="space-y-5">
      <div id={PHOTO_READER_ELEMENT_ID} className="hidden" aria-hidden="true" />

      {/* Hidden File Inputs */}
      <input
        ref={photoFileInputRef}
        type="file"
        accept="image/*"
        onChange={(e) => void handlePhotoFileChange(e)}
        className="hidden"
      />
      <input
        ref={referenceCameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        onChange={(e) => void handleReferencePhotoSelected(e)}
        className="hidden"
      />
      <input
        ref={referenceGalleryInputRef}
        type="file"
        accept="image/*"
        onChange={(e) => void handleReferencePhotoSelected(e)}
        className="hidden"
      />

      {/* Page Title & 2-Step Progress Indicator */}
      <div className="space-y-2.5">
        <div>
          <h2 className="text-[17px] font-bold text-slate-900 leading-snug text-balance">
            ស្កេន Serial &amp; ថតរូបភាពយោង LG RAC
          </h2>
          <p className="mt-1 text-xs text-slate-500 leading-relaxed">
            ផ្ទៀងផ្ទាត់ ២ ជំហាន៖ (១) ស្កេនលេខស៊េរី · (២) ថតរូបភាពទីតាំងលាង ឬ ដំឡើង
          </p>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div
            className={`rounded-xl border px-3 py-2 flex items-center gap-2 transition-colors ${
              isSerialValid
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-[#e8eff5] border-[#b8c7d9] text-[#1e293b]'
            }`}
          >
            <span
              className={`w-5 h-5 rounded-full text-[11px] font-bold flex items-center justify-center shrink-0 ${
                isSerialValid
                  ? 'bg-emerald-600 text-white'
                  : 'bg-[#2b5278] text-white'
              }`}
            >
              {isSerialValid ? '✓' : '1'}
            </span>
            <div className="min-w-0">
              <p className="text-[11px] font-bold leading-tight truncate">
                ជំហានទី ១ · Serial
              </p>
              <p className="text-[10px] opacity-80 truncate font-mono">
                {isSerialValid ? normalizedSerial : 'ស្កេន ឬ បញ្ចូល S/N'}
              </p>
            </div>
          </div>

          <div
            className={`rounded-xl border px-3 py-2 flex items-center gap-2 transition-colors ${
              referenceFile && isSerialValid
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : isSerialValid
                  ? 'bg-[#e8eff5] border-[#2b5278] text-[#1e293b]'
                  : 'bg-slate-50 border-slate-200 text-slate-500'
            }`}
          >
            <span
              className={`w-5 h-5 rounded-full text-[11px] font-bold flex items-center justify-center shrink-0 ${
                referenceFile && isSerialValid
                  ? 'bg-emerald-600 text-white'
                  : isSerialValid
                    ? 'bg-[#2b5278] text-white'
                    : 'bg-slate-300 text-slate-700'
              }`}
            >
              {referenceFile && isSerialValid ? '✓' : '2'}
            </span>
            <div className="min-w-0">
              <p className="text-[11px] font-bold leading-tight truncate">
                ជំហានទី ២ · Reference Photo
              </p>
              <p className="text-[10px] opacity-80 truncate">
                {!isSerialValid
                  ? 'ជាប់សោរ (Locked)'
                  : referenceFile
                    ? 'រួចរាល់ (Attached)'
                    : 'តម្រូវឱ្យថតរូបយោង'}
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Step 1A: Camera / Photo Barcode Scanner Viewport */}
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
          onDoubleClick={() => scrollMainViewToTop()}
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
          className={`touch-manipulation relative h-52 rounded-xl bg-slate-900 border border-slate-800 overflow-hidden flex flex-col items-center justify-center text-center ${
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
            <div className="pointer-events-none z-20 absolute bottom-2.5 inset-x-4 flex justify-center">
              <span className="px-3 py-1 rounded-full bg-black/70 backdrop-blur-sm text-[11px] font-medium text-white border border-white/15">
                {isOcrScanning
                  ? 'កំពុងអានអក្សរ... (Reading text)'
                  : 'តម្រង់កាមេរ៉ាលើ Barcode / QR / Serial'}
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

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => void handleOpenCameraScan()}
            onDoubleClick={() => scrollMainViewToTop()}
            disabled={isStartingCamera || isScanningPhoto}
            className={`touch-manipulation w-full min-h-[46px] px-4 py-2.5 rounded-xl text-xs font-bold flex items-center justify-center gap-2 active:scale-[0.98] transition-all disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2b5278] ${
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
            onDoubleClick={() => scrollMainViewToTop()}
            disabled={isScanningPhoto || isStartingCamera}
            className="touch-manipulation w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-white hover:bg-[#e8eff5] border border-[#8da4bc] text-[#1e293b] text-xs font-bold flex items-center justify-center gap-2 active:scale-[0.98] transition-all disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2b5278]"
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

      {/* Main Two-Step Verification Form */}
      <form
        onSubmit={handleSubmit}
        className="rounded-2xl bg-white border border-[#8da4bc]/50 shadow-sm p-4 space-y-4"
      >
        {/* Step 1: Serial Number */}
        <div className="space-y-3.5">
          <div className="flex items-center justify-between gap-2 border-b border-[#e2e8f0] pb-2">
            <p className="text-xs font-bold text-[#1e293b]">
              ជំហានទី ១ - លេខស៊េរីម៉ាស៊ីនត្រជាក់ (Step 1: Serial Number)
            </p>
            <span className="text-[11px] font-mono font-bold text-[#2b5278] tabular-nums shrink-0">
              {resolvedModel ? `${resolvedModel.code} · ` : ''}+{formattedPreviewPoints} Pts
            </span>
          </div>

          <div className="space-y-2">
            <label
              htmlFor="serial-number-input"
              className="block text-xs font-semibold text-slate-700"
            >
              លេខស៊េរីម៉ាស៊ីនត្រជាក់ (Serial Number) *
            </label>
            <div className="relative flex items-center">
              <input
                ref={serialInputRef}
                id="serial-number-input"
                type="text"
                value={serialNumber}
                onChange={(e) => {
                  const nextVal = e.target.value
                    .toUpperCase()
                    .replace(/^\s+/, '');
                  setSerialNumber(nextVal);
                  setScanAttemptFailed(false);
                  setErrorMessage(null);
                }}
                onBlur={() => {
                  if (serialNumber) {
                    setSerialNumber(extractSerialNumber(serialNumber));
                  }
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && isSerialValid) {
                    e.preventDefault();
                    advanceToStep2();
                  }
                }}
                placeholder="HS485040CA / 408KTHK00141"
                autoComplete="off"
                spellCheck={false}
                className={`w-full min-h-[48px] rounded-xl bg-slate-50 border pl-3.5 pr-11 py-2.5 text-sm font-mono uppercase tracking-wide text-slate-900 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:ring-1 transition-colors ${
                  serialInputStatus?.kind === 'error'
                    ? 'border-rose-500 focus:border-rose-500 focus:ring-rose-500'
                    : serialInputStatus?.kind === 'warning'
                      ? 'border-amber-500 focus:border-amber-500 focus:ring-amber-500'
                      : serialInputStatus?.kind === 'success'
                        ? 'border-emerald-500 focus:border-emerald-500 focus:ring-emerald-500'
                        : 'border-slate-300 focus:border-[#2b5278] focus:ring-[#2b5278]'
                }`}
              />
              {serialNumber && (
                <button
                  type="button"
                  onClick={() => {
                    setSerialNumber('');
                    setScanAttemptFailed(false);
                    setErrorMessage(null);
                  }}
                  onDoubleClick={() => scrollMainViewToTop()}
                  aria-label="Clear serial number"
                  className="touch-manipulation absolute right-1 min-w-[40px] min-h-[40px] flex items-center justify-center text-slate-400 hover:text-[#2b5278] transition-colors"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            {/* Direct Status Feedback Below Serial Number Input */}
            {serialInputStatus && (
              <div
                role={serialInputStatus.kind === 'success' ? 'status' : 'alert'}
                aria-live="polite"
                className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-semibold ${
                  serialInputStatus.kind === 'success'
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                    : serialInputStatus.kind === 'warning'
                      ? 'bg-amber-50 border-amber-300 text-amber-900'
                      : 'bg-rose-50 border-rose-200 text-rose-800'
                }`}
              >
                {serialInputStatus.kind === 'success' ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                ) : serialInputStatus.kind === 'warning' ? (
                  <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
                ) : (
                  <XCircle className="w-4 h-4 text-rose-600 shrink-0" />
                )}
                <span className="font-mono break-all">
                  {serialInputStatus.message}
                </span>
              </div>
            )}
          </div>
        </div>

        {/* Step 2: Mandatory Reference / Work Site Photo */}
        <div
          ref={step2ContainerRef}
          aria-disabled={!isSerialValid}
          className={`rounded-xl border p-3.5 space-y-3 transition-colors ${
            referenceFile && isSerialValid
              ? 'bg-emerald-50/40 border-emerald-300'
              : isSerialValid
                ? 'bg-[#e8eff5] border-[#2b5278]'
                : 'bg-slate-50 border-slate-200 opacity-85'
          }`}
        >
          <div className="flex items-start justify-between gap-2">
            <div className="space-y-0.5">
              <p className="text-xs font-bold text-[#1e293b]">
                ជំហានទី ២ - រូបភាពយោង (Reference Photo) *
              </p>
              <p className="text-[11px] text-slate-600 leading-relaxed">
                ថតរូបភាពយោង (Reference Photo) - កន្លែងលាងម៉ាស៊ីនត្រជាក់ ឬទីតាំងដំឡើង
                (Indoor/Outdoor Unit Site)
              </p>
            </div>
            {referencePreviewUrl && isSerialValid ? (
              <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 shrink-0">
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>រួចរាល់</span>
              </span>
            ) : !isSerialValid ? (
              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500 shrink-0">
                <Lock className="w-3.5 h-3.5" />
                <span>Locked</span>
              </span>
            ) : (
              <span className="text-[11px] font-bold text-amber-800 shrink-0">
                Required
              </span>
            )}
          </div>

          {!isSerialValid ? (
            <div className="rounded-lg bg-white/80 border border-dashed border-slate-300 px-3 py-3 text-center text-[11.5px] text-slate-500">
              {isDuplicateSerial
                ? 'លេខស៊េរីនោះមាននៅក្នុងប្រព័ន្ធរួចហើយ — សូមស្កេនលេខស៊េរីថ្មីដើម្បីដោះសោរជំហានទី ២'
                : 'សូមស្កេន ឬ បញ្ចូលលេខស៊េរីត្រឹមត្រូវក្នុងជំហានទី ១ ជាមុនសិន ដើម្បីដោះសោរជំហានទី ២'}
            </div>
          ) : !referencePreviewUrl ? (
            <div className="space-y-2">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <button
                  ref={step2PrimaryButtonRef}
                  type="button"
                  disabled={isCompressingRefPhoto || isSubmitting}
                  onClick={() => {
                    onHapticImpact('medium');
                    referenceCameraInputRef.current?.click();
                  }}
                  onDoubleClick={() => scrollMainViewToTop()}
                  className="touch-manipulation w-full min-h-[46px] px-4 py-2.5 rounded-xl bg-[#2b5278] hover:bg-[#1e3a5f] text-white text-xs font-bold flex items-center justify-center gap-2 shadow-2xs active:scale-[0.98] transition-all disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2b5278]"
                >
                  {isCompressingRefPhoto ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                      <span>កំពុងបង្រួមរូបភាព...</span>
                    </>
                  ) : (
                    <>
                      <Camera className="w-4 h-4 shrink-0" />
                      <span>ថតរូបភាពយោង (Take Photo)</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  disabled={isCompressingRefPhoto || isSubmitting}
                  onClick={() => {
                    onHapticImpact('light');
                    referenceGalleryInputRef.current?.click();
                  }}
                  onDoubleClick={() => scrollMainViewToTop()}
                  className="touch-manipulation w-full min-h-[46px] px-4 py-2.5 rounded-xl bg-white hover:bg-slate-50 border border-[#2b5278] text-[#2b5278] text-xs font-bold flex items-center justify-center gap-2 active:scale-[0.98] transition-all disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2b5278]"
                >
                  <FolderOpen className="w-4 h-4 shrink-0" />
                  <span>ជ្រើសពី Gallery</span>
                </button>
              </div>
              <p className="text-[10.5px] text-slate-600 text-center">
                រូបភាពនឹងត្រូវបង្រួមទំហំដោយស្វ័យប្រវត្តិ (Auto-compressed) មុនពេល Upload
              </p>
            </div>
          ) : (
            <div className="rounded-xl bg-white border border-[#b8c7d9] p-3 space-y-2.5">
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => setLightboxImageUrl(referencePreviewUrl)}
                  onDoubleClick={() => scrollMainViewToTop()}
                  aria-label="Inspect reference photo"
                  className="touch-manipulation group relative w-20 h-20 rounded-xl overflow-hidden border border-[#b8c7d9] shrink-0 bg-slate-100"
                >
                  <Image
                    src={referencePreviewUrl}
                    alt="Work site reference photo preview"
                    fill
                    sizes="80px"
                    unoptimized
                    referrerPolicy="no-referrer"
                    className="object-cover"
                  />
                  <span className="absolute bottom-1 right-1 w-6 h-6 rounded-md bg-slate-900/75 text-white flex items-center justify-center">
                    <ZoomIn className="w-3.5 h-3.5" />
                  </span>
                </button>

                <div className="flex-1 min-w-0 space-y-1">
                  <p className="text-xs font-bold text-slate-900 truncate">
                    រូបភាពយោងទីតាំងការងារ (Reference Photo)
                  </p>
                  <p className="text-[11px] text-slate-500 tabular-nums">
                    {referenceFile
                      ? `${Math.max(1, Math.round(referenceFile.size / 1024))} KB · Compressed JPEG`
                      : 'Ready'}
                  </p>
                  <p className="text-[10.5px] text-emerald-700 font-medium">
                    ចុចលើរូបភាពដើម្បីពង្រីកមើល (Tap to preview)
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button
                  ref={step2PrimaryButtonRef}
                  type="button"
                  disabled={isSubmitting || isCompressingRefPhoto}
                  onClick={() => {
                    onHapticImpact('light');
                    referenceCameraInputRef.current?.click();
                  }}
                  onDoubleClick={() => scrollMainViewToTop()}
                  className="touch-manipulation min-h-[44px] px-3 py-1.5 rounded-lg bg-[#e8eff5] hover:bg-[#dce6f0] border border-[#b8c7d9] text-[#1e293b] text-[11px] font-bold inline-flex items-center justify-center gap-1.5 transition-colors disabled:opacity-50"
                >
                  <RefreshCw className="w-3.5 h-3.5 text-[#2b5278]" />
                  <span>ថតម្តងទៀត (Retake)</span>
                </button>
                <button
                  type="button"
                  disabled={isSubmitting || isCompressingRefPhoto}
                  onClick={() => {
                    onHapticImpact('light');
                    referenceGalleryInputRef.current?.click();
                  }}
                  onDoubleClick={() => scrollMainViewToTop()}
                  className="touch-manipulation min-h-[44px] px-3 py-1.5 rounded-lg bg-white hover:bg-slate-50 border border-slate-300 text-slate-700 text-[11px] font-bold inline-flex items-center justify-center gap-1.5 transition-colors disabled:opacity-50"
                >
                  <FolderOpen className="w-3.5 h-3.5 text-[#2b5278]" />
                  <span>រើសរូបថ្មី (Gallery)</span>
                </button>
              </div>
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
        </div>

        {errorMessage && (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-xl bg-rose-50 border border-rose-200 px-3 py-2.5 text-xs text-rose-800"
          >
            <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
            <span className="leading-relaxed">{errorMessage}</span>
          </div>
        )}

        {/* Submit Button */}
        <button
          type="submit"
          disabled={!canSubmit}
          onDoubleClick={() => scrollMainViewToTop()}
          className="touch-manipulation w-full min-h-[50px] px-4 py-3 rounded-xl bg-gradient-to-r from-[#2b5278] via-[#325e87] to-[#386289] hover:brightness-105 active:scale-[0.98] transition-all text-white font-bold text-sm flex items-center justify-center gap-2 shadow-md shadow-[#2b5278]/20 disabled:opacity-45 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-offset-white focus-visible:ring-[#2b5278]"
        >
          {isSubmitting ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin shrink-0" />
              <span className="truncate">
                {uploadStatusText ?? 'កំពុង Upload & បញ្ជូនសំណើ...'}
              </span>
            </>
          ) : (
            <>
              <UploadCloud className="w-4 h-4 shrink-0" />
              <span>
                បញ្ជូនផ្ទៀងផ្ទាត់ · Pending +{formattedPreviewPoints} Pts
              </span>
            </>
          )}
        </button>

        {!canSubmit && !isSubmitting && isSerialValid && !referenceFile && (
          <p className="text-[11px] text-center text-amber-700 font-medium">
            សូមថត ឬ ជ្រើសរើសរូបភាពយោងក្នុងជំហានទី ២ ជាមុនសិន ទើបអាចបញ្ជូនបាន
          </p>
        )}
      </form>

      {/* Technician Submission History with Verification Status */}
      {installations.length > 0 && (
        <section
          aria-label="Recent submission history"
          className="rounded-2xl bg-white border border-[#d5e0ec] shadow-sm p-4 space-y-3"
        >
          <div className="flex items-center justify-between gap-2 border-b border-[#e2e8f0] pb-2.5">
            <h3 className="text-[15px] font-bold text-slate-900">
              ប្រវត្តិសំណើផ្ទៀងផ្ទាត់ (Submissions)
            </h3>
            <span className="text-[11px] font-semibold text-slate-500 tabular-nums">
              {installations.length} កំណត់ត្រា
            </span>
          </div>

          <div className="divide-y divide-[#e2e8f0]">
            {installations.slice(0, 8).map((item) => {
              const isApproved =
                item.status === 'successed' || item.status === 'verified';
              const isRejected = item.status === 'rejected';
              const fallbackCombined = sumPointsValue(
                item.basePoints,
                item.bonusPoints
              );
              const displayPts = isRejected
                ? 0
                : isApproved
                  ? item.totalPoints || item.pendingPoints || fallbackCombined
                  : item.pendingPoints ?? fallbackCombined;
              const thumbUrl = item.referenceImageUrl || item.referencePhotoUrl;

              return (
                <article
                  key={item.id}
                  className="py-3 first:pt-1 last:pb-1 flex items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    {thumbUrl ? (
                      <button
                        type="button"
                        onClick={() => setLightboxImageUrl(thumbUrl)}
                        onDoubleClick={() => scrollMainViewToTop()}
                        aria-label={`Inspect reference photo for ${item.serialNumber}`}
                        className="touch-manipulation relative w-12 h-12 rounded-xl overflow-hidden bg-[#e8eff5] border border-[#b8c7d9] shrink-0"
                      >
                        <Image
                          src={thumbUrl}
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
                        {item.modelCode} · {item.installedAt}
                      </p>
                      {isRejected && item.rejectionReason && (
                        <p className="text-[10.5px] text-rose-600 truncate mt-0.5">
                          មូលហេតុ៖ {item.rejectionReason}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="text-right shrink-0 flex flex-col items-end">
                    <p className="text-xs font-bold font-mono text-[#2b5278] tabular-nums">
                      {isRejected ? '0 Pts' : `+${formatPointsValue(displayPts)} Pts`}
                    </p>
                    {isApproved ? (
                      <span className="mt-1 inline-flex items-center gap-1 text-[10.5px] font-bold text-emerald-700">
                        <CheckCircle2 className="w-3 h-3" />
                        <span>Successed</span>
                      </span>
                    ) : isRejected ? (
                      <span className="mt-1 inline-flex items-center gap-1 text-[10.5px] font-bold text-rose-700">
                        <XCircle className="w-3 h-3" />
                        <span>Rejected</span>
                      </span>
                    ) : (
                      <span className="mt-1 inline-flex items-center gap-1 text-[10.5px] font-bold text-amber-800">
                        <Clock className="w-3 h-3" />
                        <span>Pending</span>
                      </span>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      )}

      {/* Fullscreen Photo Preview Lightbox */}
      <AnimatePresence>
        {lightboxImageUrl && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-4"
            onClick={() => setLightboxImageUrl(null)}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.96 }}
              onClick={(e) => e.stopPropagation()}
              className="relative w-full max-w-md rounded-2xl bg-slate-900 border border-slate-700 overflow-hidden shadow-2xl"
            >
              <button
                type="button"
                onClick={() => setLightboxImageUrl(null)}
                onDoubleClick={() => scrollMainViewToTop()}
                aria-label="Close photo preview"
                className="touch-manipulation absolute top-3 right-3 z-10 w-11 h-11 rounded-full bg-black/70 text-white flex items-center justify-center hover:bg-black"
              >
                <X className="w-4 h-4" />
              </button>
              <div className="relative w-full h-96 bg-slate-950">
                <Image
                  src={lightboxImageUrl}
                  alt="Verification photo preview"
                  fill
                  sizes="(max-width: 448px) 100vw, 448px"
                  unoptimized
                  referrerPolicy="no-referrer"
                  className="object-contain"
                />
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Pending Verification Confirmation Modal */}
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
                <div className="w-14 h-14 rounded-2xl bg-amber-50 border border-amber-300 flex items-center justify-center shadow-xs">
                  <Clock className="w-8 h-8 text-amber-700" />
                </div>
                <h3
                  id="claim-success-title"
                  className="mt-3 text-lg font-bold text-slate-900"
                >
                  បានបញ្ជូនសំណើផ្ទៀងផ្ទាត់!
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  រង់ចាំការអនុម័តពី Admin (Pending Verification)
                </p>
              </div>

              {confirmedClaim.referencePhotoUrl && (
                <div className="relative h-32 w-full rounded-2xl overflow-hidden border border-[#d5e0ec] bg-slate-100">
                  <Image
                    src={confirmedClaim.referencePhotoUrl}
                    alt="Uploaded work site reference"
                    fill
                    sizes="350px"
                    unoptimized
                    referrerPolicy="no-referrer"
                    className="object-cover"
                  />
                </div>
              )}

              <div className="rounded-2xl bg-gradient-to-b from-[#dfe6ed]/50 to-[#eef2f6] border border-[#8da4bc]/50 p-3.5 space-y-2.5 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-600">លេខស៊េរី (Serial)</span>
                  <span className="font-mono font-semibold text-slate-900">
                    {confirmedClaim.record.serialNumber}
                  </span>
                </div>
                <div className="border-t border-[#8da4bc]/40 pt-2.5 flex items-center justify-between gap-2">
                  <span className="text-slate-700 font-medium inline-flex items-center gap-1">
                    <Sparkles className="w-3.5 h-3.5 text-[#2b5278]" />
                    <span>ពិន្ទុរង់ចាំអនុម័ត (Pending)</span>
                  </span>
                  <span className="font-mono text-base font-bold text-amber-700 tabular-nums">
                    +{formatPointsValue(confirmedClaim.pendingPoints)} Pts
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2 text-[11px] text-slate-600">
                  <span>ពិន្ទុបច្ចុប្បន្ន (Current Balance)</span>
                  <span className="font-mono font-bold text-[#2b5278] tabular-nums">
                    {formatPointsValue(confirmedClaim.newBalance)} Pts
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => setConfirmedClaim(null)}
                  onDoubleClick={() => scrollMainViewToTop()}
                  className="touch-manipulation min-h-[44px] px-3 py-2.5 rounded-xl bg-gradient-to-b from-[#dfe6ed] to-[#c3d1e0] border border-[#8da4bc] text-[#1e293b] text-xs font-bold hover:brightness-95 transition-all"
                >
                  ស្កេនបន្ថែម
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setConfirmedClaim(null);
                    onNavigateHome();
                  }}
                  onDoubleClick={() => scrollMainViewToTop()}
                  className="touch-manipulation min-h-[44px] px-3 py-2.5 rounded-xl bg-gradient-to-r from-[#2b5278] to-[#386289] hover:brightness-105 text-white text-xs font-bold shadow-sm transition-all"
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
