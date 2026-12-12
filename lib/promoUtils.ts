import { parsePointsValue } from '@/lib/pointsUtils';
import type { PromotionRecord, PromotionStatus } from '@/types/club';

export const PROMO_TIMEZONE = 'Asia/Phnom_Penh';

const KHMER_DIGITS = '០១២៣៤៥៦៧៨៩';

export function normalizeKhmerDigits(input: string): string {
  return input.replace(/[០-៩]/g, (ch) => {
    const idx = KHMER_DIGITS.indexOf(ch);
    return idx >= 0 ? String(idx) : ch;
  });
}

/**
 * Extracts the numeric bonus points value from the Multiplier Badge field
 * (e.g. "15", "+15 Pts", "15ពិន្ទុបន្ថែម", "0.5 Pts", "១៥").
 */
export function extractBonusPointsFromBadge(raw: string | number | null | undefined): number {
  if (typeof raw === 'number') {
    return parsePointsValue(raw, 0);
  }
  const normalized = normalizeKhmerDigits(String(raw ?? '')).trim();
  if (!normalized) return 0;

  // Prefer signed/plain number tokens (supports decimals like 0.5 or 15.5)
  const match = normalized.match(/\d+(?:,\d{3})*(?:\.\d+)?/);
  if (!match) return 0;
  return parsePointsValue(match[0], 0);
}

/**
 * Formats a UTC ISO timestamp or Date into `YYYY-MM-DDTHH:mm` in Asia/Phnom_Penh (UTC+7)
 * for `<input type="datetime-local" />`.
 */
export function toPhnomPenhInputValue(value?: string | Date | null): string {
  const date = value instanceof Date ? value : value ? new Date(value) : new Date();
  if (Number.isNaN(date.getTime())) {
    return '';
  }

  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: PROMO_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });

  const parts = formatter.formatToParts(date);
  const map = new Map(parts.map((p) => [p.type, p.value]));
  const year = map.get('year') ?? '2026';
  const month = map.get('month') ?? '01';
  const day = map.get('day') ?? '01';
  let hour = map.get('hour') ?? '00';
  if (hour === '24') hour = '00';
  const minute = map.get('minute') ?? '00';

  return `${year}-${month}-${day}T${hour}:${minute}`;
}

/**
 * Converts a `YYYY-MM-DDTHH:mm` string entered in Asia/Phnom_Penh (UTC+07:00)
 * into a UTC ISO string.
 */
export function fromPhnomPenhInputValue(localDateTime: string): string | null {
  const trimmed = localDateTime.trim();
  if (!trimmed) return null;

  const match = trimmed.match(
    /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/
  );
  if (!match) {
    const parsed = new Date(trimmed);
    return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
  }

  const [, y, m, d, hh, mm, ss = '00'] = match;
  const isoWithOffset = `${y}-${m}-${d}T${hh}:${mm}:${ss}+07:00`;
  const parsed = new Date(isoWithOffset);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toISOString();
}

/**
 * Formats a UTC ISO timestamp for display in Asia/Phnom_Penh timezone.
 */
export function formatPhnomPenhDateTime(iso: string): string {
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return iso;

  const formatter = new Intl.DateTimeFormat('en-GB', {
    timeZone: PROMO_TIMEZONE,
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  return `${formatter.format(parsed)} (ICT)`;
}

export function formatPhnomPenhDateRange(startIso: string, endIso: string): string {
  if (!startIso || !endIso) return '';
  return `${formatPhnomPenhDateTime(startIso)} → ${formatPhnomPenhDateTime(endIso)}`;
}

export function buildPromotionSummaryKm(
  modelCodes: string[],
  bonusPoints: number,
  multiplierBadgeKm?: string
): string {
  const normalizedCodes = modelCodes
    .map((c) => c.trim().toUpperCase())
    .filter(Boolean);
  const modelsText =
    normalizedCodes.length > 0 ? normalizedCodes.join(', ') : '—';

  const badgeTrimmed = (multiplierBadgeKm ?? '').trim();
  const pointsPhrase =
    badgeTrimmed && badgeTrimmed.includes('ពិន្ទុ')
      ? badgeTrimmed
      : `${bonusPoints}ពិន្ទុបន្ថែម`;

  return `ប្រូម៉ូសិន លើម៉ូដែល ${modelsText} ទទួលបាន ${pointsPhrase}`;
}

export function computeEffectivePromotionStatus(
  promo: Pick<PromotionRecord, 'status' | 'startDate' | 'endDate'>,
  nowMs: number = Date.now()
): PromotionStatus {
  if (promo.status === 'ended') return 'ended';
  if (promo.status === 'expired') return 'expired';

  const startMs = Date.parse(promo.startDate);
  const endMs = Date.parse(promo.endDate);

  if (Number.isFinite(endMs) && nowMs >= endMs) {
    return 'expired';
  }
  if (Number.isFinite(startMs) && nowMs < startMs) {
    return 'scheduled';
  }
  return 'active';
}

export function isPromotionCurrentlyActive(
  promo: Pick<PromotionRecord, 'status' | 'startDate' | 'endDate'>,
  nowMs: number = Date.now()
): boolean {
  if (promo.status !== 'active') return false;
  const startMs = Date.parse(promo.startDate);
  const endMs = Date.parse(promo.endDate);
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs)) return false;
  return nowMs >= startMs && nowMs <= endMs;
}

/**
 * Resolves the active promotion bonus points for a given model code at `nowMs`.
 * Returns `null` if no promotion record exists/covers this model, or returns `{ activePromo, bonusPoints }`
 * where `bonusPoints` is strictly `0` when a promotion is inactive/expired/scheduled.
 */
export function resolveActivePromotionForModel(
  promotions: PromotionRecord[],
  modelCode: string,
  nowMs: number = Date.now()
): {
  activePromo: PromotionRecord | null;
  hasAnyPromoRecordForModel: boolean;
  bonusPoints: number;
} {
  const codeUpper = modelCode.trim().toUpperCase();
  if (!codeUpper || promotions.length === 0) {
    return {
      activePromo: null,
      hasAnyPromoRecordForModel: false,
      bonusPoints: 0,
    };
  }

  let hasAny = false;
  let matchedActive: PromotionRecord | null = null;

  for (const promo of promotions) {
    const coversModel = promo.modelCodes.some(
      (c) => c.trim().toUpperCase() === codeUpper
    );
    if (!coversModel) continue;
    hasAny = true;

    if (isPromotionCurrentlyActive(promo, nowMs)) {
      if (!matchedActive || promo.bonusPoints > matchedActive.bonusPoints) {
        matchedActive = promo;
      }
    }
  }

  return {
    activePromo: matchedActive,
    hasAnyPromoRecordForModel: hasAny,
    bonusPoints: matchedActive ? parsePointsValue(matchedActive.bonusPoints, 0) : 0,
  };
}
