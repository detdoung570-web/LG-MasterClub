export const LG_STRICT_SERIAL_REGEX = /^[0-9]{3}[A-Z]{4}[0-9]{5}$/;
export const LG_FLEX_SERIAL_REGEX = /^[0-9]{3}[A-Z]{3,4}[0-9]{5,6}$/;

const LABEL_PREFIX_REGEX =
  /^(?:S\/N|S\.N\.|SN|SERIAL(?:\s*(?:NO\.?|NUMBER))?|SER(?:\s*NO\.?)?)\s*[:#=\-\s]*/i;

const IGNORED_HEADER_WORDS = new Set([
  'S/N',
  'SN',
  'SERIAL',
  'SERIALNO',
  'MODEL',
  'MODELNO',
  'PARTNO',
]);

/**
 * Normalize a single token/value by stripping common S/N prefixes and whitespace.
 */
export function normalizeSerialCandidate(raw: string): string {
  return raw
    .trim()
    .toUpperCase()
    .replace(LABEL_PREFIX_REGEX, '')
    .replace(/\s+/g, '');
}

/**
 * Returns true if candidate matches either the strict 12-char LG Serial pattern
 * (e.g. 408KTHK00221) or the 11-13 char LG Serial variation.
 * Rejects strings containing dots, slashes, or hyphens (model numbers / headers).
 */
export function isValidLgSerial(candidate: string): boolean {
  if (!candidate) return false;
  if (/[./-]/.test(candidate)) return false;
  if (IGNORED_HEADER_WORDS.has(candidate)) return false;
  return (
    LG_STRICT_SERIAL_REGEX.test(candidate) ||
    LG_FLEX_SERIAL_REGEX.test(candidate)
  );
}

/**
 * Extracts and validates an LG Serial Number from noisy OCR or barcode text.
 * Strips prefixes like "S/N:" and whitespace, ignores Model Numbers (e.g. S3-Q12JA3AA,
 * AC12SQ.NSJ) and label headers ("S/N", "SERIAL NO"), and prioritizes strict 12-char matches.
 */
export function extractValidLgSerial(rawText: string): string | null {
  const upper = rawText.trim().toUpperCase();
  if (!upper) return null;

  const strictMatches: string[] = [];
  const flexMatches: string[] = [];

  const pushIfValid = (value: string) => {
    if (!value || /[./-]/.test(value) || IGNORED_HEADER_WORDS.has(value)) {
      return;
    }
    if (LG_STRICT_SERIAL_REGEX.test(value)) {
      strictMatches.push(value);
    } else if (LG_FLEX_SERIAL_REGEX.test(value)) {
      flexMatches.push(value);
    }
  };

  const lines = upper
    .split(/[\r\n,|;]+/)
    .map((line) => line.trim())
    .filter(Boolean);

  for (const line of lines) {
    // 1. Explicit labeled serial pattern, e.g. "S/N: 408KTHK00221" or "SERIAL NO: 408 KTHK 00221"
    const labeledMatch = line.match(
      /(?:S\/N|S\.N\.|SN|SERIAL(?:\s*(?:NO\.?|NUMBER))?|SER(?:\s*NO\.?)?)\s*[:#=-]?\s*([0-9]{3}\s*[A-Z]{3,4}\s*[0-9]{5,6})\b/
    );
    if (labeledMatch?.[1]) {
      pushIfValid(labeledMatch[1].replace(/\s+/g, ''));
    }

    // 2. Strip any leading label prefix from the line and test individual tokens
    const lineWithoutPrefix = line.replace(LABEL_PREFIX_REGEX, '').trim();
    const rawTokens = lineWithoutPrefix.split(/[\s,()[\]{}]+/).filter(Boolean);

    for (const rawToken of rawTokens) {
      const cleaned = rawToken.replace(/^[:#=\s]+|[:#=\s]+$/g, '');
      // Keep dots, slashes, and hyphens intact here so model numbers like S3-Q12JA3AA or AC12SQ.NSJ are rejected
      pushIfValid(cleaned);
    }

    // 3. Handle space-separated serial chunks on a clean line (e.g. "408 KTHK 00221"),
    // avoiding merging across model numbers that contain ".", "/", or "-"
    const segmentsWithoutPunctuation = lineWithoutPrefix
      .split(/(?=\S*[./-])\S+/)
      .map((seg) => seg.trim())
      .filter(Boolean);

    for (const seg of segmentsWithoutPunctuation) {
      const spacedMatch = seg.match(
        /\b([0-9]{3})\s*([A-Z]{3,4})\s*([0-9]{5,6})\b/
      );
      if (spacedMatch) {
        pushIfValid(`${spacedMatch[1]}${spacedMatch[2]}${spacedMatch[3]}`);
      }
    }
  }

  return strictMatches[0] ?? flexMatches[0] ?? null;
}
