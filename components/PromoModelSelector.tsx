'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  ChevronDown,
  Plus,
  Search,
  X,
} from 'lucide-react';
import { formatPointsValue } from '@/lib/pointsUtils';
import type { RacModel } from '@/types/club';

interface PromoModelSelectorProps {
  racModels: RacModel[];
  selectedCodes: string[];
  onChange: (nextCodes: string[]) => void;
  disabled?: boolean;
}

export default function PromoModelSelector({
  racModels,
  selectedCodes,
  onChange,
  disabled = false,
}: PromoModelSelectorProps) {
  const [query, setQuery] = useState('');
  const [isOpen, setIsOpen] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const modelsByUpperCode = useMemo(() => {
    const map = new Map<string, RacModel>();
    for (const model of racModels) {
      const code = model.code.trim().toUpperCase();
      if (code) map.set(code, model);
    }
    return map;
  }, [racModels]);

  const selectedSet = useMemo(
    () => new Set(selectedCodes.map((c) => c.trim().toUpperCase())),
    [selectedCodes]
  );

  const filteredModels = useMemo(() => {
    const q = query.trim().toLowerCase();
    const sorted = [...racModels].sort((a, b) =>
      a.code.localeCompare(b.code)
    );
    if (!q) return sorted;
    return sorted.filter(
      (m) =>
        m.code.toLowerCase().includes(q) ||
        m.name.toLowerCase().includes(q) ||
        (m.displayName ?? '').toLowerCase().includes(q) ||
        m.series.toLowerCase().includes(q)
    );
  }, [racModels, query]);

  useEffect(() => {
    if (!isOpen) return;
    const handlePointerDown = (event: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setIsOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);

  const toggleModelCode = (rawCode: string) => {
    const code = rawCode.trim().toUpperCase();
    if (!code) return;
    setValidationError(null);
    if (selectedSet.has(code)) {
      onChange(selectedCodes.filter((c) => c.trim().toUpperCase() !== code));
    } else {
      onChange([...selectedCodes, code]);
    }
  };

  const applyBatchCodeInput = (rawText: string) => {
    const tokens = rawText
      .split(/[\s,;\r\n]+/)
      .map((t) => t.trim().toUpperCase())
      .filter(Boolean);

    if (tokens.length === 0) return;

    const validToAdd: string[] = [];
    const unknown: string[] = [];

    for (const token of tokens) {
      if (modelsByUpperCode.has(token)) {
        if (!selectedSet.has(token) && !validToAdd.includes(token)) {
          validToAdd.push(token);
        }
      } else {
        // Fallback: if single token matches exactly 1 model by substring? No, require exact DB code validation.
        if (!unknown.includes(token)) {
          unknown.push(token);
        }
      }
    }

    if (validToAdd.length > 0) {
      onChange([...selectedCodes, ...validToAdd]);
    }

    if (unknown.length > 0) {
      setValidationError(
        `លេខកូដម៉ូដែលមិនមានក្នុង Database (rac_models) ទេ៖ ${unknown.join(', ')}`
      );
      if (validToAdd.length > 0) {
        setQuery(unknown.join(', '));
      }
    } else {
      setValidationError(null);
      setQuery('');
    }
  };

  const handleSelectAllMatching = () => {
    setValidationError(null);
    const next = new Set(selectedCodes.map((c) => c.trim().toUpperCase()));
    for (const m of filteredModels) {
      const code = m.code.trim().toUpperCase();
      if (code) next.add(code);
    }
    onChange(Array.from(next));
  };

  return (
    <div ref={containerRef} className="space-y-2 relative">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label className="block text-xs font-semibold text-slate-700">
          ជ្រើសរើសម៉ូដែល (Models) *{' '}
          <span className="font-normal text-slate-500">
            ({selectedCodes.length} ម៉ូដែលបានជ្រើសរើស)
          </span>
        </label>
        {selectedCodes.length > 0 && (
          <button
            type="button"
            disabled={disabled}
            onClick={() => {
              setValidationError(null);
              onChange([]);
            }}
            className="text-[11px] font-semibold text-rose-600 hover:text-rose-800 transition-colors disabled:opacity-50"
          >
            សម្អាតទាំងអស់ ({selectedCodes.length})
          </button>
        )}
      </div>

      {/* Selected Model Chips */}
      {selectedCodes.length > 0 && (
        <div className="flex flex-wrap gap-1.5 rounded-xl bg-slate-50 border border-slate-200 p-2.5 max-h-32 overflow-y-auto">
          {selectedCodes.map((code) => {
            const upper = code.trim().toUpperCase();
            const model = modelsByUpperCode.get(upper);
            return (
              <span
                key={upper}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#FDF2F4] border border-[#F3C6D0] text-[11.5px] font-bold text-[#9E0B32] font-mono"
              >
                <span>{upper}</span>
                {model?.displayName || model?.name ? (
                  <span className="font-sans font-medium text-[10.5px] text-slate-600 max-w-[140px] truncate hidden sm:inline">
                    · {model.displayName || model.name}
                  </span>
                ) : null}
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => toggleModelCode(upper)}
                  aria-label={`Remove ${upper}`}
                  className="ml-0.5 w-4 h-4 rounded-full hover:bg-[#9E0B32] hover:text-white flex items-center justify-center transition-colors"
                >
                  <X className="w-3 h-3" />
                </button>
              </span>
            );
          })}
        </div>
      )}

      {/* Search / Manual Multi-Code Input + Dropdown Trigger */}
      <div className="flex flex-col sm:flex-row gap-2">
        <div className="relative flex-1">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            disabled={disabled}
            value={query}
            onFocus={() => setIsOpen(true)}
            onChange={(e) => {
              setQuery(e.target.value);
              setValidationError(null);
              if (!isOpen) setIsOpen(true);
            }}
            onPaste={(e) => {
              const pasted = e.clipboardData.getData('text');
              if (pasted && /[\s,;\r\n]/.test(pasted)) {
                e.preventDefault();
                applyBatchCodeInput(pasted);
              }
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                if (query.trim()) {
                  applyBatchCodeInput(query);
                } else {
                  setIsOpen((prev) => !prev);
                }
              }
            }}
            placeholder="ស្វែងរក ឬ វាយ/Paste លេខកូដម៉ូដែល (ឧ. HS-18IPX3, ICE11M, ICE18M)..."
            className="w-full min-h-[42px] rounded-xl bg-slate-50 border border-slate-300 focus:bg-white focus:border-[#9E0B32] focus:outline-none pl-8 pr-9 py-2 text-xs text-slate-900"
          />
          <button
            type="button"
            disabled={disabled}
            onClick={() => setIsOpen((prev) => !prev)}
            aria-label="Toggle models dropdown"
            className="absolute right-1.5 top-1/2 -translate-y-1/2 w-7 h-7 rounded-lg hover:bg-slate-200/70 text-slate-500 flex items-center justify-center transition-colors"
          >
            <ChevronDown
              className={`w-4 h-4 transition-transform ${
                isOpen ? 'rotate-180 text-[#9E0B32]' : ''
              }`}
            />
          </button>
        </div>

        <button
          type="button"
          disabled={disabled || !query.trim()}
          onClick={() => applyBatchCodeInput(query)}
          className="min-h-[42px] px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors disabled:opacity-45 whitespace-nowrap"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>បន្ថែមកូដ</span>
        </button>
      </div>

      {validationError && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-xl bg-rose-50 border border-rose-200 px-3 py-2 text-[11.5px] font-medium text-rose-800"
        >
          <AlertCircle className="w-3.5 h-3.5 text-rose-600 shrink-0 mt-0.5" />
          <span>{validationError}</span>
        </div>
      )}

      {/* Multi-Select Dropdown Panel */}
      {isOpen && (
        <div className="z-30 rounded-xl bg-white border border-zinc-200 shadow-lg overflow-hidden">
          <div className="px-3 py-2 bg-slate-50 border-b border-zinc-200 flex items-center justify-between gap-2 text-[11px]">
            <span className="font-semibold text-slate-600">
              ម៉ូដែលក្នុង Database ({filteredModels.length}/{racModels.length})
            </span>
            <div className="flex items-center gap-2">
              {filteredModels.length > 0 && (
                <button
                  type="button"
                  onClick={handleSelectAllMatching}
                  className="font-bold text-[#9E0B32] hover:underline"
                >
                  ជ្រើសរើសទាំងអស់ ({filteredModels.length})
                </button>
              )}
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                className="font-semibold text-slate-500 hover:text-slate-800"
              >
                បិទ
              </button>
            </div>
          </div>

          <div className="max-h-56 overflow-y-auto divide-y divide-zinc-100">
            {filteredModels.length === 0 ? (
              <div className="px-3 py-4 text-center text-xs text-slate-500">
                រកមិនឃើញម៉ូដែលដែលត្រូវនឹង &ldquo;{query}&rdquo; ក្នុង Database ទេ។
              </div>
            ) : (
              filteredModels.map((model) => {
                const code = model.code.trim().toUpperCase();
                const isSelected = selectedSet.has(code);
                return (
                  <button
                    key={model.id || code}
                    type="button"
                    onClick={() => toggleModelCode(code)}
                    className={`w-full text-left px-3 py-2.5 flex items-center justify-between gap-3 text-xs transition-colors ${
                      isSelected
                        ? 'bg-[#FDF2F4]/80 hover:bg-[#FDF2F4]'
                        : 'hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 transition-colors ${
                          isSelected
                            ? 'bg-[#9E0B32] border-[#9E0B32] text-white'
                            : 'bg-white border-slate-300'
                        }`}
                      >
                        {isSelected && <Check className="w-3 h-3" strokeWidth={3} />}
                      </span>
                      <div className="min-w-0">
                        <p className="font-mono font-bold text-slate-900 truncate">
                          {code}{' '}
                          <span className="font-sans font-medium text-slate-600">
                            · {model.displayName || model.name}
                          </span>
                        </p>
                        <p className="text-[10.5px] text-slate-500 font-mono">
                          Base {formatPointsValue(model.basePoints)} Pts
                          {model.bonusPoints > 0
                            ? ` · Current Bonus +${formatPointsValue(model.bonusPoints)} Pts`
                            : ''}
                        </p>
                      </div>
                    </div>

                    {isSelected && (
                      <span className="px-1.5 py-0.5 rounded bg-[#9E0B32] text-white text-[10px] font-bold shrink-0">
                        Selected
                      </span>
                    )}
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}
