'use client';

import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import type { ToastMessage } from '@/types/club';

interface ToastStackProps {
  toasts: ToastMessage[];
  onDismiss: (id: string) => void;
}

export default function ToastStack({ toasts, onDismiss }: ToastStackProps) {
  return (
    <div
      aria-live="polite"
      className="fixed top-4 left-0 right-0 z-50 pointer-events-none px-4"
    >
      <div className="max-w-md mx-auto flex flex-col gap-2">
        <AnimatePresence initial={false}>
          {toasts.map((toast) => {
            const isSuccess = toast.type === 'success';
            const isError = toast.type === 'error';

            return (
              <motion.div
                key={toast.id}
                initial={{ opacity: 0, y: -14, scale: 0.97 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -10, scale: 0.97 }}
                transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
                className={`pointer-events-auto flex items-start gap-3 px-3.5 py-3 rounded-xl border shadow-lg shadow-[#2b5278]/10 backdrop-blur-md ${
                  isSuccess
                    ? 'bg-gradient-to-b from-white/95 to-emerald-50/95 border-emerald-200 text-slate-900'
                    : isError
                      ? 'bg-gradient-to-b from-white/95 to-rose-50/95 border-rose-200 text-slate-900'
                      : 'bg-gradient-to-b from-[#dfe6ed]/95 via-[#eef2f6]/95 to-[#c3d1e0]/95 border-[#8da4bc] text-[#1e293b]'
                }`}
              >
                {isSuccess ? (
                  <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
                ) : isError ? (
                  <AlertCircle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
                ) : (
                  <Info className="w-5 h-5 text-[#2b5278] shrink-0 mt-0.5" />
                )}

                <div className="flex-1 min-w-0">
                  <p className="text-xs font-bold leading-snug text-slate-900">
                    {toast.title}
                  </p>
                  {toast.subtitle && (
                    <p className="text-[11px] text-slate-700 mt-0.5 leading-snug">
                      {toast.subtitle}
                    </p>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => onDismiss(toast.id)}
                  aria-label="Dismiss notification"
                  className="p-1 -m-1 text-slate-500 hover:text-[#2b5278] transition-colors"
                >
                  <X className="w-4 h-4" />
                </button>
              </motion.div>
            );
          })}
        </AnimatePresence>
      </div>
    </div>
  );
}