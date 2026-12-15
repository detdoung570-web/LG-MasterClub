import { NextRequest, NextResponse } from 'next/server';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  createServerSupabaseClient,
  resolveSessionFromRequest,
  verifyCsrfOrigin,
} from '@/lib/serverAuth';
import { parsePointsValue } from '@/lib/pointsUtils';
import type { ParsedModelSeed } from '@/lib/racSerialImport';
import type { ProductSerialRecord, RacModel } from '@/types/club';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

type DbRow = Record<string, unknown>;

function strVal(row: DbRow, ...keys: string[]): string {
  for (const key of keys) {
    const val = row[key];
    if (typeof val === 'string' && val.trim().length > 0) {
      return val.trim();
    }
  }
  return '';
}

function numVal(row: DbRow, fallback: number, ...keys: string[]): number {
  for (const key of keys) {
    const val = row[key];
    if (typeof val === 'number' && Number.isFinite(val)) return val;
    if (typeof val === 'string' && val.trim() !== '') {
      const parsed = Number(val);
      if (Number.isFinite(parsed)) return parsed;
    }
  }
  return fallback;
}

function mapRacModelRow(row: DbRow): RacModel {
  const basePoints = numVal(row, 0, 'base_points', 'basePoints');
  const bonusPoints = numVal(row, 0, 'bonus_points', 'bonusPoints');
  const code = strVal(row, 'code', 'model_code').trim().toUpperCase();
  const displayName = strVal(row, 'display_name', 'displayName') || undefined;
  return {
    id: String(row.id ?? ''),
    code,
    name: strVal(row, 'name', 'model_name') || code,
    displayName,
    series: strVal(row, 'series') || 'VM Series',
    capacity: strVal(row, 'capacity') || '1.0 HP',
    basePoints,
    bonusPoints,
    serialPrefix:
      strVal(row, 'serial_prefix', 'serialPrefix') ||
      `LG-${code.slice(0, 6)}`,
    isDoublePromo:
      typeof row.is_double_promo === 'boolean'
        ? row.is_double_promo
        : bonusPoints > 0,
  };
}

async function upsertRacModelsBatch(
  client: SupabaseClient,
  rows: Array<{
    code: string;
    name: string;
    base_points: number;
    bonus_points: number;
    display_name: string | null;
    series: string | null;
    capacity: string;
    serial_prefix: string;
    is_double_promo: boolean;
  }>,
  existingByCode: Map<string, RacModel>
): Promise<{ ok: boolean; rows: DbRow[]; error?: string }> {
  if (rows.length === 0) {
    return { ok: true, rows: [] };
  }

  // Exact schema variant first, plus extended / fallback variants
  const variants: Array<Record<string, unknown>[]> = [
    rows,
    rows.map(
      ({ code, name, base_points, bonus_points, display_name, series }) => ({
        code,
        name,
        base_points,
        bonus_points,
        display_name,
        series,
      })
    ),
    rows.map(({ code, name, base_points, bonus_points, series }) => ({
      code,
      name,
      base_points,
      bonus_points,
      series,
    })),
    rows.map(({ code, name, base_points, bonus_points }) => ({
      code,
      name,
      base_points,
      bonus_points,
    })),
  ];

  let lastError = 'Unknown Supabase rac_models upsert error';

  for (const variantRows of variants) {
    const { data, error } = await client
      .from('rac_models')
      .upsert(variantRows, { onConflict: 'code' })
      .select('*');

    if (!error) {
      return { ok: true, rows: (data ?? []) as DbRow[] };
    }

    lastError = error.message;
    const msgLower = error.message.toLowerCase();

    // If table lacks a UNIQUE constraint on `code` yet, update matching existing rows by id & insert new rows
    if (
      error.code === '42P10' ||
      msgLower.includes('no unique or exclusion constraint')
    ) {
      const updatedAndInserted: DbRow[] = [];
      let manualFailed = false;

      const toInsert: Record<string, unknown>[] = [];
      for (const item of variantRows) {
        const codeKey = String(item.code ?? '').trim().toUpperCase();
        const existing = existingByCode.get(codeKey);
        if (existing?.id) {
          const { data: updData, error: updErr } = await client
            .from('rac_models')
            .update(item)
            .eq('id', existing.id)
            .select('*')
            .maybeSingle();
          if (updErr) {
            lastError = updErr.message;
            manualFailed = true;
            break;
          }
          if (!updData) {
            lastError =
              'rac_models row not found or update blocked by Supabase RLS policy.';
            manualFailed = true;
            break;
          }
          updatedAndInserted.push(updData as DbRow);
        } else {
          toInsert.push(item);
        }
      }

      if (!manualFailed && toInsert.length > 0) {
        const { data: insData, error: insErr } = await client
          .from('rac_models')
          .insert(toInsert)
          .select('*');
        if (insErr) {
          lastError = insErr.message;
          manualFailed = true;
        } else if (insData) {
          updatedAndInserted.push(...(insData as DbRow[]));
        }
      }

      if (!manualFailed) {
        return { ok: true, rows: updatedAndInserted };
      }
    }

    const isMissingColumn =
      error.code === '42703' ||
      error.code === 'PGRST204' ||
      msgLower.includes('column') ||
      msgLower.includes('schema cache');
    if (!isMissingColumn) {
      break;
    }
  }

  return { ok: false, rows: [], error: lastError };
}

function mapProductSerialRow(
  row: DbRow,
  modelCodeById: Map<string, { code: string; name: string }>
): ProductSerialRecord {
  const modelId = strVal(row, 'model_id', 'rac_model_id') || undefined;
  const matchedModel = modelId ? modelCodeById.get(modelId) : undefined;
  const modelCode =
    strVal(row, 'model_code', 'code') || matchedModel?.code || '';
  const modelName =
    strVal(row, 'model_name', 'name') || matchedModel?.name || undefined;

  return {
    id: String(row.id ?? ''),
    serialNumber: strVal(row, 'serial_number', 'serial').toUpperCase(),
    modelId,
    modelCode,
    modelName,
    status: strVal(row, 'status') || 'available',
    createdAt: strVal(row, 'created_at') || undefined,
  };
}

function isMissingTableError(error: { code?: string; message?: string }): boolean {
  const msg = (error.message ?? '').toLowerCase();
  return (
    error.code === '42P01' ||
    error.code === 'PGRST205' ||
    msg.includes('does not exist') ||
    msg.includes('could not find the table')
  );
}

async function fetchAllProductSerialRows(
  client: SupabaseClient
): Promise<{ rows: DbRow[]; error?: string }> {
  const allRows: DbRow[] = [];
  const pageSize = 1000;

  for (let page = 0; page < 10; page += 1) {
    const from = page * pageSize;
    const to = from + pageSize - 1;
    const { data, error } = await client
      .from('product_serials')
      .select('*')
      .order('created_at', { ascending: false })
      .range(from, to);

    if (error) {
      if (isMissingTableError(error)) {
        return { rows: [] };
      }
      // Fallback without order if created_at doesn't exist
      const fallback = await client
        .from('product_serials')
        .select('*')
        .range(from, to);
      if (fallback.error) {
        if (isMissingTableError(fallback.error)) {
          return { rows: [] };
        }
        return { rows: allRows, error: fallback.error.message };
      }
      const chunk = (fallback.data ?? []) as DbRow[];
      allRows.push(...chunk);
      if (chunk.length < pageSize) break;
      continue;
    }

    const chunk = (data ?? []) as DbRow[];
    allRows.push(...chunk);
    if (chunk.length < pageSize) break;
  }

  return { rows: allRows };
}

async function clearAllProductSerials(
  client: SupabaseClient
): Promise<{ ok: boolean; error?: string }> {
  const { error } = await client
    .from('product_serials')
    .delete()
    .not('id', 'is', null);

  if (error) {
    if (isMissingTableError(error)) {
      return {
        ok: false,
        error:
          'តារាង product_serials មិនទាន់ត្រូវបានបង្កើតក្នុង Supabase ទេ (Table public.product_serials not found — please run the SQL migration).',
      };
    }
    // Fallback delete filter if id column differs
    const fallback = await client
      .from('product_serials')
      .delete()
      .neq('serial_number', '__nonexistent__');
    if (fallback.error) {
      return {
        ok: false,
        error: `មិនអាចលុប product_serials បានទេ: ${fallback.error.message}`,
      };
    }
  }
  return { ok: true };
}

async function upsertProductSerialBatch(
  client: SupabaseClient,
  payloads: Array<{
    serial_number: string;
    model_id: string;
    model_code: string;
    model_name: string;
    status: string;
  }>
): Promise<{ ok: boolean; error?: string }> {
  const variants: Array<Record<string, unknown>[]> = [
    payloads,
    payloads.map(({ serial_number, model_id, model_code, status }) => ({
      serial_number,
      model_id,
      model_code,
      status,
    })),
    payloads.map(({ serial_number, model_id, model_code }) => ({
      serial_number,
      model_id,
      model_code,
    })),
    payloads.map(({ serial_number, model_id }) => ({
      serial_number,
      model_id,
    })),
    payloads.map(({ serial_number, model_code }) => ({
      serial_number,
      model_code,
    })),
  ];

  let lastError = 'Unknown Supabase product_serials error';

  for (const variantPayloads of variants) {
    const { error } = await client
      .from('product_serials')
      .upsert(variantPayloads, { onConflict: 'serial_number' });

    if (!error) {
      return { ok: true };
    }

    lastError = error.message;
    if (isMissingTableError(error)) {
      return {
        ok: false,
        error:
          'តារាង product_serials មិនទាន់មានក្នុង Supabase ទេ — សូម Run SQL Migration ជាមុនសិន។',
      };
    }

    const msgLower = error.message.toLowerCase();
    // If table lacks a unique constraint on serial_number, insert/update manually
    if (
      error.code === '42P10' ||
      msgLower.includes('no unique or exclusion constraint')
    ) {
      const serialList = variantPayloads.map((v) => String(v.serial_number));
      const { data: existingData } = await client
        .from('product_serials')
        .select('id, serial_number')
        .in('serial_number', serialList);

      const existingMap = new Map<string, string>();
      for (const row of (existingData ?? []) as DbRow[]) {
        const sn = strVal(row, 'serial_number').toUpperCase();
        if (sn && row.id) existingMap.set(sn, String(row.id));
      }

      const toInsert = variantPayloads.filter(
        (v) => !existingMap.has(String(v.serial_number))
      );
      const toUpdate = variantPayloads.filter((v) =>
        existingMap.has(String(v.serial_number))
      );

      let manualFailed = false;
      if (toInsert.length > 0) {
        const { error: insertErr } = await client
          .from('product_serials')
          .insert(toInsert);
        if (insertErr) {
          lastError = insertErr.message;
          manualFailed = true;
        }
      }

      if (!manualFailed && toUpdate.length > 0) {
        for (const item of toUpdate) {
          const id = existingMap.get(String(item.serial_number));
          if (!id) continue;
          const { error: updErr } = await client
            .from('product_serials')
            .update(item)
            .eq('id', id);
          if (updErr) {
            lastError = updErr.message;
            manualFailed = true;
            break;
          }
        }
      }

      if (!manualFailed) {
        return { ok: true };
      }
    }

    const isMissingColumn =
      error.code === '42703' ||
      error.code === 'PGRST204' ||
      msgLower.includes('column') ||
      msgLower.includes('schema cache');
    if (!isMissingColumn) {
      break;
    }
  }

  return { ok: false, error: lastError };
}

async function requireAdmin(req: NextRequest): Promise<NextResponse | null> {
  const { session } = await resolveSessionFromRequest(req);
  if (!session) {
    return NextResponse.json(
      { success: false, error: 'Authentication required.' },
      { status: 401 }
    );
  }
  if (session.role !== 'admin') {
    return NextResponse.json(
      { success: false, error: 'Admin privileges required.' },
      { status: 403 }
    );
  }
  return null;
}

export async function GET(req: NextRequest) {
  try {
    const authErr = await requireAdmin(req);
    if (authErr) return authErr;

    const client = createServerSupabaseClient();
    if (!client) {
      return NextResponse.json(
        { success: false, error: 'Supabase is not configured on the server.' },
        { status: 500 }
      );
    }

    const [modelsRes, serialsRes] = await Promise.all([
      client.from('rac_models').select('*'),
      fetchAllProductSerialRows(client),
    ]);

    if (modelsRes.error) {
      return NextResponse.json(
        {
          success: false,
          error: `Supabase rac_models error: ${modelsRes.error.message}`,
        },
        { status: 500 }
      );
    }

    const racModels = ((modelsRes.data ?? []) as DbRow[]).map(mapRacModelRow);
    const modelById = new Map(
      racModels.map((m) => [m.id, { code: m.code, name: m.name }])
    );
    const productSerials = serialsRes.rows.map((r) =>
      mapProductSerialRow(r, modelById)
    );

    const countsByModelId = new Map<string, number>();
    const countsByModelCode = new Map<string, number>();
    for (const serial of productSerials) {
      if (serial.modelId) {
        countsByModelId.set(
          serial.modelId,
          (countsByModelId.get(serial.modelId) ?? 0) + 1
        );
      } else if (serial.modelCode) {
        const key = serial.modelCode.trim().toUpperCase();
        countsByModelCode.set(key, (countsByModelCode.get(key) ?? 0) + 1);
      }
    }

    const modelsWithCounts = racModels.map((m) => ({
      ...m,
      serialCount:
        (countsByModelId.get(m.id) ?? 0) +
        (countsByModelCode.get(m.code.trim().toUpperCase()) ?? 0),
    }));

    return NextResponse.json(
      {
        success: true,
        racModels: modelsWithCounts,
        productSerials,
        warning: serialsRes.error,
      },
      { status: 200, headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (err) {
    console.error('[/api/admin/product-serials][GET] Error:', err);
    return NextResponse.json(
      {
        success: false,
        error:
          err instanceof Error
            ? err.message
            : 'Internal server error fetching product serials.',
      },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    if (!verifyCsrfOrigin(req)) {
      return NextResponse.json(
        { success: false, error: 'Invalid request origin.' },
        { status: 403 }
      );
    }

    const authErr = await requireAdmin(req);
    if (authErr) return authErr;

    const client = createServerSupabaseClient();
    if (!client) {
      return NextResponse.json(
        { success: false, error: 'Supabase is not configured on the server.' },
        { status: 500 }
      );
    }

    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return NextResponse.json(
        { success: false, error: 'Invalid JSON request body.' },
        { status: 400 }
      );
    }

    if (!body || typeof body !== 'object') {
      return NextResponse.json(
        { success: false, error: 'Request payload is required.' },
        { status: 400 }
      );
    }

    const payload = body as Record<string, unknown>;
    const action = payload.action;

    if (action === 'clear') {
      const cleared = await clearAllProductSerials(client);
      if (!cleared.ok) {
        return NextResponse.json(
          { success: false, error: cleared.error },
          { status: 400 }
        );
      }
      return NextResponse.json({ success: true });
    }

    if (action === 'sync_models') {
      const autoCreateMissingModels = payload.autoCreateMissingModels !== false;
      const incomingModelsRaw = Array.isArray(payload.models)
        ? (payload.models as ParsedModelSeed[])
        : [];

      // Deduplicate incoming models by normalized uppercase `code` (keeping the latest row)
      const dedupedIncomingMap = new Map<string, ParsedModelSeed>();
      for (const seed of incomingModelsRaw) {
        const normalizedCode = String(seed.code ?? '')
          .trim()
          .toUpperCase();
        if (!normalizedCode) continue;
        dedupedIncomingMap.set(normalizedCode, {
          ...seed,
          code: normalizedCode,
        });
      }

      const { data: existingRows, error: fetchErr } = await client
        .from('rac_models')
        .select('*');
      if (fetchErr) {
        return NextResponse.json(
          {
            success: false,
            error: `Supabase rac_models error: ${fetchErr.message}`,
          },
          { status: 500 }
        );
      }

      const existingByCode = new Map<string, RacModel>();
      const rawCodeById = new Map<string, string>();
      for (const row of (existingRows ?? []) as DbRow[]) {
        const rawCode = strVal(row, 'code', 'model_code');
        const mapped = mapRacModelRow(row);
        if (mapped.code) {
          existingByCode.set(mapped.code, mapped);
          if (mapped.id) {
            rawCodeById.set(mapped.id, rawCode);
          }
        }
      }

      const racModelRows: Array<{
        code: string;
        name: string;
        base_points: number;
        bonus_points: number;
        display_name: string | null;
        series: string | null;
        capacity: string;
        serial_prefix: string;
        is_double_promo: boolean;
      }> = [];

      let createdModels = 0;
      let updatedModels = 0;

      for (const seed of dedupedIncomingMap.values()) {
        const code = seed.code;
        const existing = existingByCode.get(code);

        if (!existing && !autoCreateMissingModels) {
          continue;
        }

        // Normalize legacy mixed-case/untrimmed DB code in place so onConflict:'code' preserves existing id
        if (existing?.id) {
          const rawDbCode = rawCodeById.get(existing.id);
          if (rawDbCode && rawDbCode !== code) {
            await client
              .from('rac_models')
              .update({ code })
              .eq('id', existing.id);
          }
        }

        const basePoints =
          seed.hasExplicitBasePoints || !existing
            ? parsePointsValue(seed.basePoints, 0)
            : existing.basePoints;

        const bonusPoints =
          seed.hasExplicitBonusPoints || !existing
            ? parsePointsValue(seed.bonusPoints, 0)
            : existing.bonusPoints;

        const resolvedName =
          seed.hasExplicitName || !existing
            ? String(seed.name ?? code).trim() || existing?.name || code
            : existing.name;

        const resolvedSeries =
          seed.hasExplicitSeries || !existing
            ? String(seed.series ?? 'VM Series').trim() || null
            : existing.series || null;

        const resolvedDisplayName = seed.hasExplicitDisplayName
          ? seed.displayName?.trim() || null
          : existing?.displayName ?? (seed.displayName?.trim() || null);

        const resolvedCapacity =
          seed.hasExplicitCapacity || !existing
            ? String(seed.capacity ?? '1.0 HP').trim() || '1.0 HP'
            : existing.capacity || '1.0 HP';

        const resolvedPrefix =
          seed.hasExplicitSerialPrefix || !existing
            ? String(seed.serialPrefix ?? `LG-${code.slice(0, 6)}`)
                .trim()
                .toUpperCase() || `LG-${code.slice(0, 6)}`
            : existing.serialPrefix;

        if (existing) {
          updatedModels += 1;
        } else {
          createdModels += 1;
        }

        racModelRows.push({
          code,
          name: resolvedName,
          base_points: basePoints,
          bonus_points: bonusPoints,
          display_name: resolvedDisplayName,
          series: resolvedSeries,
          capacity: resolvedCapacity,
          serial_prefix: resolvedPrefix,
          is_double_promo: bonusPoints > 0,
        });
      }

      let upsertedModels: RacModel[] = [];
      if (racModelRows.length > 0) {
        const upsertRes = await upsertRacModelsBatch(
          client,
          racModelRows,
          existingByCode
        );
        if (!upsertRes.ok) {
          return NextResponse.json(
            {
              success: false,
              error: `Supabase rac_models upsert error: ${upsertRes.error}`,
            },
            { status: 500 }
          );
        }
        upsertedModels = upsertRes.rows.map(mapRacModelRow);
      }

      const { data: refreshedRows } = await client
        .from('rac_models')
        .select('*');
      const modelMap: Record<
        string,
        { id: string; code: string; name: string }
      > = {};
      for (const row of (refreshedRows ?? []) as DbRow[]) {
        const mapped = mapRacModelRow(row);
        if (mapped.code && mapped.id) {
          modelMap[mapped.code] = {
            id: mapped.id,
            code: mapped.code,
            name: mapped.name,
          };
        }
      }

      return NextResponse.json({
        success: true,
        createdModels,
        updatedModels,
        upsertedModels,
        modelMap,
      });
    }

    if (action === 'upsert_serials') {
      const incomingRows = Array.isArray(payload.rows)
        ? (payload.rows as Array<{
            rowNumber?: number;
            serialNumber?: string;
            modelId?: string;
            modelCode?: string;
            modelName?: string;
          }>)
        : [];

      if (incomingRows.length === 0) {
        return NextResponse.json({
          success: true,
          insertedSerials: 0,
          updatedSerials: 0,
          skippedCount: 0,
          unmatchedModels: [],
          errors: [],
        });
      }

      if (incomingRows.length > 500) {
        return NextResponse.json(
          {
            success: false,
            error: 'Batch size exceeds 500 rows limit.',
          },
          { status: 400 }
        );
      }

      const { data: modelRows, error: modelErr } = await client
        .from('rac_models')
        .select('*');
      if (modelErr) {
        return NextResponse.json(
          {
            success: false,
            error: `Supabase rac_models lookup error: ${modelErr.message}`,
          },
          { status: 500 }
        );
      }

      const modelByCode = new Map<string, RacModel>();
      const modelById = new Map<string, RacModel>();
      for (const row of (modelRows ?? []) as DbRow[]) {
        const mapped = mapRacModelRow(row);
        if (mapped.code) {
          modelByCode.set(mapped.code, mapped);
        }
        if (mapped.id) {
          modelById.set(mapped.id, mapped);
        }
      }

      // Deduplicate by serial_number (keeping the latest row) so onConflict:'serial_number' never duplicates
      const validPayloadBySerial = new Map<
        string,
        {
          serial_number: string;
          model_id: string;
          model_code: string;
          model_name: string;
          status: string;
        }
      >();
      const unmatchedModelsSet = new Set<string>();
      const errors: string[] = [];
      let skippedCount = 0;

      for (const row of incomingRows) {
        const sn = String(row.serialNumber ?? '')
          .trim()
          .toUpperCase();
        const mc = String(row.modelCode ?? '')
          .trim()
          .toUpperCase();
        const mid = String(row.modelId ?? '').trim();
        const rowNum = Number(row.rowNumber) || 0;

        if (!sn || sn.length < 4) {
          skippedCount += 1;
          errors.push(
            `ជួរទី ${rowNum || '?'}: លេខស៊េរីមិនត្រឹមត្រូវ ("${sn || 'empty'}")`
          );
          continue;
        }

        const matchedModel =
          (mid ? modelById.get(mid) : undefined) ||
          (mc ? modelByCode.get(mc) : undefined);

        if (!matchedModel || !matchedModel.id) {
          skippedCount += 1;
          const missingRef = mc || `(Serial ${sn})`;
          unmatchedModelsSet.add(missingRef);
          errors.push(
            `ជួរទី ${rowNum || '?'} (${sn}): រកមិនឃើញម៉ូដែល "${missingRef}" ក្នុង rac_models`
          );
          continue;
        }

        validPayloadBySerial.set(sn, {
          serial_number: sn,
          model_id: matchedModel.id,
          model_code: matchedModel.code,
          model_name:
            String(row.modelName ?? matchedModel.name).trim() ||
            matchedModel.name,
          status: 'available',
        });
      }

      const validPayloads = Array.from(validPayloadBySerial.values());
      let insertedSerials = 0;
      let updatedSerials = 0;

      if (validPayloads.length > 0) {
        const serialNumbers = validPayloads.map((p) => p.serial_number);
        const { data: existingSerialRows, error: probeErr } = await client
          .from('product_serials')
          .select('serial_number')
          .in('serial_number', serialNumbers);

        if (probeErr && isMissingTableError(probeErr)) {
          return NextResponse.json(
            {
              success: false,
              error:
                'តារាង product_serials មិនទាន់មានក្នុង Supabase ទេ — សូម Run SQL Migration 20261209_product_serials_relation.sql ជាមុនសិន។',
            },
            { status: 400 }
          );
        }

        const existingSet = new Set<string>(
          ((existingSerialRows ?? []) as DbRow[]).map((r) =>
            strVal(r, 'serial_number').toUpperCase()
          )
        );

        const upsertRes = await upsertProductSerialBatch(client, validPayloads);
        if (!upsertRes.ok) {
          return NextResponse.json(
            {
              success: false,
              error: `Supabase product_serials sync error: ${upsertRes.error}`,
            },
            { status: 500 }
          );
        }

        for (const item of validPayloads) {
          if (existingSet.has(item.serial_number)) {
            updatedSerials += 1;
          } else {
            insertedSerials += 1;
          }
        }
      }

      return NextResponse.json({
        success: true,
        insertedSerials,
        updatedSerials,
        skippedCount,
        unmatchedModels: Array.from(unmatchedModelsSet),
        errors,
      });
    }

    return NextResponse.json(
      { success: false, error: 'Unsupported action.' },
      { status: 400 }
    );
  } catch (err) {
    console.error('[/api/admin/product-serials][POST] Error:', err);
    return NextResponse.json(
      {
        success: false,
        error:
          err instanceof Error
            ? err.message
            : 'Internal server error syncing product serials.',
      },
      { status: 500 }
    );
  }
}

export async function DELETE(req: NextRequest) {
  try {
    if (!verifyCsrfOrigin(req)) {
      return NextResponse.json(
        { success: false, error: 'Invalid request origin.' },
        { status: 403 }
      );
    }

    const authErr = await requireAdmin(req);
    if (authErr) return authErr;

    const client = createServerSupabaseClient();
    if (!client) {
      return NextResponse.json(
        { success: false, error: 'Supabase is not configured on the server.' },
        { status: 500 }
      );
    }

    const cleared = await clearAllProductSerials(client);
    if (!cleared.ok) {
      return NextResponse.json(
        { success: false, error: cleared.error },
        { status: 400 }
      );
    }

    return NextResponse.json({ success: true });
  } catch (err) {
    console.error('[/api/admin/product-serials][DELETE] Error:', err);
    return NextResponse.json(
      {
        success: false,
        error:
          err instanceof Error
            ? err.message
            : 'Internal server error clearing product serials.',
      },
      { status: 500 }
    );
  }
}
