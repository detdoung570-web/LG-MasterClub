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
                className={`pointer-events-auto flex items-start gap-3 px-3.5 py-3 rounded-xl border shadow-xl backdrop-blur-md ${
                  isSuccess
                    ? 'bg-[#0F2922]/95 border-[#10B981]/50 text-emerald-50'
                    : isError
                      ? 'bg-[#2B121B]/95 border-[#E11D48]/50 text-rose-50'
                      : 'bg-[#151E32]/95 border-slate-700 text-slate-100'
                }`}
              >
                {isSuccess ? (
                  <CheckCircle2 className="w-5 h-5 text-[#10B981] shrink-0 mt-0.5" />
                ) : isError ? (
                  <AlertCircle className="w-5 h-5 text-[#E11D48] shrink-0 mt-0.5" />
                ) : (
                  <Info className="w-5 h-5 text-sky-400 shrink-0 mt-0.5" />
                )}

                <div className="flex-1 min-w-0">
                  <p className="text-xs font-semibold leading-snug">{toast.title}</p>
                  {toast.subtitle && (
                    <p className="text-[11px] text-slate-300 mt-0.5 leading-snug">
                      {toast.subtitle}
                    </p>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => onDismiss(toast.id)}
                  aria-label="Dismiss notification"
                  className="p-1 -m-1 text-slate-400 hover:text-white transition-colors"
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
