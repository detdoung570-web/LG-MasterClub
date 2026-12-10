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
