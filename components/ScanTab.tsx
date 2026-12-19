'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Image from 'next/image';
import {
  AirVent,
  AlertCircle,
  Camera,
  CheckCircle2,
  Clock,
  Loader2,
  Lock,
  RotateCcw,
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
import {
  parsePromotionTimestampMs,
  resolveActivePromotionForModel, 
} from '@/lib/promoUtils';
import { scrollMainViewToTop } from '@/lib/scrollUtils';
import {
  lookupProductSerialModelInSupabase,
  uploadVerificationPhotoToSupabase,
} from '@/lib/supabaseClient';
import type {
  InstallationRecord,
  InstallationStatus,
  ProductSerialRecord,
  PromotionRecord,
  RacModel,
} from '@/types/club';

export interface ScanTabProps {
  technicianId?: string;
  racModels?: RacModel[];
  productSerials?: ProductSerialRecord[];
  promotions?: PromotionRecord[];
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

function isValidSerialFormat(normalized: string): boolean {
  if (!normalized) return false;
  if (IGNORED_SERIAL_WORDS.has(normalized)) return false;
  if (!/^[A-Z0-9-]{6,26}$/.test(normalized)) return false;
  if (!/[A-Z]/.test(normalized) || !/[0-9]/.test(normalized)) return false;
  return true;
}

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
  promotions,
  existingSerials,
  installations = [],
  onClaimSerial,
  onTriggerNativeScanner,
  onHapticImpact,
  onNavigateHome,
}: ScanTabProps) {
  const [promoClockMs, setPromoClockMs] = useState<number>(() => Date.now());
  const [serialNumber, setSerialNumber] = useState<string>('');
  const [isCameraActive, setIsCameraActive] = useState<boolean>(false);
  const [isStartingCamera, setIsStartingCamera] = useState<boolean>(false);
  const [isOcrScanning, setIsOcrScanning] = useState<boolean>(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [scanAttemptFailed, setScanAttemptFailed] = useState<boolean>(false);

  const [referenceFile, setReferenceFile] = useState<File | null>(null);
  const [referencePreviewUrl, setReferencePreviewUrl] = useState<string | null>(
    null
  );
  const [isStep2CameraActive, setIsStep2CameraActive] =
    useState<boolean>(false);
  const [isStartingStep2Camera, setIsStartingStep2Camera] =
    useState<boolean>(false);
  const [isCompressingRefPhoto, setIsCompressingRefPhoto] =
    useState<boolean>(false);
  const [referencePhotoError, setReferencePhotoError] = useState<string | null>(
    null
  );

  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [uploadStatusText, setUploadStatusText] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [confirmedClaim, setConfirmedClaim] = useState<{
    record: InstallationRecord;
    newBalance: number;
    referencePhotoUrl: string;
    creditedPoints: number;
  } | null>(null);
  const [lightboxImageUrl, setLightboxImageUrl] = useState<string | null>(null);

  const html5QrRef = useRef<Html5Qrcode | null>(null);
  const referencePhotoInputRef = useRef<HTMLInputElement | null>(null);
  const step2VideoRef = useRef<HTMLVideoElement | null>(null);
  const step2StreamRef = useRef<MediaStream | null>(null);

  const step2ContainerRef = useRef<HTMLDivElement | null>(null);
  const step2PrimaryButtonRef = useRef<HTMLButtonElement | null>(null);
  const lastAdvancedSerialRef = useRef<string>('');
  const isMountedRef = useRef<boolean>(true);
  const hasDecodedRef = useRef<boolean>(false);
  const ocrTimerRef = useRef<number | null>(null);
  const isOcrTickRunningRef = useRef<boolean>(false);
  const ocrWorkerRef = useRef<Awaited<
    ReturnType<typeof import('tesseract.js')['createWorker']>
  > | null>(null);

  useEffect(() => {
    if (!lightboxImageUrl && !confirmedClaim) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (lightboxImageUrl) {
        setLightboxImageUrl(null);
      } else if (confirmedClaim) {
        setConfirmedClaim(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [lightboxImageUrl, confirmedClaim]);

  const normalizedSerial = useMemo(
    () => extractSerialNumber(serialNumber),
    [serialNumber]
  );

  const [remoteLookupMatch, setRemoteLookupMatch] = useState<{
    serial: string;
    found: boolean;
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
    if (!normalizedSerial || !isValidSerialFormat(normalizedSerial) || localMatchedSerial) {
      return;
    }
    if (remoteLookupMatch?.serial === normalizedSerial) {
      return;
    }
    let cancelled = false;

    void lookupProductSerialModelInSupabase(normalizedSerial)
      .then((res) => {
        if (cancelled) return;
        setRemoteLookupMatch({
          serial: normalizedSerial,
          found: Boolean(res?.productSerial),
          productSerial: res?.productSerial,
          racModel: res?.racModel,
        });
      })
      .catch(() => {
        if (cancelled) return;
        setRemoteLookupMatch({
          serial: normalizedSerial,
          found: false,
        });
      });

    return () => {
      cancelled = true;
    };
  }, [normalizedSerial, localMatchedSerial, remoteLookupMatch?.serial]);

  const isCheckingRemote =
    Boolean(normalizedSerial) &&
    !localMatchedSerial &&
    isValidSerialFormat(normalizedSerial) &&
    remoteLookupMatch?.serial !== normalizedSerial;

  const matchedProductSerial =
    localMatchedSerial ??
    (remoteLookupMatch?.serial === normalizedSerial
      ? remoteLookupMatch.productSerial
      : undefined);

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

    return undefined;
  }, [
    normalizedSerial,
    matchedProductSerial,
    remoteLookupMatch,
    racModels,
  ]);

  const isDuplicateSerial = useMemo(() => {
    if (!normalizedSerial) return false;
    if (
      matchedProductSerial &&
      (matchedProductSerial.isClaimed ||
        matchedProductSerial.status?.toLowerCase().trim() === 'claimed')
    ) {
      return true;
    }
    return existingSerials.some(
      (s) => s.trim().toUpperCase() === normalizedSerial
    );
  }, [normalizedSerial, existingSerials, matchedProductSerial]);

  const isFormatValid = useMemo(
    () => isValidSerialFormat(normalizedSerial),
    [normalizedSerial]
  );

  const isSerialValid =
    isFormatValid &&
    Boolean(matchedProductSerial) &&
    !isDuplicateSerial &&
    !isCheckingRemote;

  useEffect(() => {
    const onVisibilityOrFocus = () => {
      if (document.visibilityState === 'visible') {
        setPromoClockMs(Date.now());
      }
    };
    const onFocus = () => setPromoClockMs(Date.now());
    document.addEventListener('visibilitychange', onVisibilityOrFocus);
    window.addEventListener('focus', onFocus);
    return () => {
      document.removeEventListener('visibilitychange', onVisibilityOrFocus);
      window.removeEventListener('focus', onFocus);
    };
  }, []);

  useEffect(() => {
    if (!promotions || promotions.length === 0) return;
    const nowMs = Date.now();
    let nearestDeltaMs: number | null = null;

    for (const promo of promotions) {
      if (promo.status === 'ended' || promo.status === 'expired') continue;
      if (promo.endedAt || promo.isActive === false) continue;

      const startMs = parsePromotionTimestampMs(promo.startDate, promo.timezone);
      const endMs = parsePromotionTimestampMs(promo.endDate, promo.timezone);
      if (promo.status === 'scheduled' && Number.isFinite(startMs)) {
        const delta = startMs - nowMs;
        if (delta <= 0) {
          nearestDeltaMs = 50;
          break;
        }
        if (nearestDeltaMs === null || delta < nearestDeltaMs) nearestDeltaMs = delta;
      }
      if (Number.isFinite(endMs)) {
        const delta = endMs - nowMs;
        if (delta <= 0) {
          nearestDeltaMs = 50;
          break;
        }
        if (nearestDeltaMs === null || delta < nearestDeltaMs) nearestDeltaMs = delta;
      }
    }

    if (nearestDeltaMs === null) return;
    const delay = Math.min(2_000_000_000, Math.max(50, nearestDeltaMs + 250));
    const timer = window.setTimeout(() => {
      setPromoClockMs(Date.now());
    }, delay);
    return () => window.clearTimeout(timer);
  }, [promotions]);

  const activePromoResolution = useMemo(() => {
    if (!resolvedModel || !promotions) return null;
    return resolveActivePromotionForModel(
      promotions,
      resolvedModel.code,
      promoClockMs
    );
  }, [resolvedModel, promotions, promoClockMs]);

  const effectiveBonusPoints = useMemo(() => {
    if (!resolvedModel) return 0;
    if (promotions !== undefined) {
      return activePromoResolution?.bonusPoints ?? 0;
    }
    return resolvedModel.bonusPoints;
  }, [resolvedModel, promotions, activePromoResolution]);

  const totalPreviewPoints =
    isSerialValid && resolvedModel
      ? sumPointsValue(resolvedModel.basePoints, effectiveBonusPoints)
      : 0;
  const formattedPreviewPoints = formatPointsValue(totalPreviewPoints);

  const serialInputStatus: {
    kind: 'error' | 'info' | 'success';
    message: string;
  } | null = useMemo(() => {
    const hasInput = serialNumber.trim().length > 0;
    if (!hasInput) {
      if (scanAttemptFailed) {
        return {
          kind: 'error',
          message: 'ខុសលេខស៊េរី — មិនអាចអានលេខស៊េរីបានទេ សូមស្កេនម្តងទៀត',
        };
      }
      return null;
    }

    if (!isFormatValid) {
      return {
        kind: 'error',
        message: 'ខុសលេខស៊េរី — ទម្រង់លេខស៊េរីមិនត្រឹមត្រូវទេ',
      };
    }

    if (isCheckingRemote) {
      return {
        kind: 'info',
        message: `កំពុងផ្ទៀងផ្ទាត់លេខស៊េរី ${normalizedSerial}...`,
      };
    }

    if (isDuplicateSerial) {
      return {
        kind: 'error',
        message:
          'លេខស៊េរីនេះមាននៅក្នុងប្រព័ន្ធរួចហើយ (Serial already claimed / approved)',
      };
    }

    if (!matchedProductSerial) {
      return {
        kind: 'error',
        message: `ខុសលេខស៊េរី — លេខស៊េរី ${normalizedSerial} មិនមានក្នុងបញ្ជីក្រុមហ៊ុនទេ`,
      };
    }

    return {
      kind: 'success',
      message: `បានស្កេនជោគជ័យ: ${normalizedSerial}`,
    };
  }, [
    serialNumber,
    scanAttemptFailed,
    isFormatValid,
    isCheckingRemote,
    isDuplicateSerial,
    matchedProductSerial,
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

  useEffect(() => {
    if (isSerialValid && normalizedSerial && lastAdvancedSerialRef.current !== normalizedSerial) {
      lastAdvancedSerialRef.current = normalizedSerial;
      advanceToStep2();
    } else if (!normalizedSerial) {
      lastAdvancedSerialRef.current = '';
    }
  }, [isSerialValid, normalizedSerial, advanceToStep2]);

  const stopStep2Camera = useCallback(() => {
    const stream = step2StreamRef.current;
    step2StreamRef.current = null;
    if (stream) {
      for (const track of stream.getTracks()) {
        try {
          track.stop();
        } catch {}
      }
    }
    if (step2VideoRef.current) {
      step2VideoRef.current.srcObject = null;
    }
    if (isMountedRef.current) {
      setIsStep2CameraActive(false);
      setIsStartingStep2Camera(false);
    }
  }, []);

  const clearReferencePhoto = useCallback(() => {
    stopStep2Camera();
    setReferencePreviewUrl((prev) => {
      if (prev && prev.startsWith('blob:')) {
        URL.revokeObjectURL(prev);
      }
      return null;
    });
    setReferenceFile(null);
    setReferencePhotoError(null);
    if (referencePhotoInputRef.current) {
      referencePhotoInputRef.current.value = '';
    }
  }, [stopStep2Camera]);

  const clearOcrTimer = useCallback(() => {
    if (ocrTimerRef.current !== null) {
      window.clearInterval(ocrTimerRef.current);
      ocrTimerRef.current = null;
    }
    isOcrTickRunningRef.current = false;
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
      } catch {}
      try {
        instance.clear();
      } catch {}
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
      stopStep2Camera();
      void stopCameraScanner();
      if (ocrWorkerRef.current) {
        void ocrWorkerRef.current.terminate().catch(() => {});
        ocrWorkerRef.current = null;
      }
    };
  }, [stopCameraScanner, stopStep2Camera]);

  useEffect(() => {
    if (!isStep2CameraActive || !step2VideoRef.current || !step2StreamRef.current) {
      return;
    }
    const videoEl = step2VideoRef.current;
    if (videoEl.srcObject !== step2StreamRef.current) {
      videoEl.srcObject = step2StreamRef.current;
    }
    void videoEl.play().catch(() => {});
  }, [isStep2CameraActive]);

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
      setPromoClockMs(Date.now());
      setSerialNumber(parsedSerial);
      setScanAttemptFailed(false);
      setErrorMessage(null);
      setCameraError(null);
      clearReferencePhoto();
    },
    [clearReferencePhoto]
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

  const startCameraOcrPolling = useCallback(() => {
    clearOcrTimer();
    ocrTimerRef.current = window.setInterval(async () => {
      if (!isMountedRef.current || hasDecodedRef.current) {
        clearOcrTimer();
        return;
      }
      if (isOcrTickRunningRef.current) return;
      const container = document.getElementById(READER_ELEMENT_ID);
      if (!container) return;

      const frame = captureFrameFromVideoElement(container);
      if (!frame) return;

      isOcrTickRunningRef.current = true;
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
      } finally {
        isOcrTickRunningRef.current = false;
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
    stopStep2Camera();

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

    if (openedNative) return;

    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices?.getUserMedia
    ) {
      setCameraError(
        'កម្មវិធីរុករកនេះមិនគាំទ្រការបើកកាមេរ៉ាផ្ទាល់ទេ — សូមបើកតាមកម្មវិធី Telegram ឬ ឧបករណ៍ដែលមានកាមេរ៉ា។'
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
        experimentalFeatures: { useBarCodeDetectorIfSupported: true },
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
          qrbox: (vw: number, vh: number) => {
            const width = Math.min(310, Math.max(190, Math.floor(vw * 0.88)));
            const height = Math.min(155, Math.max(95, Math.floor(vh * 0.62)));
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
        () => {}
      );

      if (isMountedRef.current) {
        setIsCameraActive(true);
        setIsStartingCamera(false);
        if (!hasDecodedRef.current) startCameraOcrPolling();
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
          'សិទ្ធិប្រើកាមេរ៉ាត្រូវបានបដិសេធ — សូមអនុញ្ញាតកាមេរ៉ាក្នុង Browser ឬ Telegram Settings។'
        );
      } else if (
        errName === 'NotFoundError' ||
        errMsg.toLowerCase().includes('not found') ||
        errMsg.toLowerCase().includes('no camera')
      ) {
        setCameraError('រកមិនឃើញកាមេរ៉ានៅលើឧបករណ៍នេះទេ។');
      } else {
        setCameraError(
          'មិនអាចបើកកាមេរ៉ាផ្ទាល់បានទេ — សូមពិនិត្យសិទ្ធិកាមេរ៉ា ហើយព្យាយាមម្តងទៀត។'
        );
      }
    }
  };

  const saveCapturedReferenceFile = useCallback(
    async (file: File) => {
      onHapticImpact('medium');
      setIsCompressingRefPhoto(true);
      try {
        const compressed = await compressMobileImage(file, {
          maxDimension: 1280,
          quality: 0.78,
          defaultName: 'jobsite-reference',
        });
        if (!isMountedRef.current) return;

        if (compressed.size > 5 * 1024 * 1024) {
          setReferencePhotoError(
            'ទំហំរូបភាពយោងលើសពី 5MB — សូមថតម្តងទៀត (Photo exceeds 5MB limit).'
          );
          return;
        }

        const nextPreviewUrl = URL.createObjectURL(compressed);
        setReferencePreviewUrl((prev) => {
          if (prev && prev.startsWith('blob:')) URL.revokeObjectURL(prev);
          return nextPreviewUrl;
        });
        setReferenceFile(compressed);
        setReferencePhotoError(null);
        onHapticImpact('light');
      } catch {
        if (isMountedRef.current) {
          setReferencePhotoError(
            'មិនអាចរៀបចំរូបភាពយោងបានទេ — សូមថតម្តងទៀត (Could not process image).'
          );
        }
      } finally {
        if (isMountedRef.current) setIsCompressingRefPhoto(false);
      }
    },
    [onHapticImpact]
  );

  const handleOpenStep2Camera = async () => {
    if (!isSerialValid || isCompressingRefPhoto || isSubmitting) return;

    onHapticImpact('medium');
    setReferencePhotoError(null);
    setErrorMessage(null);

    if (isStep2CameraActive || isStartingStep2Camera) {
      stopStep2Camera();
      return;
    }

    if (isCameraActive || isStartingCamera) {
      await stopCameraScanner();
    }

    if (
      typeof navigator !== 'undefined' &&
      navigator.mediaDevices?.getUserMedia
    ) {
      setIsStartingStep2Camera(true);
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: 'environment' },
            width: { ideal: 1280 },
            height: { ideal: 960 },
          },
          audio: false,
        });

        if (!isMountedRef.current) {
          for (const track of stream.getTracks()) track.stop();
          return;
        }

        step2StreamRef.current = stream;
        setIsStep2CameraActive(true);
        setIsStartingStep2Camera(false);
        return;
      } catch (err: unknown) {
        stopStep2Camera();
        if (!isMountedRef.current) return;

        const errName =
          err instanceof Error ? err.name : typeof err === 'string' ? err : '';
        const errMsg = err instanceof Error ? err.message : String(err ?? '');

        if (
          errName === 'NotAllowedError' ||
          errName === 'PermissionDeniedError' ||
          errMsg.toLowerCase().includes('permission')
        ) {
          setReferencePhotoError(
            'សិទ្ធិប្រើកាមេរ៉ាត្រូវបានបដិសេធ — សូមអនុញ្ញាតកាមេរ៉ាក្នុង Browser ឬ Telegram Settings ដើម្បីថតរូបផ្ទាល់។'
          );
          return;
        }

        if (
          errName === 'NotFoundError' ||
          errName === 'DevicesNotFoundError' ||
          errMsg.toLowerCase().includes('not found') ||
          errMsg.toLowerCase().includes('no camera')
        ) {
          setReferencePhotoError(
            'រកមិនឃើញកាមេរ៉ានៅលើឧបករណ៍នេះទេ — ជំហានទី ២ ត្រូវតែថតរូបជាក់ស្ដែងពីកាមេរ៉ាប៉ុណ្ណោះ។'
          );
          return;
        }

        // Fallback to native mobile rear camera capture ONLY on touch devices
        const isTouchMobile =
          typeof window !== 'undefined' &&
          ('ontouchstart' in window || navigator.maxTouchPoints > 0);
        if (isTouchMobile && referencePhotoInputRef.current) {
          referencePhotoInputRef.current.click();
          return;
        }

        setReferencePhotoError(
          'មិនអាចបើកកាមេរ៉ាផ្ទាល់បានទេ — សូមពិនិត្យសិទ្ធិកាមេរ៉ា ហើយសាកល្បងម្តងទៀត។'
        );
        return;
      }
    }

    const isTouchMobile =
      typeof window !== 'undefined' &&
      ('ontouchstart' in window || navigator.maxTouchPoints > 0);
    if (isTouchMobile && referencePhotoInputRef.current) {
      referencePhotoInputRef.current.click();
      return;
    }

    setReferencePhotoError(
      'កម្មវិធីរុករកនេះមិនគាំទ្រការបើកកាមេរ៉ាផ្ទាល់ទេ។'
    );
  };

  const handleCaptureStep2Frame = async () => {
    const video = step2VideoRef.current;
    if (!video || !video.videoWidth || !video.videoHeight) {
      setReferencePhotoError(
        'កាមេរ៉ាមិនទាន់រួចរាល់ទេ — សូមរង់ចាំបន្តិច រួចចុចថតម្តងទៀត។'
      );
      return;
    }

    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

    const blob = await new Promise<Blob | null>((resolve) => {
      canvas.toBlob((result) => resolve(result), 'image/jpeg', 0.88);
    });

    stopStep2Camera();

    if (!blob) {
      setReferencePhotoError(
        'មិនអាចថតរូបបានទេ — សូមបើកកាមេរ៉ាថតម្តងទៀត។'
      );
      return;
    }

    const capturedFile = new File(
      [blob],
      `jobsite-reference-${Date.now()}.jpg`,
      {
        type: 'image/jpeg',
        lastModified: Date.now(),
      }
    );

    await saveCapturedReferenceFile(capturedFile);
  };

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
        'ត្រូវតែថតរូបជាក់ស្ដែងពីកាមេរ៉ា (JPG, PNG, WebP) — Invalid image format.'
      );
      return;
    }

    // Reject stale gallery images on mobile browsers that fall back to file picker
    if (file.lastModified > 0 && Date.now() - file.lastModified > 3 * 60 * 1000) {
      setReferencePhotoError(
        'ត្រូវតែថតរូបជាក់ស្ដែង'
      );
      return;
    }

    await saveCapturedReferenceFile(file);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setReferencePhotoError(null);

    const trimmed = normalizedSerial;
    if (!trimmed || !isFormatValid || !matchedProductSerial) {
      setErrorMessage(
        'ខុសលេខស៊េរី — លេខស៊េរីនេះមិនត្រឹមត្រូវ ឬ មិនមានក្នុងបញ្ជីក្រុមហ៊ុនទេ'
      );
      return;
    }

    if (isDuplicateSerial) {
      setErrorMessage(
        'ខុសលេខស៊េរី — លេខស៊េរីនេះត្រូវបានស្កេន និងទាមទារពិន្ទុរួចហើយ (Serial already claimed)'
      );
      return;
    }

    if (!referenceFile) {
      setReferencePhotoError(
        'ជំហានទី ២៖ សូមថតរូបភាពយោងជាក់ស្ដែងពីកាមេរ៉ាជាមុនសិន'
      );
      return;
    }

    if (isCameraActive) await stopCameraScanner();
    if (isStep2CameraActive) stopStep2Camera();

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
    const bonusPoints = effectiveBonusPoints;
    const creditedPoints = sumPointsValue(basePoints, bonusPoints);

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
        'កំពុងបញ្ចូលពិន្ទុ... (Crediting points)'
      );

      // NO submissionStatus: 'pending' — claimSerialNumber auto-credits points,
      // marks the serial claimed, and returns the new balance.
      const result = await onClaimSerial({
        modelCode,
        modelName,
        serialNumber: trimmed,
        basePoints,
        bonusPoints,
        referencePhotoUrl: uploadedReferencePhotoUrl,
        referenceImageUrl: uploadedReferencePhotoUrl,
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
          creditedPoints,
        });
        setSerialNumber('');
        setScanAttemptFailed(false);
        clearReferencePhoto();
        onHapticImpact('heavy');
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
    <div className="space-y-4">
      <input
        ref={referencePhotoInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        onChange={(e) => void handleReferencePhotoSelected(e)}
        className="hidden"
      />

      <div className="space-y-2.5">
        <div>
          <h2 className="text-[17px] font-bold text-zinc-900 leading-snug text-balance">
            ស្កេន លេខកូដ
          </h2>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div
            className={`rounded-xl border px-3 py-2 flex items-center gap-2 transition-colors ${
              isSerialValid
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-[#FDF2F4] border-[#F3C6D0] text-zinc-900'
            }`}
          >
            <span
              className={`w-5 h-5 rounded-full text-[11px] font-bold flex items-center justify-center shrink-0 ${
                isSerialValid ? 'bg-emerald-600 text-white' : 'bg-[#A51438] text-white'
              }`}
            >
              {isSerialValid ? '✓' : '១'}
            </span>
            <div className="min-w-0">
              <p className="text-[11px] font-bold leading-tight truncate">
                ជំហានទី ១ · Serial
              </p>
            </div>
          </div>

          <div
            className={`rounded-xl border px-3 py-2 flex items-center gap-2 transition-colors ${
              referenceFile && isSerialValid
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : isSerialValid
                  ? 'bg-[#FDF2F4] border-[#A51438] text-zinc-900'
                  : 'bg-zinc-100 border-zinc-200 text-zinc-500'
            }`}
          >
            <span
              className={`w-5 h-5 rounded-full text-[11px] font-bold flex items-center justify-center shrink-0 ${
                referenceFile && isSerialValid
                  ? 'bg-emerald-600 text-white'
                  : isSerialValid
                    ? 'bg-[#A51438] text-white'
                    : 'bg-zinc-300 text-zinc-700'
              }`}
            >
              {referenceFile && isSerialValid ? '✓' : '២'}
            </span>
            <div className="min-w-0">
              <p className="text-[11px] font-bold leading-tight truncate">
                ជំហានទី ២ · Reference Photo
              </p>
            </div>
          </div>
        </div>
      </div>

      <section
        aria-label="Barcode camera scanner viewport"
        className="rounded-2xl bg-white border border-zinc-200 shadow-sm p-4 space-y-3.5"
      >
        <div
          onClick={() => void handleOpenCameraScan()}
          onDoubleClick={() => scrollMainViewToTop()}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              void handleOpenCameraScan();
            }
          }}
          aria-label={
            isCameraActive || isStartingCamera
              ? 'ចុចដើម្បីបិទកាមេរ៉ាស្កេន (Tap to stop camera)'
              : 'ចុចដើម្បីស្កេន Barcode'
          }
          className="touch-manipulation relative h-52 rounded-xl bg-zinc-950 border border-zinc-800 overflow-hidden flex flex-col items-center justify-center text-center cursor-pointer hover:border-[#E11D48]/60 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#A51438]"
        >
          <div
            id={READER_ELEMENT_ID}
            className={`absolute inset-0 w-full h-full ${
              isCameraActive || isStartingCamera ? 'block' : 'hidden'
            }`}
          />

          <span className="pointer-events-none z-20 absolute top-3.5 left-3.5 w-6 h-6 border-t-2 border-l-2 border-[#FB7185] rounded-tl-md" />
          <span className="pointer-events-none z-20 absolute top-3.5 right-3.5 w-6 h-6 border-t-2 border-r-2 border-[#FB7185] rounded-tr-md" />
          <span className="pointer-events-none z-20 absolute bottom-3.5 left-3.5 w-6 h-6 border-b-2 border-l-2 border-[#FB7185] rounded-bl-md" />
          <span className="pointer-events-none z-20 absolute bottom-3.5 right-3.5 w-6 h-6 border-b-2 border-r-2 border-[#FB7185] rounded-br-md" />

          <div
            aria-hidden="true"
            className={`pointer-events-none z-20 absolute inset-x-5 top-7 bottom-7 overflow-hidden transition-opacity duration-200 ${
              isCameraActive ? 'opacity-100' : 'opacity-45'
            }`}
          >
            <div className="h-full w-full relative">
              <div className="animate-scan-beam h-[2px] w-full bg-gradient-to-r from-transparent via-[#E11D48] to-transparent shadow-[0_0_12px_#E11D48]" />
            </div>
          </div>

          {!isCameraActive && (
            <div className="relative z-10 flex flex-col items-center px-6">
              <div
                className={`w-12 h-12 rounded-2xl flex items-center justify-center border transition-colors ${
                  isStartingCamera
                    ? 'bg-[#A51438]/30 border-[#FB7185]/60 text-[#FDA4AF]'
                    : 'bg-zinc-800 border-zinc-700 text-zinc-200'
                }`}
              >
                {isStartingCamera ? (
                  <Loader2 className="w-6 h-6 animate-spin" />
                ) : (
                  <ScanBarcode className="w-6 h-6" strokeWidth={1.8} />
                )}
              </div>
              <p className="mt-3 text-xs font-medium text-zinc-200 max-w-[260px] leading-relaxed">
                {isStartingCamera
                  ? 'កំពុងស្នើសុំបើកកាមេរ៉ាក្រោយ...'
                  : 'ចុចដើម្បីស្កេន Barcode'}
              </p>
            </div>
          )}

          {isCameraActive && (
            <div className="pointer-events-none z-20 absolute bottom-2.5 inset-x-4 flex justify-center">
              <span className="px-3 py-1 rounded-full bg-black/70 backdrop-blur-sm text-[11px] font-medium text-white border border-white/15">
                {isOcrScanning
                  ? 'កំពុងអានអក្សរ... (ចុចលើអេក្រង់ដើម្បីបិទ)'
                  : 'តម្រង់លើ Barcode / QR / Serial (ចុចដើម្បីបិទ)'}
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

        {serialInputStatus && (
          <div
            role={serialInputStatus.kind === 'error' ? 'alert' : 'status'}
            aria-live="polite"
            className={`flex items-start gap-2.5 rounded-xl border px-3 py-2.5 text-xs font-semibold ${
              serialInputStatus.kind === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : serialInputStatus.kind === 'info'
                  ? 'bg-[#FDF2F4] border-[#F3C6D0] text-zinc-900'
                  : 'bg-rose-50 border-rose-200 text-rose-800'
            }`}
          >
            {serialInputStatus.kind === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
            ) : serialInputStatus.kind === 'info' ? (
              <Loader2 className="w-4 h-4 text-[#A51438] animate-spin shrink-0 mt-0.5" />
            ) : (
              <XCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
            )}
            <div className="flex-1 min-w-0 space-y-0.5">
              <p className="break-words">{serialInputStatus.message}</p>
              {isSerialValid && resolvedModel && (
                <p className="text-[11px] font-medium text-emerald-700 font-mono">
                  {resolvedModel.code}
                  {resolvedModel.displayName || resolvedModel.name
                    ? ` · ${resolvedModel.displayName || resolvedModel.name}`
                    : ''}{' '}
                  · +{formattedPreviewPoints} Pts
                  {effectiveBonusPoints > 0 &&
                    ` (${formatPointsValue(resolvedModel.basePoints)} + ${formatPointsValue(effectiveBonusPoints)} Promo)`}
                </p>
              )}
            </div>
            {serialNumber && (
              <button
                type="button"
                onClick={() => {
                  setSerialNumber('');
                  setScanAttemptFailed(false);
                  setErrorMessage(null);
                  clearReferencePhoto();
                }}
                onDoubleClick={() => scrollMainViewToTop()}
                aria-label="Clear scanned serial"
                className="touch-manipulation w-7 h-7 rounded-lg flex items-center justify-center text-zinc-500 hover:text-zinc-800 hover:bg-black/5 transition-colors shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        )}
      </section>

      <form
        onSubmit={handleSubmit}
        className="rounded-2xl bg-white border border-zinc-200 shadow-sm p-4 space-y-4"
      >
        <div
          ref={step2ContainerRef}
          aria-disabled={!isSerialValid}
          className={`rounded-xl border p-3.5 space-y-3 transition-colors ${
            referenceFile && isSerialValid
              ? 'bg-emerald-50/40 border-emerald-300'
              : isSerialValid
                ? 'bg-[#FDF2F4] border-[#A51438]'
                : 'bg-zinc-50 border-zinc-200'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-bold text-zinc-900">
              ជំហានទី ២ - រូបភាពយោង *
            </p>
            {referencePreviewUrl && isSerialValid ? (
              <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 shrink-0">
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>រួចរាល់</span>
              </span>
            ) : !isSerialValid ? (
              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-zinc-500 shrink-0">
                <Lock className="w-3.5 h-3.5" />
                <span>Locked</span>
              </span>
            ) : (
              <span className="text-[11px] font-bold text-[#A51438] shrink-0">
                Required
              </span>
            )}
          </div>

          <div className="rounded-lg bg-amber-50/90 border border-amber-200/90 px-3 py-2 flex items-start gap-2 text-[11px] font-semibold text-amber-900">
            <AlertCircle className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" />
            <span className="leading-snug">
              ត្រូវថតរូបជាក់ស្ដែង
            </span>
          </div>

          {!isSerialValid ? (
            <div className="relative h-48 rounded-xl bg-zinc-950 border border-zinc-800 overflow-hidden flex flex-col items-center justify-center text-center opacity-80">
              <span className="pointer-events-none z-20 absolute top-3 left-3 w-5 h-5 border-t-2 border-l-2 border-[#FB7185] rounded-tl-md" />
              <span className="pointer-events-none z-20 absolute top-3 right-3 w-5 h-5 border-t-2 border-r-2 border-[#FB7185] rounded-tr-md" />
              <span className="pointer-events-none z-20 absolute bottom-3 left-3 w-5 h-5 border-b-2 border-l-2 border-[#FB7185] rounded-bl-md" />
              <span className="pointer-events-none z-20 absolute bottom-3 right-3 w-5 h-5 border-b-2 border-r-2 border-[#FB7185] rounded-br-md" />

              <div className="relative z-10 flex flex-col items-center px-5">
                <div className="w-11 h-11 rounded-2xl bg-zinc-800 border border-zinc-700 text-zinc-300 flex items-center justify-center">
                  <Lock className="w-5 h-5" />
                </div>
                <p className="mt-3 text-xs font-medium text-zinc-200 max-w-[260px] leading-relaxed">
                  សូមស្កេនលេខស៊េរីត្រឹមត្រូវក្នុងជំហានទី ១ ជាមុនសិន ដើម្បីដោះសោជំហានទី ២
                </p>
              </div>
            </div>
          ) : isStep2CameraActive ? (
            <div className="relative h-56 rounded-xl bg-zinc-950 border border-[#A51438]/70 overflow-hidden flex flex-col items-center justify-center">
              <video
                ref={step2VideoRef}
                autoPlay
                playsInline
                muted
                className="absolute inset-0 w-full h-full object-cover"
              />

              <span className="pointer-events-none z-20 absolute top-3 left-3 w-5 h-5 border-t-2 border-l-2 border-[#FB7185] rounded-tl-md" />
              <span className="pointer-events-none z-20 absolute top-3 right-3 w-5 h-5 border-t-2 border-r-2 border-[#FB7185] rounded-tr-md" />
              <span className="pointer-events-none z-20 absolute bottom-3 left-3 w-5 h-5 border-b-2 border-l-2 border-[#FB7185] rounded-bl-md" />
              <span className="pointer-events-none z-20 absolute bottom-3 right-3 w-5 h-5 border-b-2 border-r-2 border-[#FB7185] rounded-br-md" />

              <div className="z-20 absolute bottom-3 inset-x-3 flex items-center justify-center gap-2.5">
                <button
                  type="button"
                  onClick={stopStep2Camera}
                  onDoubleClick={() => scrollMainViewToTop()}
                  aria-label="បិទកាមេរ៉ា"
                  className="touch-manipulation min-h-[40px] px-3.5 rounded-full bg-zinc-900/80 hover:bg-zinc-900 text-white border border-white/20 text-xs font-bold inline-flex items-center gap-1.5 backdrop-blur-sm transition-colors"
                >
                  <X className="w-3.5 h-3.5" />
                  <span>បិទ</span>
                </button>

                <button
                  type="button"
                  onClick={() => void handleCaptureStep2Frame()}
                  onDoubleClick={() => scrollMainViewToTop()}
                  className="touch-manipulation min-h-[40px] px-5 rounded-full bg-[#A51438] hover:bg-[#8A0D2B] active:scale-[0.97] text-white border border-white/30 text-xs font-bold inline-flex items-center gap-1.5 shadow-lg transition-all"
                >
                  <Camera className="w-4 h-4" />
                  <span>ថតរូប</span>
                </button>
              </div>
            </div>
          ) : referencePreviewUrl ? (
            <div className="space-y-2.5">
              <div
                onClick={() => setLightboxImageUrl(referencePreviewUrl)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setLightboxImageUrl(referencePreviewUrl);
                  }
                }}
                aria-label="ពង្រីកមើលរូបភាពយោង"
                className="touch-manipulation relative h-48 rounded-xl bg-zinc-950 border border-zinc-800 overflow-hidden cursor-pointer hover:border-[#E11D48]/60 transition-colors"
              >
                <span className="pointer-events-none z-20 absolute top-3 left-3 w-5 h-5 border-t-2 border-l-2 border-[#FB7185] rounded-tl-md" />
                <span className="pointer-events-none z-20 absolute top-3 right-3 w-5 h-5 border-t-2 border-r-2 border-[#FB7185] rounded-tr-md" />
                <span className="pointer-events-none z-20 absolute bottom-3 left-3 w-5 h-5 border-b-2 border-l-2 border-[#FB7185] rounded-bl-md" />
                <span className="pointer-events-none z-20 absolute bottom-3 right-3 w-5 h-5 border-b-2 border-r-2 border-[#FB7185] rounded-br-md" />

                <Image
                  src={referencePreviewUrl}
                  alt="Work site reference photo preview"
                  fill
                  sizes="(max-width: 448px) 100vw, 400px"
                  unoptimized
                  referrerPolicy="no-referrer"
                  className="object-cover"
                />
                <span className="pointer-events-none z-20 absolute bottom-2.5 right-2.5 w-7 h-7 rounded-lg bg-zinc-900/80 text-white flex items-center justify-center border border-white/15">
                  <ZoomIn className="w-3.5 h-3.5" />
                </span>
              </div>

              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-semibold text-emerald-700 inline-flex items-center gap-1">
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                  <span>អ្នកបានថតរូបភាពដោយជោគជ័យ</span>
                </p>
                <button
                  type="button"
                  onClick={() => void handleOpenStep2Camera()}
                  onDoubleClick={() => scrollMainViewToTop()}
                  disabled={isCompressingRefPhoto || isSubmitting}
                  className="touch-manipulation min-h-[34px] px-3 rounded-lg bg-white hover:bg-[#FDF2F4] border border-zinc-200 hover:border-[#A51438]/40 text-[11.5px] font-bold text-[#A51438] inline-flex items-center gap-1.5 shrink-0 transition-colors disabled:opacity-50"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>ថតរូបម្តងទៀត</span>
                </button>
              </div>
            </div>
          ) : (
            <button
              ref={step2PrimaryButtonRef}
              type="button"
              onClick={() => void handleOpenStep2Camera()}
              onDoubleClick={() => scrollMainViewToTop()}
              disabled={isCompressingRefPhoto || isSubmitting || isStartingStep2Camera}
              className="touch-manipulation w-full relative h-48 rounded-xl bg-zinc-950 border border-zinc-800 overflow-hidden flex flex-col items-center justify-center text-center cursor-pointer hover:border-[#E11D48]/60 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#A51438] disabled:opacity-75"
            >
              <span className="pointer-events-none z-20 absolute top-3 left-3 w-5 h-5 border-t-2 border-l-2 border-[#FB7185] rounded-tl-md" />
              <span className="pointer-events-none z-20 absolute top-3 right-3 w-5 h-5 border-t-2 border-r-2 border-[#FB7185] rounded-tr-md" />
              <span className="pointer-events-none z-20 absolute bottom-3 left-3 w-5 h-5 border-b-2 border-l-2 border-[#FB7185] rounded-bl-md" />
              <span className="pointer-events-none z-20 absolute bottom-3 right-3 w-5 h-5 border-b-2 border-r-2 border-[#FB7185] rounded-br-md" />

              <div className="relative z-10 flex flex-col items-center px-5">
                <div className="w-12 h-12 rounded-2xl bg-zinc-800 border border-[#A51438]/50 text-[#FDA4AF] flex items-center justify-center">
                  {isCompressingRefPhoto || isStartingStep2Camera ? (
                    <Loader2 className="w-5 h-5 animate-spin" />
                  ) : (
                    <Camera className="w-5 h-5" strokeWidth={1.9} />
                  )}
                </div>
                <p className="mt-3 text-xs font-bold text-white max-w-[260px] leading-relaxed">
                  {isCompressingRefPhoto
                    ? 'កំពុងបង្រួមរូបភាព...'
                    : isStartingStep2Camera
                      ? 'កំពុងស្នើសុំបើកកាមេរ៉ាថតរូប...'
                      : 'ចុចដើម្បីបើកកាមេរ៉ាថតរូប'}
                </p>
                <span className="mt-1.5 inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-white/10 border border-white/15 text-[10.5px] font-medium text-zinc-300">
                  ថតផ្ទាល់ពីកាមេរ៉ាប៉ុណ្ណោះ
                </span>
              </div>
            </button>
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

        <button
          type="submit"
          disabled={!canSubmit}
          onDoubleClick={() => scrollMainViewToTop()}
          className="touch-manipulation w-full min-h-[50px] px-4 py-3 rounded-xl bg-[#A51438] hover:bg-[#8A0D2B] active:scale-[0.98] transition-all text-white font-bold text-sm flex items-center justify-center gap-2 shadow-md shadow-[#A51438]/20 disabled:opacity-45 disabled:cursor-not-allowed"
        >
          {isSubmitting ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin shrink-0" />
              <span className="truncate">
                {uploadStatusText ?? 'កំពុង Upload & បញ្ចូលពិន្ទុ...'}
              </span>
            </>
          ) : (
            <>
              <UploadCloud className="w-4 h-4 shrink-0" />
              <span>
                បញ្ជាក់ និង ទទួលបាន +{formattedPreviewPoints} Pts
              </span>
            </>
          )}
        </button>
      </form>

      {installations.length > 0 && (
        <section
          aria-label="Recent submission history"
          className="rounded-2xl bg-white border border-zinc-200 shadow-sm p-4 space-y-3"
        >
          <div className="flex items-center justify-between gap-2 border-b border-zinc-200 pb-2.5">
            <h3 className="text-[15px] font-bold text-zinc-900">
              ប្រវត្តិដំឡើង
            </h3>
            <span className="text-[11px] font-semibold text-zinc-500 tabular-nums">
              {installations.length} កំណត់ត្រា
            </span>
          </div>

          <div className="divide-y divide-zinc-200">
            {installations.slice(0, 8).map((item) => {
              const isCompleted =
                item.status === 'approved' ||
                item.status === 'successed' ||
                item.status === 'verified';
              const isRejected = item.status === 'rejected';
              const fallbackCombined = sumPointsValue(
                item.basePoints,
                item.bonusPoints
              );
              const awardedPts =
                item.pointsAwarded && item.pointsAwarded > 0
                  ? item.pointsAwarded
                  : item.totalPoints > 0
                    ? item.totalPoints
                    : item.pendingPoints && item.pendingPoints > 0
                      ? item.pendingPoints
                      : fallbackCombined;
              const rejectReason = item.rejectReason || item.rejectionReason;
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
                        className="touch-manipulation relative w-12 h-12 rounded-xl overflow-hidden bg-zinc-50 border border-zinc-200 shrink-0"
                      >
                        <Image
                          src={thumbUrl}
                          alt={item.serialNumber}
                          fill
                          sizes="48px"
                          loading="lazy"
                          decoding="async"
                          unoptimized
                          referrerPolicy="no-referrer"
                          className="object-cover"
                        />
                      </button>
                    ) : (
                      <div className="w-12 h-12 rounded-xl bg-[#FDF2F4] border border-[#F3C6D0] flex items-center justify-center shrink-0">
                        <AirVent
                          className="w-5 h-5 text-[#A51438]"
                          strokeWidth={1.8}
                        />
                      </div>
                    )}

                    <div className="min-w-0">
                      <p className="text-xs font-bold text-zinc-900 font-mono truncate">
                        {item.serialNumber}
                      </p>
                      <p className="text-[11px] text-zinc-500 truncate mt-0.5">
                        {item.modelCode} · {item.installedAt}
                      </p>
                      {isRejected && rejectReason && (
                        <p className="text-[10.5px] text-[#A51438] truncate mt-0.5">
                          មូលហេតុ៖ {rejectReason}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="text-right shrink-0 flex flex-col items-end">
                    <p
                      className={`text-xs font-bold font-mono tabular-nums ${
                        isRejected ? 'text-[#A51438]' : 'text-emerald-700'
                      }`}
                    >
                      {isRejected
                        ? `-${formatPointsValue(awardedPts)} Pts`
                        : `+${formatPointsValue(awardedPts)} Pts`}
                    </p>
                    {isCompleted ? (
                      <span className="mt-1 inline-flex items-center gap-1 text-[10.5px] font-bold text-emerald-700">
                        <CheckCircle2 className="w-3 h-3" />
                        <span>បានអនុម័ត</span>
                      </span>
                    ) : isRejected ? (
                      <span className="mt-1 inline-flex items-center gap-1 text-[10.5px] font-bold text-[#A51438]">
                        <XCircle className="w-3 h-3" />
                        <span>បានបដិសេធ</span>
                      </span>
                    ) : (
                      <span className="mt-1 inline-flex items-center gap-1 text-[10.5px] font-bold text-amber-700">
                        <Clock className="w-3 h-3" />
                        <span>កំពុងពិនិត្យ</span>
                      </span>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      )}

      <AnimatePresence>
        {lightboxImageUrl && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 bg-zinc-950/85 backdrop-blur-sm flex items-center justify-center p-4"
            onClick={() => setLightboxImageUrl(null)}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.96 }}
              onClick={(e) => e.stopPropagation()}
              className="relative w-full max-w-md rounded-2xl bg-zinc-900 border border-zinc-700 overflow-hidden shadow-2xl"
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
              <div className="relative w-full h-96 bg-zinc-950">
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

      <AnimatePresence>
        {confirmedClaim && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 bg-zinc-950/55 backdrop-blur-sm flex items-end sm:items-center justify-center p-4"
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
              className="w-full max-w-sm rounded-3xl bg-white border border-zinc-200 p-5 shadow-2xl space-y-4"
            >
              <div className="flex flex-col items-center text-center">
                <div className="w-14 h-14 rounded-2xl bg-emerald-50 border border-emerald-300 flex items-center justify-center shadow-xs">
                  <CheckCircle2 className="w-8 h-8 text-emerald-700" />
                </div>
                <h3
                  id="claim-success-title"
                  className="mt-3 text-lg font-bold text-zinc-900"
                >
                  ផ្ទៀងផ្ទាត់ជោគជ័យ!
                </h3>
                <p className="text-xs text-zinc-500 mt-0.5">
                  ពិន្ទុបានបញ្ចូលភ្លាមៗ (Points credited automatically)
                </p>
              </div>

              {confirmedClaim.referencePhotoUrl && (
                <div className="relative h-32 w-full rounded-2xl overflow-hidden border border-zinc-200 bg-zinc-100">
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

              <div className="rounded-2xl bg-zinc-50 border border-zinc-200 p-3.5 space-y-2.5 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-zinc-600">លេខស៊េរី (Serial)</span>
                  <span className="font-mono font-semibold text-zinc-900">
                    {confirmedClaim.record.serialNumber}
                  </span>
                </div>
                <div className="border-t border-zinc-200 pt-2.5 flex items-center justify-between gap-2">
                  <span className="text-zinc-700 font-medium inline-flex items-center gap-1">
                    <Sparkles className="w-3.5 h-3.5 text-emerald-600" />
                    <span>ពិន្ទុទទួលបាន (Points Added)</span>
                  </span>
                  <span className="font-mono text-base font-bold text-emerald-700 tabular-nums">
                    +{formatPointsValue(confirmedClaim.creditedPoints)} Pts
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2 text-[11px] text-zinc-600">
                  <span>ពិន្ទុសរុបបច្ចុប្បន្ន (New Balance)</span>
                  <span className="font-mono font-bold text-emerald-700 tabular-nums">
                    {formatPointsValue(confirmedClaim.newBalance)} Pts
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => setConfirmedClaim(null)}
                  onDoubleClick={() => scrollMainViewToTop()}
                  className="touch-manipulation min-h-[44px] px-3 py-2.5 rounded-xl bg-zinc-100 hover:bg-zinc-200 border border-zinc-300 text-zinc-900 text-xs font-bold transition-all"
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
                  className="touch-manipulation min-h-[44px] px-3 py-2.5 rounded-xl bg-[#A51438] hover:bg-[#8A0F2E] text-white text-xs font-bold shadow-sm transition-all"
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