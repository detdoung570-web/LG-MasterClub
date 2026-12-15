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
export function extractBonusPointsFromBadge(
  raw: string | number | null | undefined
): number {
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
 * Parses ISO or naive timestamps accurately in Asia/Phnom_Penh (+07:00)
 * without browser/server local-timezone shift bugs.
 * Returns `NaN` when invalid or empty.
 */
export function parsePromotionTimestampMs(
  raw: string | Date | null | undefined,
  timezone: string = PROMO_TIMEZONE
): number {
  if (raw instanceof Date) {
    return raw.getTime();
  }
  if (typeof raw !== 'string') {
    return Number.NaN;
  }

  let trimmed = raw.trim();
  if (!trimmed) {
    return Number.NaN;
  }

  // Normalize SQL-style "YYYY-MM-DD HH:mm:ss+00" space separator to ISO "T"
  if (/^\d{4}-\d{2}-\d{2}\s+\d{2}:\d{2}/.test(trimmed)) {
    trimmed = trimmed.replace(/^(\d{4}-\d{2}-\d{2})\s+/, '$1T');
  }

  // Normalize 2-digit offset like "+00" or "+07" at the end to "+00:00"
  if (/[+-]\d{2}$/.test(trimmed)) {
    trimmed = `${trimmed}:00`;
  }

  // Normalize 4-digit offset like "+0700" at the end to "+07:00"
  if (/[+-]\d{4}$/.test(trimmed)) {
    trimmed = trimmed.replace(/([+-]\d{2})(\d{2})$/, '$1:$2');
  }

  // Already carries explicit timezone designator (Z, +HH:MM, -HH:MM)
  if (/(?:Z|[+-]\d{2}:\d{2})$/i.test(trimmed)) {
    return Date.parse(trimmed);
  }

  const defaultOffset = timezone === PROMO_TIMEZONE ? '+07:00' : '+07:00';

  // Bare date "YYYY-MM-DD"
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    return Date.parse(`${trimmed}T00:00:00${defaultOffset}`);
  }

  // Naive datetime without offset: "YYYY-MM-DDTHH:mm" or "YYYY-MM-DDTHH:mm:ss(.sss)"
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?$/.test(trimmed)) {
    return Date.parse(`${trimmed}${defaultOffset}`);
  }

  return Date.parse(trimmed);
}

/**
 * Formats a UTC ISO timestamp or Date into `YYYY-MM-DDTHH:mm` in Asia/Phnom_Penh (UTC+7)
 * for `<input type="datetime-local" />`.
 */
export function toPhnomPenhInputValue(value?: string | Date | null): string {
  const ms =
    value === undefined || value === null
      ? Date.now()
      : parsePromotionTimestampMs(value);
  const date = Number.isFinite(ms) ? new Date(ms) : new Date(Number.NaN);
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

  const ms = parsePromotionTimestampMs(trimmed, PROMO_TIMEZONE);
  if (!Number.isFinite(ms)) return null;
  return new Date(ms).toISOString();
}

/**
 * Formats a UTC ISO timestamp for display in Asia/Phnom_Penh timezone.
 */
export function formatPhnomPenhDateTime(iso: string): string {
  const ms = parsePromotionTimestampMs(iso, PROMO_TIMEZONE);
  if (!Number.isFinite(ms)) return iso;
  const parsed = new Date(ms);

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

export function formatPhnomPenhDateRange(
  startIso: string,
  endIso: string
): string {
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
  promo: Pick<
    PromotionRecord,
    'status' | 'isActive' | 'endedAt' | 'startDate' | 'endDate' | 'timezone'
  >,
  nowMs: number = Date.now()
): PromotionStatus {
  if (promo.status === 'ended' || promo.endedAt) return 'ended';
  if (promo.status === 'expired') return 'expired';
  if (promo.isActive === false && promo.status !== 'scheduled') return 'ended';

  const startMs = parsePromotionTimestampMs(promo.startDate, promo.timezone);
  const endMs = parsePromotionTimestampMs(promo.endDate, promo.timezone);

  if (Number.isFinite(endMs) && nowMs >= endMs) {
    return 'expired';
  }
  if (Number.isFinite(startMs) && nowMs < startMs) {
    return 'scheduled';
  }
  return 'active';
}

export function isPromotionCurrentlyActive(
  promo: Pick<
    PromotionRecord,
    'status' | 'isActive' | 'endedAt' | 'startDate' | 'endDate' | 'timezone'
  >,
  nowMs: number = Date.now()
): boolean {
  if (promo.endedAt) return false;
  if (promo.isActive === false) return false;
  if (promo.status !== 'active' && promo.isActive !== true) return false;
  if (
    promo.status === 'ended' ||
    promo.status === 'expired' ||
    promo.status === 'scheduled'
  ) {
    return false;
  }

  const startMs = parsePromotionTimestampMs(promo.startDate, promo.timezone);
  const endMs = parsePromotionTimestampMs(promo.endDate, promo.timezone);
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs)) return false;

  return nowMs >= startMs && nowMs < endMs;
}

export function doesPromotionMatchModel(
  promo: Pick<PromotionRecord, 'modelCodes'>,
  targetModelCodes?: string | string[]
): boolean {
  const promoCodes = (promo.modelCodes ?? [])
    .map((c) => c.trim().toUpperCase())
    .filter(Boolean);

  // If the promotion is not scoped to specific models, it matches.
  if (promoCodes.length === 0) {
    return true;
  }

  if (targetModelCodes === undefined) {
    return true;
  }

  const candidateList = Array.isArray(targetModelCodes)
    ? targetModelCodes
    : [targetModelCodes];

  const normalizedCandidates = new Set(
    candidateList.map((c) => c.trim().toUpperCase()).filter(Boolean)
  );

  if (normalizedCandidates.size === 0) {
    return false;
  }

  return promoCodes.some((code) => normalizedCandidates.has(code));
}

export function getActivePromotions(
  promotions: PromotionRecord[],
  nowMs: number = Date.now(),
  options?: { modelCodes?: string[] }
): PromotionRecord[] {
  if (!promotions || promotions.length === 0) return [];

  return promotions.filter((promo) => {
    if (!isPromotionCurrentlyActive(promo, nowMs)) return false;
    if (options?.modelCodes && options.modelCodes.length > 0) {
      return doesPromotionMatchModel(promo, options.modelCodes);
    }
    return true;
  });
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
    if (!doesPromotionMatchModel(promo, codeUpper)) continue;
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
