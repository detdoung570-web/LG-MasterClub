'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Edit3,
  Eye,
  EyeOff,
  ListOrdered,
  Loader2,
  Plus,
  RefreshCw,
  Save,
  Search,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { formatPointsValue, parsePointsValue } from '@/lib/pointsUtils';
import { scrollMainViewToTop } from '@/lib/scrollUtils';
import {
  deleteAdminPointsTableRowViaApi,
  fetchAdminPointsTableViaApi,
  reorderAdminPointsTableViaApi,
  saveAdminPointsTableRowViaApi,
} from '@/lib/supabaseClient';
import type { PointsTableModelRecord } from '@/types/club';

interface AdminPointsTablePanelProps {
  authToken?: string | null;
  initialRows?: PointsTableModelRecord[];
  onRefreshData: () => Promise<void>;
}

const HP_PRESETS = ['1HP', '1.5HP', '2HP', '2.5HP', '3HP'];

export default function AdminPointsTablePanel({
  authToken,
  initialRows = [],
  onRefreshData,
}: AdminPointsTablePanelProps) {
  const [rows, setRows] = useState<PointsTableModelRecord[]>(initialRows);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [busyRowId, setBusyRowId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'hidden'>('all');

  // Add / Edit Form State
  const [editingId, setEditingId] = useState<string | null>(null);
  const [sortOrderInput, setSortOrderInput] = useState<string>('1');
  const [modelCodeInput, setModelCodeInput] = useState<string>('');
  const [hpLabelInput, setHpLabelInput] = useState<string>('1HP');
  const [pointsInput, setPointsInput] = useState<string>('5');
  const [isActiveInput, setIsActiveInput] = useState<boolean>(true);

  // Delete Confirmation Modal State
  const [deleteTarget, setDeleteTarget] =
    useState<PointsTableModelRecord | null>(null);
  const [isDeleting, setIsDeleting] = useState<boolean>(false);

  const [alert, setAlert] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  const loadRows = useCallback(async () => {
    setIsLoading(true);
    const res = await fetchAdminPointsTableViaApi(authToken);
    setIsLoading(false);
    if (!res.success) {
      setAlert({
        type: 'error',
        message:
          res.error ?? 'មិនអាចទាញទិន្នន័យតារាងពិន្ទុបានទេ (Failed to load).',
      });
      return;
    }
    setRows(res.rows);
    if (!editingId) {
      setSortOrderInput(String(res.rows.length + 1));
    }
  }, [authToken, editingId]);

  useEffect(() => {
    let mounted = true;
    void fetchAdminPointsTableViaApi(authToken).then((res) => {
      if (!mounted) return;
      setIsLoading(false);
      if (res.success) {
        setRows(res.rows);
        setSortOrderInput(String(res.rows.length + 1));
      } else if (res.error) {
        setAlert({ type: 'error', message: res.error });
      }
    });
    return () => {
      mounted = false;
    };
  }, [authToken]);

  const resetForm = useCallback(
    (nextCount?: number) => {
      setEditingId(null);
      setSortOrderInput(String((nextCount ?? rows.length) + 1));
      setModelCodeInput('');
      setHpLabelInput('1HP');
      setPointsInput('5');
      setIsActiveInput(true);
    },
    [rows.length]
  );

  const handleStartEdit = (row: PointsTableModelRecord) => {
    setAlert(null);
    setEditingId(row.id);
    setSortOrderInput(String(row.sortOrder));
    setModelCodeInput(row.modelCode);
    setHpLabelInput(row.hpLabel);
    setPointsInput(String(row.points));
    setIsActiveInput(row.isActive);
    scrollMainViewToTop();
  };

  const handleSubmitForm = async (e: React.FormEvent) => {
    e.preventDefault();
    setAlert(null);

    const cleanCode = modelCodeInput.trim().toUpperCase();
    const cleanHp = hpLabelInput.trim() || '1HP';
    const parsedPoints = parsePointsValue(pointsInput, NaN);
    const parsedSortOrder = Math.max(
      1,
      Math.round(Number(sortOrderInput) || rows.length + 1)
    );

    if (cleanCode.length < 2) {
      setAlert({
        type: 'error',
        message: 'សូមបញ្ចូលលេខកូដម៉ូដែល (Model Code) យ៉ាងតិច ២ តួអក្សរ។',
      });
      return;
    }

    if (!Number.isFinite(parsedPoints) || parsedPoints <= 0) {
      setAlert({
        type: 'error',
        message: 'ពិន្ទុដែលទទួលបានត្រូវតែជាចំនួនវិជ្ជមានធំជាង 0 (Points > 0)។',
      });
      return;
    }

    setIsSaving(true);
    const res = await saveAdminPointsTableRowViaApi(
      {
        id: editingId,
        sortOrder: parsedSortOrder,
        modelCode: cleanCode,
        hpLabel: cleanHp,
        points: parsedPoints,
        isActive: isActiveInput,
      },
      authToken
    );
    setIsSaving(false);

    if (!res.success || !res.data) {
      setAlert({
        type: 'error',
        message: res.error ?? 'មិនអាចរក្សាទុកម៉ូដែលបានទេ។',
      });
      return;
    }

    setRows(res.data.rows);
    resetForm(res.data.rows.length);
    setAlert({
      type: 'success',
      message: editingId
        ? `បានកែប្រែម៉ូដែល ${cleanCode} (${cleanHp} · ${formatPointsValue(parsedPoints)} Points) រួចរាល់!`
        : `បានបន្ថែមម៉ូដែល ${cleanCode} (${cleanHp} · ${formatPointsValue(parsedPoints)} Points) ចូលតារាងពិន្ទុរួចរាល់!`,
    });
    await onRefreshData();
  };

  const handleToggleVisibility = async (row: PointsTableModelRecord) => {
    setAlert(null);
    setBusyRowId(row.id);
    const res = await saveAdminPointsTableRowViaApi(
      {
        id: row.id,
        sortOrder: row.sortOrder,
        modelCode: row.modelCode,
        hpLabel: row.hpLabel,
        points: row.points,
        isActive: !row.isActive,
      },
      authToken
    );
    setBusyRowId(null);

    if (!res.success || !res.data) {
      setAlert({
        type: 'error',
        message: res.error ?? 'មិនអាចប្តូរស្ថានភាពបង្ហាញបានទេ។',
      });
      return;
    }

    setRows(res.data.rows);
    setAlert({
      type: 'success',
      message: !row.isActive
        ? `បានបើកការបង្ហាញម៉ូដែល ${row.modelCode} នៅក្នុងតារាងពិន្ទុ។`
        : `បានលាក់ម៉ូដែល ${row.modelCode} ចេញពីតារាងពិន្ទុ។`,
    });
    await onRefreshData();
  };

  const handleMoveRow = async (indexInFullList: number, direction: 'up' | 'down') => {
    const targetIndex =
      direction === 'up' ? indexInFullList - 1 : indexInFullList + 1;
    if (targetIndex < 0 || targetIndex >= rows.length) return;

    const reordered = [...rows];
    const [moved] = reordered.splice(indexInFullList, 1);
    reordered.splice(targetIndex, 0, moved);

    const optimistic = reordered.map((item, idx) => ({
      ...item,
      sortOrder: idx + 1,
    }));
    setRows(optimistic);
    setBusyRowId(moved.id);
    setAlert(null);

    const res = await reorderAdminPointsTableViaApi(
      optimistic.map((r) => r.id),
      authToken
    );
    setBusyRowId(null);

    if (!res.success || !res.data) {
      await loadRows();
      setAlert({
        type: 'error',
        message: res.error ?? 'មិនអាចរៀបលំដាប់តារាងពិន្ទុបានទេ។',
      });
      return;
    }

    setRows(res.data.rows);
    await onRefreshData();
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setAlert(null);
    setIsDeleting(true);
    const res = await deleteAdminPointsTableRowViaApi(deleteTarget.id, authToken);
    setIsDeleting(false);

    if (!res.success || !res.data) {
      setAlert({
        type: 'error',
        message: res.error ?? 'មិនអាចលុបម៉ូដែលបានទេ។',
      });
      setDeleteTarget(null);
      return;
    }

    const deletedCode = deleteTarget.modelCode;
    if (editingId === deleteTarget.id) {
      resetForm(res.data.rows.length);
    }
    setDeleteTarget(null);
    setRows(res.data.rows);
    setAlert({
      type: 'success',
      message: `បានលុបម៉ូដែល ${deletedCode} ចេញពីតារាងពិន្ទុរួចរាល់។`,
    });
    await onRefreshData();
  };

  const counts = useMemo(() => {
    let active = 0;
    let hidden = 0;
    for (const r of rows) {
      if (r.isActive) active += 1;
      else hidden += 1;
    }
    return { all: rows.length, active, hidden };
  }, [rows]);

  const filteredRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return rows.filter((r) => {
      if (statusFilter === 'active' && !r.isActive) return false;
      if (statusFilter === 'hidden' && r.isActive) return false;
      if (!q) return true;
      return (
        r.modelCode.toLowerCase().includes(q) ||
        r.hpLabel.toLowerCase().includes(q) ||
        String(r.points).includes(q)
      );
    });
  }, [rows, searchQuery, statusFilter]);

  const isFiltered = Boolean(searchQuery.trim()) || statusFilter !== 'all';

  return (
    <div className="space-y-6">
      {/* Form Card: Add / Edit Points Table Model */}
      <section className="rounded-2xl bg-white border border-zinc-200 shadow-sm p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-200 pb-3.5">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#FDF2F4] border border-[#F3C6D0] flex items-center justify-center shrink-0">
              <ListOrdered className="w-5 h-5 text-[#A51438]" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900">
                {editingId
                  ? 'កែប្រែម៉ូដែលក្នុងតារាងពិន្ទុ (Update Model)'
                  : 'គ្រប់គ្រងតារាងពិន្ទុ (Points Table Models CMS)'}
              </h2>
              <p className="text-xs text-slate-500">
                បន្ថែម កែប្រែ រៀបលំដាប់ និងបើក/បិទម៉ូដែលសម្រាប់ផ្ទាំង រង្វាន់ → តារាងពិន្ទុ
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {editingId && (
              <button
                type="button"
                onClick={() => resetForm()}
                className="touch-manipulation min-h-[38px] px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-slate-700 inline-flex items-center gap-1"
              >
                <X className="w-3.5 h-3.5" />
                <span>បោះបង់ការកែប្រែ</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => void loadRows()}
              disabled={isLoading}
              className="touch-manipulation min-h-[38px] px-3 py-1.5 rounded-xl bg-slate-50 hover:bg-[#FDF2F4] border border-zinc-200 text-xs font-semibold text-[#A51438] inline-flex items-center gap-1.5 transition-colors disabled:opacity-60"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`}
              />
              <span>ធ្វើបច្ចុប្បន្នភាព</span>
            </button>
          </div>
        </div>

        {alert && (
          <div
            role="alert"
            className={`flex items-start gap-2 rounded-xl px-3.5 py-2.5 text-xs font-medium border ${
              alert.type === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                : 'bg-rose-50 border-rose-200 text-rose-800'
            }`}
          >
            {alert.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
            ) : (
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
            )}
            <span>{alert.message}</span>
          </div>
        )}

        <form onSubmit={handleSubmitForm} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
            <div className="sm:col-span-2 space-y-1">
              <label
                htmlFor="pt-sort-order"
                className="block text-xs font-semibold text-slate-700"
              >
                លេខរៀង *
              </label>
              <input
                id="pt-sort-order"
                type="number"
                min={1}
                step={1}
                value={sortOrderInput}
                onChange={(e) => setSortOrderInput(e.target.value)}
                className="w-full min-h-[42px] rounded-xl bg-slate-50 border border-slate-300 focus:bg-white focus:border-[#A51438] focus:outline-none px-3 py-2 text-xs font-mono tabular-nums text-slate-900"
              />
            </div>

            <div className="sm:col-span-4 space-y-1">
              <label
                htmlFor="pt-model-code"
                className="block text-xs font-semibold text-slate-700"
              >
                ម៉ូដែល (Model Code) *
              </label>
              <input
                id="pt-model-code"
                type="text"
                value={modelCodeInput}
                onChange={(e) => setModelCodeInput(e.target.value)}
                placeholder="ឧ. S3-Q09SJ310 ឬ VV092C5.J1"
                required
                className="w-full min-h-[42px] rounded-xl bg-slate-50 border border-slate-300 focus:bg-white focus:border-[#A51438] focus:outline-none px-3 py-2 text-xs font-mono uppercase text-slate-900"
              />
            </div>

            <div className="sm:col-span-3 space-y-1">
              <label
                htmlFor="pt-hp-label"
                className="block text-xs font-semibold text-slate-700"
              >
                ចំនួនសេស (HP) *
              </label>
              <input
                id="pt-hp-label"
                type="text"
                value={hpLabelInput}
                onChange={(e) => setHpLabelInput(e.target.value)}
                placeholder="1HP / 1.5HP / 2HP"
                required
                className="w-full min-h-[42px] rounded-xl bg-slate-50 border border-slate-300 focus:bg-white focus:border-[#A51438] focus:outline-none px-3 py-2 text-xs text-slate-900"
              />
            </div>

            <div className="sm:col-span-3 space-y-1">
              <label
                htmlFor="pt-points"
                className="block text-xs font-semibold text-slate-700"
              >
                ពិន្ទុដែលទទួលបាន *
              </label>
              <input
                id="pt-points"
                type="number"
                step="any"
                min="0.01"
                value={pointsInput}
                onChange={(e) => setPointsInput(e.target.value)}
                placeholder="5 / 10 / 15 / 20"
                required
                className="w-full min-h-[42px] rounded-xl bg-slate-50 border border-slate-300 focus:bg-white focus:border-[#A51438] focus:outline-none px-3 py-2 text-xs font-mono tabular-nums text-slate-900"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-semibold text-slate-500">
                ជ្រើសរហ័ស៖
              </span>
              {HP_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setHpLabelInput(preset)}
                  className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold transition-colors ${
                    hpLabelInput.trim().toUpperCase() === preset
                      ? 'bg-[#FDF2F4] border-[#A51438] text-[#A51438]'
                      : 'bg-slate-50 border-zinc-200 text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  {preset}
                </button>
              ))}

              <label className="ml-2 inline-flex items-center gap-2 cursor-pointer text-xs font-semibold text-slate-700">
                <input
                  type="checkbox"
                  checked={isActiveInput}
                  onChange={(e) => setIsActiveInput(e.target.checked)}
                  className="rounded border-slate-300 text-[#A51438] focus:ring-[#A51438]"
                />
                <span>បង្ហាញក្នុងតារាងពិន្ទុ (Active)</span>
              </label>
            </div>

            <button
              type="submit"
              disabled={isSaving}
              className="touch-manipulation min-h-[42px] px-4 py-2 rounded-xl bg-[#A51438] hover:bg-[#8A0F2E] text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-xs transition-colors disabled:opacity-60"
            >
              {isSaving ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : editingId ? (
                <Save className="w-4 h-4" />
              ) : (
                <Plus className="w-4 h-4" />
              )}
              <span>
                {editingId
                  ? 'រក្សាទុកការកែប្រែ (Update Model)'
                  : 'បន្ថែមម៉ូដែល (Add Model)'}
              </span>
            </button>
          </div>
        </form>
      </section>

      {/* Table List Card */}
      <section className="rounded-2xl bg-white border border-zinc-200 shadow-sm p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5 p-1 rounded-xl bg-[#f5f5f7] border border-zinc-200">
            {(
              [
                { id: 'all', label: 'ទាំងអស់', count: counts.all },
                { id: 'active', label: 'កំពុងបង្ហាញ', count: counts.active },
                { id: 'hidden', label: 'បានលាក់', count: counts.hidden },
              ] as const
            ).map((tab) => {
              const active = statusFilter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setStatusFilter(tab.id)}
                  className={`min-h-[34px] px-3 py-1 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 transition-colors ${
                    active
                      ? 'bg-[#A51438] text-white shadow-xs'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-white'
                  }`}
                >
                  <span>{tab.label}</span>
                  <span className="font-mono tabular-nums opacity-85">
                    ({tab.count})
                  </span>
                </button>
              );
            })}
          </div>

          <div className="relative w-full sm:w-64">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="ស្វែងរកម៉ូដែល ឬ HP..."
              className="w-full min-h-[38px] rounded-xl bg-slate-50 border border-slate-300 focus:bg-white focus:border-[#A51438] focus:outline-none pl-8 pr-3 py-1.5 text-xs text-slate-900"
            />
          </div>
        </div>

        {isLoading && rows.length === 0 ? (
          <div className="py-12 flex flex-col items-center justify-center gap-2 text-slate-500">
            <Loader2 className="w-6 h-6 animate-spin text-[#A51438]" />
            <p className="text-xs font-medium">កំពុងទាញទិន្នន័យតារាងពិន្ទុ...</p>
          </div>
        ) : filteredRows.length === 0 ? (
          <div className="rounded-xl bg-[#f5f5f7] border border-zinc-200 py-10 px-4 text-center space-y-1.5">
            <ListOrdered className="w-7 h-7 text-slate-400 mx-auto" />
            <p className="text-xs font-bold text-slate-700">
              មិនមានម៉ូដែលក្នុងតារាងពិន្ទុនេះទេ
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-zinc-200">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="bg-[#FDF2F4] border-b border-[#F3C6D0] text-[#4A0B1B] font-bold">
                  <th className="py-3 px-3 whitespace-nowrap">លេខរៀង</th>
                  <th className="py-3 px-3 whitespace-nowrap">ម៉ូដែល</th>
                  <th className="py-3 px-3 whitespace-nowrap">ចំនួនសេស</th>
                  <th className="py-3 px-3 whitespace-nowrap">
                    ពិន្ទុដែលទទួលបាន
                  </th>
                  <th className="py-3 px-3 whitespace-nowrap">ស្ថានភាព</th>
                  <th className="py-3 px-3 text-right whitespace-nowrap">
                    សកម្មភាព
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-200 bg-white">
                {filteredRows.map((row) => {
                  const fullIndex = rows.findIndex((r) => r.id === row.id);
                  const isBusy = busyRowId === row.id;
                  const promoBonus =
                    typeof row.bonusPoints === 'number' && row.bonusPoints > 0
                      ? row.bonusPoints
                      : 0;

                  return (
                    <tr
                      key={row.id}
                      className={`transition-colors ${
                        editingId === row.id
                          ? 'bg-[#FDF2F4]/60'
                          : 'hover:bg-slate-50/70'
                      }`}
                    >
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <span className="font-mono font-bold text-slate-900 tabular-nums w-6">
                            {row.sortOrder}
                          </span>
                          {!isFiltered && (
                            <div className="inline-flex items-center gap-0.5">
                              <button
                                type="button"
                                disabled={isBusy || fullIndex <= 0}
                                onClick={() => void handleMoveRow(fullIndex, 'up')}
                                title="Move Up"
                                aria-label={`Move ${row.modelCode} up`}
                                className="p-1 rounded border border-zinc-200 hover:bg-[#FDF2F4] text-slate-600 hover:text-[#A51438] disabled:opacity-30"
                              >
                                <ArrowUp className="w-3 h-3" />
                              </button>
                              <button
                                type="button"
                                disabled={
                                  isBusy ||
                                  fullIndex === -1 ||
                                  fullIndex >= rows.length - 1
                                }
                                onClick={() =>
                                  void handleMoveRow(fullIndex, 'down')
                                }
                                title="Move Down"
                                aria-label={`Move ${row.modelCode} down`}
                                className="p-1 rounded border border-zinc-200 hover:bg-[#FDF2F4] text-slate-600 hover:text-[#A51438] disabled:opacity-30"
                              >
                                <ArrowDown className="w-3 h-3" />
                              </button>
                            </div>
                          )}
                        </div>
                      </td>

                      <td className="py-2.5 px-3 font-mono font-bold text-slate-950 whitespace-nowrap">
                        {row.modelCode}
                      </td>

                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <span className="px-2 py-0.5 rounded-md bg-slate-100 border border-slate-200 font-semibold text-slate-800">
                          {row.hpLabel}
                        </span>
                      </td>

                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <span className="font-mono font-bold text-slate-900 tabular-nums">
                            {formatPointsValue(row.points)} Points
                          </span>
                          {promoBonus > 0 && (
                            <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-[#FDF2F4] border border-[#F3C6D0] text-[10px] font-bold text-[#A51438] font-mono tabular-nums">
                              <Sparkles className="w-2.5 h-2.5" />+
                              {formatPointsValue(promoBonus)} Promo
                            </span>
                          )}
                        </div>
                      </td>

                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleToggleVisibility(row)}
                          className={`min-h-[30px] px-2.5 py-1 rounded-full text-[11px] font-bold inline-flex items-center gap-1 border transition-colors disabled:opacity-50 ${
                            row.isActive
                              ? 'bg-emerald-50 border-emerald-200 text-emerald-700 hover:bg-emerald-100'
                              : 'bg-zinc-100 border-zinc-300 text-zinc-600 hover:bg-zinc-200'
                          }`}
                        >
                          {row.isActive ? (
                            <>
                              <Eye className="w-3 h-3" />
                              <span>Active</span>
                            </>
                          ) : (
                            <>
                              <EyeOff className="w-3 h-3" />
                              <span>Hidden</span>
                            </>
                          )}
                        </button>
                      </td>

                      <td className="py-2.5 px-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleStartEdit(row)}
                            title="Edit model"
                            aria-label={`Edit ${row.modelCode}`}
                            className="min-h-[34px] px-2.5 py-1 rounded-lg border border-zinc-200 hover:bg-[#FDF2F4] text-[#A51438] font-semibold inline-flex items-center gap-1 transition-colors"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                            <span>កែប្រែ</span>
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => setDeleteTarget(row)}
                            title="Delete model"
                            aria-label={`Delete ${row.modelCode}`}
                            className="min-h-[34px] px-2.5 py-1 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 font-semibold inline-flex items-center gap-1 transition-colors disabled:opacity-50"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>លុប</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Delete Confirmation Modal */}
      {deleteTarget && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => !isDeleting && setDeleteTarget(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-2xl bg-white border border-zinc-200 shadow-2xl p-5 space-y-4"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  បញ្ជាក់ការលុបម៉ូដែល (Delete Model)
                </h3>
                <p className="text-xs font-mono font-bold text-[#A51438] mt-0.5">
                  {deleteTarget.modelCode} · {deleteTarget.hpLabel} ·{' '}
                  {formatPointsValue(deleteTarget.points)} Points
                </p>
              </div>
              <button
                type="button"
                disabled={isDeleting}
                onClick={() => setDeleteTarget(null)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-slate-600 leading-relaxed">
              តើអ្នកពិតជាចង់លុបម៉ូដែលនេះចេញពីតារាងពិន្ទុមែនទេ? ការផ្លាស់ប្តូរនឹងធ្វើបច្ចុប្បន្នភាពភ្លាមៗនៅលើកម្មវិធី។
            </p>

            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                disabled={isDeleting}
                onClick={() => setDeleteTarget(null)}
                className="min-h-[40px] px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-bold text-slate-700"
              >
                បោះបង់
              </button>
              <button
                type="button"
                disabled={isDeleting}
                onClick={() => void handleConfirmDelete()}
                className="min-h-[40px] px-3 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 disabled:opacity-50"
              >
                {isDeleting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>បញ្ជាក់ការលុប</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
