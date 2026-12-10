import type { RacModel } from '@/types/club';

export type ParsedSerialRowStatus =
  | 'matched_existing'
  | 'new_model'
  | 'unmatched_model'
  | 'duplicate'
  | 'invalid';

export interface ParsedModelSeed {
  rowNumber: number;
  code: string;
  name: string;
  displayName: string | null;
  series: string;
  capacity: string;
  basePoints: number;
  bonusPoints: number;
  serialPrefix: string;
  isExistingModel: boolean;
  hasExplicitMetadata: boolean;
  hasExplicitName: boolean;
  hasExplicitDisplayName: boolean;
  hasExplicitSeries: boolean;
  hasExplicitCapacity: boolean;
  hasExplicitBasePoints: boolean;
  hasExplicitBonusPoints: boolean;
  hasExplicitSerialPrefix: boolean;
}

export interface ParsedSerialRow {
  rowNumber: number;
  serialNumber: string;
  modelCode: string;
  modelName: string;
  matchedModelId?: string;
  matchStatus: ParsedSerialRowStatus;
  reason?: string;
  modelSeed?: ParsedModelSeed;
}

export interface ParsedSpreadsheetResult {
  fileName: string;
  sheetName: string;
  totalRows: number;
  hasSerials: boolean;
  matchedExistingCount: number;
  newModelRowCount: number;
  unmatchedCount: number;
  duplicateCount: number;
  duplicateModelCodeCount: number;
  invalidCount: number;
  uniqueModelsToSync: ParsedModelSeed[];
  existingModelsToUpdate: ParsedModelSeed[];
  newModelsToCreate: ParsedModelSeed[];
  unmatchedModelRefs: string[];
  serialRows: ParsedSerialRow[];
  rows: ParsedSerialRow[];
}

export interface SerialSyncProgress {
  stage: 'clearing' | 'models' | 'serials' | 'refreshing' | 'done';
  message: string;
  percent: number;
  processedRows: number;
  totalRows: number;
}

export interface SerialImportSyncResult {
  success: boolean;
  error?: string;
  createdModels: number;
  updatedModels: number;
  importedModels: number;
  insertedSerials: number;
  updatedSerials: number;
  importedSerials: number;
  skippedCount: number;
  unmatchedModels: string[];
  errors: string[];
}

function normalizeSpreadsheetHeader(key: string): string {
  return key.trim().toLowerCase().replace(/[^a-z0-9]/g, '');
}

function findMatchingColumnPresence(
  row: Record<string, unknown>,
  aliases: string[]
): boolean {
  return Object.keys(row).some((rawKey) =>
    aliases.includes(normalizeSpreadsheetHeader(rawKey))
  );
}

function readNormalizedCell(
  row: Record<string, unknown>,
  aliases: string[]
): string {
  for (const [rawKey, rawValue] of Object.entries(row)) {
    if (aliases.includes(normalizeSpreadsheetHeader(rawKey))) {
      if (rawValue === null || rawValue === undefined) return '';
      return String(rawValue).trim();
    }
  }
  return '';
}

function readNormalizedNumber(
  row: Record<string, unknown>,
  aliases: string[],
  fallback: number
): number {
  const raw = readNormalizedCell(row, aliases);
  if (!raw) return fallback;
  const parsed = Number(raw.replace(/,/g, ''));
  return Number.isFinite(parsed) ? parsed : fallback;
}

const SERIAL_ALIASES = [
  'serialnumber',
  'serialno',
  'serial',
  'sn',
  'serialcode',
  'acserial',
  'unitserial',
];

const MODEL_CODE_ALIASES = [
  'code',
  'modelcode',
  'model',
  'racmodel',
  'productcode',
  'itemcode',
  'sku',
];

const MODEL_NAME_ALIASES = [
  'name',
  'modelname',
  'productname',
  'product',
  'description',
  'modeldesc',
];

const DISPLAY_NAME_ALIASES = [
  'displayname',
  'label',
  'shortlabel',
  'khmername',
  'title',
];

const SERIES_ALIASES = ['series', 'modelseries', 'productseries'];
const CAPACITY_ALIASES = ['capacity', 'hp', 'btu', 'size', 'tonnage'];
const BASE_POINTS_ALIASES = ['basepoints', 'points', 'basepts', 'pts'];
const BONUS_POINTS_ALIASES = ['bonuspoints', 'bonus', 'bonuspts', 'promopoints'];
const PREFIX_ALIASES = ['serialprefix', 'prefix', 'snprefix'];

/**
 * Parses an uploaded `.xlsx`, `.xls`, or `.csv` file:
 * - Normalizes `code` (`String(code).trim().toUpperCase()`) and deduplicates `rac_models` by `code` (keeping the latest row).
 * - Supports models-only spreadsheets as well as combined or serial-focused spreadsheets.
 * - Deduplicates `serial_number` (keeping the latest row) so `.upsert(..., { onConflict: 'serial_number' })` never conflicts.
 */
export async function parseRacSerialSpreadsheet(
  file: File,
  existingModels: RacModel[]
): Promise<ParsedSpreadsheetResult> {
  const XLSX = await import('xlsx');
  const isCsv =
    file.name.toLowerCase().endsWith('.csv') ||
    file.type.toLowerCase().includes('csv');

  const workbook = isCsv
    ? XLSX.read(await file.text(), { type: 'string' })
    : XLSX.read(await file.arrayBuffer(), { type: 'array' });

  const firstSheetName = workbook.SheetNames[0];
  if (!firstSheetName) {
    throw new Error(
      'រកមិនឃើញ Sheet នៅក្នុងឯកសារទេ (No worksheet found).'
    );
  }

  const worksheet = workbook.Sheets[firstSheetName];
  const rawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(worksheet, {
    defval: '',
  });

  if (!rawRows || rawRows.length === 0) {
    throw new Error(
      'ឯកសារមិនមានទិន្នន័យទេ (Spreadsheet is empty).'
    );
  }

  // Build quick lookup maps against existing rac_models
  const modelByCode = new Map<string, RacModel>();
  const modelByName = new Map<string, RacModel>();
  const modelsSortedByPrefix = [...existingModels]
    .filter((m) => m.serialPrefix.trim().length >= 3)
    .sort((a, b) => b.serialPrefix.trim().length - a.serialPrefix.trim().length);

  for (const model of existingModels) {
    const codeKey = String(model.code ?? '').trim().toUpperCase();
    if (codeKey) modelByCode.set(codeKey, model);
    const nameKey = String(model.name ?? '').trim().toLowerCase();
    if (nameKey) modelByName.set(nameKey, model);
  }

  const firstRowSample = rawRows[0] ?? {};
  const fileHasSerialColumn = findMatchingColumnPresence(
    firstRowSample,
    SERIAL_ALIASES
  );

  // Deduplicate models by normalized `code` keeping the LATEST row
  const uniqueModelsMap = new Map<string, ParsedModelSeed>();
  let duplicateModelCodeCount = 0;

  // Deduplicate serials by normalized `serialNumber` keeping the LATEST row
  const dedupedSerialRowMap = new Map<string, ParsedSerialRow>();
  const unmatchedRefsSet = new Set<string>();
  const previewRows: ParsedSerialRow[] = [];

  let matchedExistingCount = 0;
  let newModelRowCount = 0;
  let unmatchedCount = 0;
  let duplicateCount = 0;
  let invalidCount = 0;
  let processedDataRows = 0;

  rawRows.forEach((rawRow, index) => {
    const rowNumber = index + 2; // 1-indexed + header row

    const rawSerial = readNormalizedCell(rawRow, SERIAL_ALIASES)
      .replace(/\s+/g, '')
      .toUpperCase();

    const rawModelCode = String(
      readNormalizedCell(rawRow, MODEL_CODE_ALIASES)
    )
      .trim()
      .toUpperCase();

    const rawModelName = readNormalizedCell(rawRow, MODEL_NAME_ALIASES);
    const hasDisplayNameCol = findMatchingColumnPresence(
      rawRow,
      DISPLAY_NAME_ALIASES
    );
    const rawDisplayName = readNormalizedCell(rawRow, DISPLAY_NAME_ALIASES);
    const hasSeriesCol = findMatchingColumnPresence(rawRow, SERIES_ALIASES);
    const rawSeries = readNormalizedCell(rawRow, SERIES_ALIASES);
    const rawCapacity = readNormalizedCell(rawRow, CAPACITY_ALIASES);
    const hasBasePoints =
      readNormalizedCell(rawRow, BASE_POINTS_ALIASES) !== '';
    const hasBonusPoints =
      readNormalizedCell(rawRow, BONUS_POINTS_ALIASES) !== '';
    const explicitPrefix = readNormalizedCell(
      rawRow,
      PREFIX_ALIASES
    ).toUpperCase();

    // Ignore completely blank trailing rows
    if (
      !rawSerial &&
      !rawModelCode &&
      !rawModelName &&
      !rawDisplayName &&
      !hasBasePoints &&
      !hasBonusPoints
    ) {
      return;
    }

    processedDataRows += 1;

    // ------------------------------------------------------------------
    // 1. Resolve & Deduplicate RAC Model Seed by normalized `code`
    //    (Always keep the LATEST row if `code` repeats in the file)
    // ------------------------------------------------------------------
    let matchedExisting: RacModel | undefined = rawModelCode
      ? modelByCode.get(rawModelCode)
      : undefined;

    if (!matchedExisting && rawModelName) {
      matchedExisting = modelByName.get(rawModelName.toLowerCase());
    }

    if (!matchedExisting && rawSerial && !rawModelCode && !rawModelName) {
      matchedExisting = modelsSortedByPrefix.find((m) =>
        rawSerial.startsWith(m.serialPrefix.trim().toUpperCase())
      );
    }

    const resolvedModelCode =
      rawModelCode ||
      matchedExisting?.code.trim().toUpperCase() ||
      (rawModelName
        ? rawModelName
            .toUpperCase()
            .replace(/[^A-Z0-9.-]/g, '')
            .slice(0, 20)
        : '');

    const hasModelFields = Boolean(
      rawModelName ||
        rawDisplayName ||
        rawSeries ||
        rawCapacity ||
        hasBasePoints ||
        hasBonusPoints ||
        explicitPrefix ||
        (!rawSerial && rawModelCode)
    );

    let resolvedModelSeed: ParsedModelSeed | undefined;

    if (resolvedModelCode && (hasModelFields || matchedExisting || rawModelCode)) {
      const basePoints = hasBasePoints
        ? Math.max(
            0,
            Math.min(
              10000,
              Math.round(
                readNormalizedNumber(
                  rawRow,
                  BASE_POINTS_ALIASES,
                  matchedExisting?.basePoints ?? 150
                )
              )
            )
          )
        : matchedExisting?.basePoints ?? 150;

      const bonusPoints = hasBonusPoints
        ? Math.max(
            0,
            Math.min(
              10000,
              Math.round(
                readNormalizedNumber(
                  rawRow,
                  BONUS_POINTS_ALIASES,
                  matchedExisting?.bonusPoints ?? 0
                )
              )
            )
          )
        : matchedExisting?.bonusPoints ?? 0;

      const resolvedName =
        rawModelName || matchedExisting?.name || resolvedModelCode;

      const resolvedDisplayName = hasDisplayNameCol
        ? rawDisplayName || null
        : matchedExisting?.displayName ?? null;

      const resolvedSeries = hasSeriesCol
        ? rawSeries || matchedExisting?.series || 'VM Series'
        : matchedExisting?.series || 'VM Series';

      const resolvedCapacity =
        rawCapacity || matchedExisting?.capacity || '1.0 HP';

      const resolvedPrefix =
        explicitPrefix ||
        matchedExisting?.serialPrefix ||
        (rawSerial.length >= 6
          ? rawSerial.slice(0, 6)
          : `LG-${resolvedModelCode.slice(0, 6)}`);

      resolvedModelSeed = {
        rowNumber,
        code: resolvedModelCode,
        name: resolvedName,
        displayName: resolvedDisplayName,
        series: resolvedSeries,
        capacity: resolvedCapacity,
        basePoints,
        bonusPoints,
        serialPrefix: resolvedPrefix,
        isExistingModel: Boolean(matchedExisting),
        hasExplicitMetadata: hasModelFields || !matchedExisting,
        hasExplicitName: Boolean(rawModelName),
        hasExplicitDisplayName: Boolean(hasDisplayNameCol && rawDisplayName),
        hasExplicitSeries: Boolean(hasSeriesCol && rawSeries),
        hasExplicitCapacity: Boolean(rawCapacity),
        hasExplicitBasePoints: hasBasePoints,
        hasExplicitBonusPoints: hasBonusPoints,
        hasExplicitSerialPrefix: Boolean(explicitPrefix),
      };

      // Only push into uniqueModelsMap if row is a model-only row, creates a new model, or updates model metadata
      if (!rawSerial || !matchedExisting || hasModelFields) {
        if (uniqueModelsMap.has(resolvedModelCode)) {
          duplicateModelCodeCount += 1;
        }
        // Always overwrite so the LATEST row wins for each normalized `code`
        uniqueModelsMap.set(resolvedModelCode, resolvedModelSeed);
      }
    }

    // ------------------------------------------------------------------
    // 2. If row has NO serial number: treat as Model-Only row (not an error)
    //    unless the spreadsheet requires serials and row also lacks model code
    // ------------------------------------------------------------------
    if (!rawSerial) {
      if (resolvedModelSeed) {
        // Model-only row — valid! Track in stats so preview is clear.
        if (matchedExisting) {
          matchedExistingCount += 1;
        } else {
          newModelRowCount += 1;
        }
        return;
      }

      invalidCount += 1;
      previewRows.push({
        rowNumber,
        serialNumber: '—',
        modelCode: rawModelCode || '—',
        modelName: rawModelName || '—',
        matchStatus: 'invalid',
        reason: fileHasSerialColumn
          ? 'គ្មានលេខស៊េរី ឬ Model Code (Missing serial_number and code)'
          : 'គ្មាន Model Code (Missing rac_models.code)',
      });
      return;
    }

    // ------------------------------------------------------------------
    // 3. Row HAS serial number: validate length & deduplicate keeping LATEST
    // ------------------------------------------------------------------
    if (rawSerial.length < 4) {
      invalidCount += 1;
      previewRows.push({
        rowNumber,
        serialNumber: rawSerial,
        modelCode: rawModelCode || '—',
        modelName: rawModelName || '—',
        matchStatus: 'invalid',
        reason: 'លេខស៊េរីខ្លីពេក (យ៉ាងតិច ៤ តួអក្សរ)',
      });
      return;
    }

    const hadDuplicateSerial = dedupedSerialRowMap.has(rawSerial);
    if (hadDuplicateSerial) {
      duplicateCount += 1;
    }

    if (matchedExisting) {
      const serialRow: ParsedSerialRow = {
        rowNumber,
        serialNumber: rawSerial,
        modelCode: matchedExisting.code.trim().toUpperCase(),
        modelName: resolvedModelSeed?.name || matchedExisting.name,
        matchedModelId: matchedExisting.id,
        matchStatus: 'matched_existing',
        modelSeed: resolvedModelSeed,
      };
      if (!hadDuplicateSerial) {
        matchedExistingCount += 1;
      }
      dedupedSerialRowMap.set(rawSerial, serialRow);
      previewRows.push(
        hadDuplicateSerial
          ? {
              ...serialRow,
              matchStatus: 'duplicate',
              reason:
                'លេខស៊េរីស្ទួនក្នុងឯកសារ — ប្រើជួរចុងក្រោយបង្អស់ (Latest row kept)',
            }
          : serialRow
      );
      return;
    }

    if (resolvedModelSeed) {
      const serialRow: ParsedSerialRow = {
        rowNumber,
        serialNumber: rawSerial,
        modelCode: resolvedModelSeed.code,
        modelName: resolvedModelSeed.name,
        matchStatus: 'new_model',
        reason: `ម៉ូដែលថ្មីមិនទាន់មានក្នុង rac_models (${resolvedModelSeed.code})`,
        modelSeed: resolvedModelSeed,
      };
      if (!hadDuplicateSerial) {
        newModelRowCount += 1;
      }
      dedupedSerialRowMap.set(rawSerial, serialRow);
      previewRows.push(
        hadDuplicateSerial
          ? {
              ...serialRow,
              matchStatus: 'duplicate',
              reason:
                'លេខស៊េរីស្ទួនក្នុងឯកសារ — ប្រើជួរចុងក្រោយបង្អស់ (Latest row kept)',
            }
          : serialRow
      );
      return;
    }

    // Serial present but no matching model code/name/prefix found
    unmatchedCount += 1;
    const refLabel = rawModelCode || rawModelName || `(Serial: ${rawSerial})`;
    unmatchedRefsSet.add(refLabel);
    previewRows.push({
      rowNumber,
      serialNumber: rawSerial,
      modelCode: rawModelCode || '—',
      modelName: rawModelName || '—',
      matchStatus: 'unmatched_model',
      reason:
        'រកមិនឃើញម៉ូដែលត្រូវគ្នាក្នុង rac_models (សូមបន្ថែមជួរឈរ code / model_code)',
    });
  });

  const uniqueModelsToSync = Array.from(uniqueModelsMap.values());
  const existingModelsToUpdate = uniqueModelsToSync.filter(
    (m) => m.isExistingModel
  );
  const newModelsToCreate = uniqueModelsToSync.filter(
    (m) => !m.isExistingModel
  );
  const serialRows = Array.from(dedupedSerialRowMap.values());

  if (
    processedDataRows === 0 ||
    (uniqueModelsToSync.length === 0 &&
      serialRows.length === 0 &&
      previewRows.length === 0)
  ) {
    throw new Error(
      'រកមិនឃើញជួរទិន្នន័យ code ឬ serial_number នៅក្នុងឯកសារទេ (No valid columns found).'
    );
  }

  return {
    fileName: file.name,
    sheetName: firstSheetName,
    totalRows: processedDataRows,
    hasSerials: serialRows.length > 0 || fileHasSerialColumn,
    matchedExistingCount,
    newModelRowCount,
    unmatchedCount,
    duplicateCount,
    duplicateModelCodeCount,
    invalidCount,
    uniqueModelsToSync,
    existingModelsToUpdate,
    newModelsToCreate,
    unmatchedModelRefs: Array.from(unmatchedRefsSet),
    serialRows,
    rows: previewRows,
  };
}
