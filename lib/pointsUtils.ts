/**
 * Decimal-safe points parsing, summation, and formatting helpers.
 * Never uses `parseInt` or `Math.round` so fractional values like `0.5` are preserved.
 */

export function parsePointsValue(raw: unknown, fallback = 0): number {
  if (raw === null || raw === undefined) return fallback;
  if (typeof raw === 'number') {
    if (!Number.isFinite(raw)) return fallback;
    return Math.max(0, Math.min(1000000, raw));
  }
  const str = String(raw).trim().replace(/,/g, '');
  if (!str) return fallback;
  const parsed = Number(str);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.max(0, Math.min(1000000, parsed));
}

export function sumPointsValue(...values: Array<number | undefined | null>): number {
  let total = 0;
  for (const val of values) {
    const num = typeof val === 'number' && Number.isFinite(val) ? val : Number(val);
    if (Number.isFinite(num)) {
      total += num;
    }
  }
  // Avoid IEEE-754 floating-point artifacts like 0.1 + 0.2 = 0.30000000000000004
  return Number(total.toFixed(4));
}

export function formatPointsValue(value: number | undefined | null): string {
  const num =
    typeof value === 'number' && Number.isFinite(value)
      ? value
      : Number(value ?? 0);
  if (!Number.isFinite(num)) return '0';
  const clean = Number(num.toFixed(4));
  return clean.toLocaleString('en-US', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 4,
  });
}

export function parsePositiveOptionPrice(raw: unknown): number | null {
  if (raw === null || raw === undefined || raw === '') return null;
  const cleaned =
    typeof raw === 'number'
      ? raw
      : Number(String(raw).trim().replace(/[$,\s]/g, ''));
  if (!Number.isFinite(cleaned) || cleaned <= 0) return null;
  return Number(cleaned.toFixed(2));
}

export function formatPositiveOptionPrice(
  price: number | null | undefined
): string | null {
  if (price === null || price === undefined) return null;
  const numeric = Number(price);
  if (!Number.isFinite(numeric) || numeric <= 0) return null;
  const rounded = Number(numeric.toFixed(2));
  const isWhole = Number.isInteger(rounded);
  return rounded.toLocaleString('en-US', {
    minimumFractionDigits: isWhole ? 0 : 2,
    maximumFractionDigits: 2,
  });
}
