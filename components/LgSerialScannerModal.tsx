'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Camera,
  CheckCircle2,
  Loader2,
  ScanBarcode,
  X,
} from 'lucide-react';
import type { Html5Qrcode } from 'html5-qrcode';
import {
  extractValidLgSerial,
  LG_STRICT_SERIAL_REGEX,
} from '@/lib/lgSerialValidator';
import { scrollMainViewToTop } from '@/lib/scrollUtils';

interface BarcodeDetectorResult {
  rawValue?: string;
}

interface BarcodeDetectorInstance {
  detect: (source: CanvasImageSource) => Promise<BarcodeDetectorResult[]>;
}

interface BarcodeDetectorConstructor {
  new (options?: { formats?: string[] }): BarcodeDetectorInstance;
}

interface TesseractWorkerLike {
  recognize: (
    image: CanvasImageSource
  ) => Promise<{ data: { text: string; confidence?: number } }>;
  terminate: () => Promise<unknown>;
}

export interface LgSerialScannerModalProps {
  onClose: () => void;
  onSerialCaptured: (serial: string, rawContext?: string) => void;
  onHapticImpact?: (style?: 'light' | 'medium' | 'heavy') => void;
}

const SCAN_INTERVAL_MS = 600;
const MANUAL_PHOTO_SCANNER_ID = 'lg-modal-frame-barcode-helper';

export default function LgSerialScannerModal({
  onClose,
  onSerialCaptured,
  onHapticImpact,
}: LgSerialScannerModalProps) {
  const [isInitializingCamera, setIsInitializingCamera] = useState(true);
  const [cameraReady, setCameraReady] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);
  const [pendingCandidate, setPendingCandidate] = useState<string | null>(null);
  const [capturedSerial, setCapturedSerial] = useState<string | null>(null);
  const [isManualCapturing, setIsManualCapturing] = useState(false);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const workerRef = useRef<TesseractWorkerLike | null>(null);
  const barcodeDetectorRef = useRef<BarcodeDetectorInstance | null>(null);
  const html5ScannerRef = useRef<Html5Qrcode | null>(null);

  const isMountedRef = useRef(true);
  const hasCapturedRef = useRef(false);
  const isScanningFrameRef = useRef(false);
  const timerRef = useRef<number | null>(null);
  const lastCandidateRef = useRef<string | null>(null);
  const consecutiveMatchesRef = useRef<number>(0);

  const stopMediaTracks = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }

    const stream = streamRef.current;
    if (stream) {
      stream.getTracks().forEach((track) => {
        try {
          track.stop();
        } catch {
          // Ignore already-stopped track errors
        }
      });
      streamRef.current = null;
    }

    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, []);

  const cleanupResources = useCallback(async () => {
    stopMediaTracks();

    const worker = workerRef.current;
    workerRef.current = null;
    if (worker) {
      try {
        await worker.terminate();
      } catch {
        // Ignore worker termination errors
      }
    }

    const html5Scanner = html5ScannerRef.current;
    html5ScannerRef.current = null;
    if (html5Scanner) {
      try {
        html5Scanner.clear();
      } catch {
        // Ignore DOM clear errors
      }
    }

    barcodeDetectorRef.current = null;
  }, [stopMediaTracks]);

  const triggerSuccessfulCapture = useCallback(
    (validSerial: string, rawContext?: string) => {
      if (hasCapturedRef.current) return;
      hasCapturedRef.current = true;

      // Immediately stop camera media tracks on confirmation
      stopMediaTracks();
      setCapturedSerial(validSerial);
      setPendingCandidate(null);
      setModalError(null);

      // Visual & Haptic feedback
      if (
        typeof navigator !== 'undefined' &&
        typeof navigator.vibrate === 'function'
      ) {
        try {
          navigator.vibrate(100);
        } catch {
          // Ignore blocked vibrate calls
        }
      }
      onHapticImpact?.('medium');

      window.setTimeout(() => {
        void cleanupResources();
        if (isMountedRef.current) {
          onSerialCaptured(validSerial, rawContext);
        }
      }, 220);
    },
    [cleanupResources, onHapticImpact, onSerialCaptured, stopMediaTracks]
  );

  const captureCroppedCenterFrame = useCallback((): HTMLCanvasElement | null => {
    const video = videoRef.current;
    if (!video || video.readyState < 2 || !video.videoWidth || !video.videoHeight) {
      return null;
    }

    const canvas = canvasRef.current ?? document.createElement('canvas');
    canvasRef.current = canvas;

    // Crop the focused central rectangular region where user aligns LG Serial Number
    const vw = video.videoWidth;
    const vh = video.videoHeight;
    const cropW = Math.round(vw * 0.84);
    const cropH = Math.round(vh * 0.42);
    const cropX = Math.round((vw - cropW) / 2);
    const cropY = Math.round((vh - cropH) / 2);

    canvas.width = Math.max(320, cropW);
    canvas.height = Math.max(140, cropH);

    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return null;

    ctx.drawImage(video, cropX, cropY, cropW, cropH, 0, 0, canvas.width, canvas.height);
    return canvas;
  }, []);

  const analyzeCanvasFrame = useCallback(
    async (
      canvas: HTMLCanvasElement,
      options: { allowSingleFrameFallback?: boolean } = {}
    ): Promise<{
      serial: string | null;
      source: 'barcode' | 'ocr' | null;
      confidence: number;
      rawText?: string;
    }> => {
      // 1. Native BarcodeDetector pass (instant + high confidence)
      if (barcodeDetectorRef.current) {
        try {
          const barcodes = await barcodeDetectorRef.current.detect(canvas);
          for (const item of barcodes) {
            const raw = item.rawValue?.trim();
            if (!raw) continue;
            const valid = extractValidLgSerial(raw);
            if (valid) {
              return {
                serial: valid,
                source: 'barcode',
                confidence: 99,
                rawText: raw,
              };
            }
          }
        } catch {
          // Continue to html5-qrcode / OCR
        }
      } else if (options.allowSingleFrameFallback && html5ScannerRef.current) {
        // Fallback single-frame barcode scan on manual capture for browsers without BarcodeDetector
        try {
          const blob = await new Promise<Blob | null>((resolve) =>
            canvas.toBlob((b) => resolve(b), 'image/jpeg', 0.92)
          );
          if (blob) {
            const file = new File([blob], 'frame.jpg', { type: 'image/jpeg' });
            const decoded = await html5ScannerRef.current.scanFile(file, false);
            const valid = extractValidLgSerial(decoded);
            if (valid) {
              return {
                serial: valid,
                source: 'barcode',
                confidence: 98,
                rawText: decoded,
              };
            }
          }
        } catch {
          // No barcode in frame — proceed to OCR
        }
      }

      // 2. OCR pass via reusable Tesseract worker
      if (workerRef.current) {
        try {
          const res = await workerRef.current.recognize(canvas);
          const rawText = res.data.text ?? '';
          const confidence =
            typeof res.data.confidence === 'number' ? res.data.confidence : 0;
          const valid = extractValidLgSerial(rawText);
          if (valid) {
            return {
              serial: valid,
              source: 'ocr',
              confidence,
              rawText,
            };
          }
        } catch {
          // Ignore transient frame OCR failure
        }
      }

      return { serial: null, source: null, confidence: 0 };
    },
    []
  );

  // Open camera, initialize BarcodeDetector + Tesseract worker, and run 600ms detection loop
  useEffect(() => {
    let cancelled = false;
    isMountedRef.current = true;
    hasCapturedRef.current = false;
    lastCandidateRef.current = null;
    consecutiveMatchesRef.current = 0;

    const waitInterval = () =>
      new Promise<void>((resolve) => {
        timerRef.current = window.setTimeout(resolve, SCAN_INTERVAL_MS);
      });

    const startScanner = async () => {
      if (
        typeof navigator === 'undefined' ||
        !navigator.mediaDevices?.getUserMedia
      ) {
        setIsInitializingCamera(false);
        setModalError(
          'កម្មវិធីរុករកនេះមិនគាំទ្រការបើកកាមេរ៉ាផ្ទាល់ទេ (Camera API unavailable).'
        );
        return;
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: 'environment' },
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
          audio: false,
        });

        if (cancelled || !isMountedRef.current) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }

        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {
            // Autoplay promise handled cleanly
          });
        }

        if (cancelled || !isMountedRef.current) return;
        setCameraReady(true);
        setIsInitializingCamera(false);

        // Initialize native BarcodeDetector if supported
        const winWithBarcode = window as unknown as {
          BarcodeDetector?: BarcodeDetectorConstructor;
        };
        if (typeof winWithBarcode.BarcodeDetector === 'function') {
          try {
            barcodeDetectorRef.current = new winWithBarcode.BarcodeDetector({
              formats: [
                'code_128',
                'code_39',
                'code_93',
                'qr_code',
                'data_matrix',
                'ean_13',
                'itf',
                'codabar',
              ],
            });
          } catch {
            barcodeDetectorRef.current = null;
          }
        }

        // Prepare html5-qrcode fallback for manual single-frame capture if BarcodeDetector missing
        if (!barcodeDetectorRef.current) {
          try {
            const { Html5Qrcode } = await import('html5-qrcode');
            if (!cancelled && isMountedRef.current) {
              html5ScannerRef.current = new Html5Qrcode(MANUAL_PHOTO_SCANNER_ID, {
                verbose: false,
              });
            }
          } catch {
            // Optional fallback
          }
        }

        // Initialize Tesseract OCR worker
        try {
          const { createWorker } = await import('tesseract.js');
          const worker = (await createWorker('eng')) as unknown as TesseractWorkerLike;
          if (cancelled || !isMountedRef.current) {
            await worker.terminate();
            return;
          }
          workerRef.current = worker;
        } catch {
          // Continue with barcode-only detection if OCR worker fails to load
        }

        // Sequential 600ms video frame detection loop
        while (!cancelled && isMountedRef.current && !hasCapturedRef.current) {
          await waitInterval();
          if (cancelled || !isMountedRef.current || hasCapturedRef.current) break;
          if (isScanningFrameRef.current) continue;

          const canvas = captureCroppedCenterFrame();
          if (!canvas) continue;

          isScanningFrameRef.current = true;
          try {
            const result = await analyzeCanvasFrame(canvas);
            if (cancelled || !isMountedRef.current || hasCapturedRef.current) {
              break;
            }

            if (result.serial) {
              if (result.source === 'barcode') {
                triggerSuccessfulCapture(result.serial, result.rawText);
                break;
              }

              // Track consecutive OCR matches to prevent single-frame misreads
              if (lastCandidateRef.current === result.serial) {
                consecutiveMatchesRef.current += 1;
              } else {
                lastCandidateRef.current = result.serial;
                consecutiveMatchesRef.current = 1;
              }

              setPendingCandidate(result.serial);

              const isHighConfidenceStrict =
                LG_STRICT_SERIAL_REGEX.test(result.serial) &&
                result.confidence >= 92;

              if (
                consecutiveMatchesRef.current >= 2 ||
                isHighConfidenceStrict
              ) {
                triggerSuccessfulCapture(result.serial, result.rawText);
                break;
              }
            } else {
              lastCandidateRef.current = null;
              consecutiveMatchesRef.current = 0;
              setPendingCandidate(null);
            }
          } finally {
            isScanningFrameRef.current = false;
          }
        }
      } catch (err: unknown) {
        if (cancelled || !isMountedRef.current) return;
        setIsInitializingCamera(false);
        const errName =
          err instanceof Error ? err.name : typeof err === 'string' ? err : '';
        const errMsg = err instanceof Error ? err.message : String(err ?? '');

        if (
          errName === 'NotAllowedError' ||
          errName === 'PermissionDeniedError' ||
          errMsg.toLowerCase().includes('permission')
        ) {
          setModalError(
            'សិទ្ធិប្រើកាមេរ៉ាត្រូវបានបដិសេធ — សូមអនុញ្ញាតកាមេរ៉ាក្នុង Browser ឬ ប្រើ «ស្កេនពីរូបភាព»។'
          );
        } else if (
          errName === 'NotFoundError' ||
          errMsg.toLowerCase().includes('not found')
        ) {
          setModalError(
            'រកមិនឃើញកាមេរ៉ានៅលើឧបករណ៍នេះទេ — សូមប្រើ «ស្កេនពីរូបភាព» ឬ បញ្ចូលដោយដៃ។'
          );
        } else {
          setModalError(
            'មិនអាចបើកកាមេរ៉ាបានទេ — សូមសាកល្បងម្ដងទៀត ឬ ប្រើ «ស្កេនពីរូបភាព»។'
          );
        }
      }
    };

    void startScanner();

    return () => {
      cancelled = true;
      isMountedRef.current = false;
      void cleanupResources();
    };
  }, [
    analyzeCanvasFrame,
    captureCroppedCenterFrame,
    cleanupResources,
    triggerSuccessfulCapture,
  ]);

  const handleManualCapture = async () => {
    if (isManualCapturing || hasCapturedRef.current || !cameraReady) return;
    onHapticImpact?.('light');
    setModalError(null);
    setIsManualCapturing(true);

    try {
      const canvas = captureCroppedCenterFrame();
      if (!canvas) {
        setModalError('កាមេរ៉ាមិនទាន់រួចរាល់ទេ សូមរង់ចាំមួយភ្លែត។');
        return;
      }

      const result = await analyzeCanvasFrame(canvas, {
        allowSingleFrameFallback: true,
      });

      if (result.serial) {
        triggerSuccessfulCapture(result.serial, result.rawText);
      } else {
        setModalError(
          'រកមិនឃើញលេខស៊េរី LG (ឧ. 408KTHK00221) ក្នុងប្រអប់ទេ — សូមតម្រង់កាមេរ៉ាឱ្យជិត និងច្បាស់ជាងមុន។'
        );
      }
    } finally {
      if (isMountedRef.current) {
        setIsManualCapturing(false);
      }
    }
  };

  const handleCancelClose = () => {
    stopMediaTracks();
    void cleanupResources();
    onClose();
  };

  const isSuccessHighlight = Boolean(capturedSerial);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="LG Serial Number Auto Scanner"
      className="fixed inset-0 z-50 bg-slate-950 flex flex-col justify-between text-white"
    >
      {/* Hidden DOM container for optional html5-qrcode single-frame fallback */}
      <div id={MANUAL_PHOTO_SCANNER_ID} className="hidden" aria-hidden="true" />

      {/* Top Header Bar */}
      <div className="relative z-20 flex items-center justify-between px-4 py-3 bg-slate-950/90 border-b border-slate-800">
        <div className="flex items-center gap-2 min-w-0">
          <ScanBarcode className="w-5 h-5 text-[#7dd3fc] shrink-0" />
          <div className="min-w-0">
            <p className="text-xs font-bold text-white truncate">
              LG Serial Auto-Scanner
            </p>
            <p className="text-[11px] text-slate-400 truncate">
              ស្កេនស្វ័យប្រវត្តិ · Auto-detect &amp; Capture
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={handleCancelClose}
          onDoubleClick={() => scrollMainViewToTop()}
          aria-label="Close scanner"
          className="touch-manipulation min-h-[38px] px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-bold text-slate-200 inline-flex items-center gap-1.5 transition-colors"
        >
          <X className="w-4 h-4" />
          <span>បិទ</span>
        </button>
      </div>

      {/* Live Video Viewport & Centered Rectangular Scan Frame */}
      <div className="relative flex-1 bg-black overflow-hidden flex items-center justify-center">
        <video
          ref={videoRef}
          playsInline
          muted
          autoPlay
          className="absolute inset-0 w-full h-full object-cover"
        />

        {/* Dark vignette around center scan box */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-slate-950/45"
        />

        {/* Center Focused Scan Frame + Helper Copy */}
        <div className="relative z-10 w-full max-w-sm px-5 flex flex-col items-center gap-4">
          <div
            className={`relative w-full h-36 rounded-2xl border-2 transition-all duration-150 flex flex-col items-center justify-center ${
              isSuccessHighlight
                ? 'border-emerald-400 bg-emerald-500/20 shadow-[0_0_0_4px_rgba(16,185,129,0.28)]'
                : pendingCandidate
                  ? 'border-[#38bdf8] bg-[#38bdf8]/10'
                  : 'border-white/75 bg-transparent'
            }`}
          >
            {/* Corner brackets */}
            <span
              aria-hidden="true"
              className={`pointer-events-none absolute -top-0.5 -left-0.5 w-6 h-6 border-t-4 border-l-4 rounded-tl-xl ${
                isSuccessHighlight ? 'border-emerald-400' : 'border-[#38bdf8]'
              }`}
            />
            <span
              aria-hidden="true"
              className={`pointer-events-none absolute -top-0.5 -right-0.5 w-6 h-6 border-t-4 border-r-4 rounded-tr-xl ${
                isSuccessHighlight ? 'border-emerald-400' : 'border-[#38bdf8]'
              }`}
            />
            <span
              aria-hidden="true"
              className={`pointer-events-none absolute -bottom-0.5 -left-0.5 w-6 h-6 border-b-4 border-l-4 rounded-bl-xl ${
                isSuccessHighlight ? 'border-emerald-400' : 'border-[#38bdf8]'
              }`}
            />
            <span
              aria-hidden="true"
              className={`pointer-events-none absolute -bottom-0.5 -right-0.5 w-6 h-6 border-b-4 border-r-4 rounded-br-xl ${
                isSuccessHighlight ? 'border-emerald-400' : 'border-[#38bdf8]'
              }`}
            />

            {/* Animated scanning beam when searching */}
            {cameraReady && !isSuccessHighlight && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-3 top-3 bottom-3 overflow-hidden"
              >
                <div className="animate-scan-beam h-[2px] w-full bg-[#38bdf8] shadow-[0_0_12px_#38bdf8]" />
              </div>
            )}

            {/* Status / Initialization / Capture Feedback inside Box */}
            {isInitializingCamera && (
              <div className="flex flex-col items-center gap-2 text-center px-3">
                <Loader2 className="w-6 h-6 text-[#7dd3fc] animate-spin" />
                <span className="text-xs font-medium text-slate-200">
                  កំពុងបើកកាមេរ៉ាក្រោយ...
                </span>
              </div>
            )}

            {isSuccessHighlight && capturedSerial && (
              <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-xl bg-emerald-600 text-white text-xs font-mono font-bold shadow-md">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{capturedSerial}</span>
              </div>
            )}

            {!isSuccessHighlight && pendingCandidate && (
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-slate-900/85 border border-[#38bdf8]/60 text-[11px] font-mono text-[#7dd3fc]">
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Confirming {pendingCandidate}...</span>
              </div>
            )}
          </div>

          <p className="text-center text-xs font-medium text-white bg-slate-900/85 border border-white/15 rounded-xl px-3.5 py-2 leading-relaxed">
            Align the LG Serial Number (e.g., 408KTHK00221) inside the box
          </p>

          {modalError && (
            <div
              role="alert"
              className="w-full flex items-start gap-2 rounded-xl bg-rose-950/90 border border-rose-500/60 px-3 py-2.5 text-xs text-rose-100"
            >
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
              <span className="leading-relaxed">{modalError}</span>
            </div>
          )}
        </div>
      </div>

      {/* Bottom Controls: Manual Capture & Cancel Fallbacks */}
      <div className="relative z-20 px-4 py-4 bg-slate-950 border-t border-slate-800">
        <div className="max-w-md mx-auto grid grid-cols-2 gap-3">
          <button
            type="button"
            onClick={handleCancelClose}
            onDoubleClick={() => scrollMainViewToTop()}
            className="touch-manipulation min-h-[48px] px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors"
          >
            <X className="w-4 h-4" />
            <span>Cancel</span>
          </button>

          <button
            type="button"
            disabled={!cameraReady || isManualCapturing || isSuccessHighlight}
            onClick={() => void handleManualCapture()}
            onDoubleClick={() => scrollMainViewToTop()}
            className="touch-manipulation min-h-[48px] px-4 py-2.5 rounded-xl bg-[#2b5278] hover:bg-[#1e3a5f] text-white text-xs font-bold inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-50"
          >
            {isManualCapturing ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>កំពុងស្កេន...</span>
              </>
            ) : (
              <>
                <Camera className="w-4 h-4" />
                <span>Capture</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
