'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Building2,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  KeyRound,
  Link2,
  Loader2,
  Mail,
  Phone,
  RefreshCw,
  Search,
  UserCheck,
  Users,
  X,
  XCircle,
} from 'lucide-react';
import { supabase } from '@/lib/supabaseClient';
import type { UserRegistrationRecord } from '@/types/club';

type ApprovalFilterTab = 'pending' | 'approved' | 'rejected' | 'all';

interface AdminUserApprovalsProps {
  authToken?: string | null;
  onRegistrationReviewed?: () => Promise<void> | void;
}

function formatTimestamp(iso?: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export default function AdminUserApprovals({
  authToken,
  onRegistrationReviewed,
}: AdminUserApprovalsProps) {
  const [registrations, setRegistrations] = useState<UserRegistrationRecord[]>(
    []
  );
  const [filterTab, setFilterTab] = useState<ApprovalFilterTab>('pending');
  const [searchQuery, setSearchQuery] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [processingId, setProcessingId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Store issued activation links for current Admin session
  const [activationLinks, setActivationLinks] = useState<
    Record<string, { url: string; token: string }>
  >({});
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Rejection modal state
  const [rejectTarget, setRejectTarget] =
    useState<UserRegistrationRecord | null>(null);
  const [rejectionReason, setRejectionReason] = useState('');

  const buildHeaders = useCallback((): Record<string, string> => {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      'X-Requested-With': 'LGMasterClub',
    };
    if (authToken) {
      headers.Authorization = `Bearer ${authToken}`;
    }
    return headers;
  }, [authToken]);

  const fetchRegistrations = useCallback(async () => {
    setIsLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/admin/user-approvals', {
        method: 'GET',
        credentials: 'same-origin',
        cache: 'no-store',
        headers: buildHeaders(),
      });
      const data = (await res.json()) as {
        success?: boolean;
        registrations?: UserRegistrationRecord[];
        error?: string;
      };
      if (!res.ok || !data.success) {
        setErrorMsg(
          data.error ?? 'មិនអាចទាញបញ្ជីការចុះឈ្មោះអ្នកប្រើប្រាស់បានទេ។'
        );
        return;
      }
      setRegistrations(data.registrations ?? []);
    } catch {
      setErrorMsg('មិនអាចភ្ជាប់ទៅម៉ាស៊ីនមេបានទេ (Network error).');
    } finally {
      setIsLoading(false);
    }
  }, [buildHeaders]);

  useEffect(() => {
    let active = true;
    void fetch('/api/admin/user-approvals', {
      method: 'GET',
      credentials: 'same-origin',
      cache: 'no-store',
      headers: buildHeaders(),
    })
      .then(async (res) => {
        const data = (await res.json()) as {
          success?: boolean;
          registrations?: UserRegistrationRecord[];
          error?: string;
        };
        if (!active) return;
        if (!res.ok || !data.success) {
          setErrorMsg(
            data.error ?? 'មិនអាចទាញបញ្ជីការចុះឈ្មោះអ្នកប្រើប្រាស់បានទេ។'
          );
          return;
        }
        setRegistrations(data.registrations ?? []);
      })
      .catch(() => {
        if (!active) return;
        setErrorMsg('មិនអាចភ្ជាប់ទៅម៉ាស៊ីនមេបានទេ (Network error).');
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });

    return () => {
      active = false;
    };
  }, [buildHeaders]);

  // Realtime sync on user_registrations & technicians
  useEffect(() => {
    if (!supabase) return;
    const channel = supabase
      .channel('admin-user-approvals-sync')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'user_registrations' },
        () => {
          void fetchRegistrations();
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'technicians' },
        () => {
          void fetchRegistrations();
        }
      )
      .subscribe();

    return () => {
      void supabase?.removeChannel(channel);
    };
  }, [fetchRegistrations]);

  const counts = useMemo(() => {
    let pending = 0;
    let approved = 0;
    let rejected = 0;
    for (const r of registrations) {
      if (r.status === 'pending') pending += 1;
      else if (r.status === 'approved' || r.status === 'active') approved += 1;
      else if (r.status === 'rejected') rejected += 1;
    }
    return {
      pending,
      approved,
      rejected,
      all: registrations.length,
    };
  }, [registrations]);

  const filteredRegistrations = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return registrations.filter((item) => {
      if (filterTab === 'pending' && item.status !== 'pending') return false;
      if (
        filterTab === 'approved' &&
        item.status !== 'approved' &&
        item.status !== 'active'
      ) {
        return false;
      }
      if (filterTab === 'rejected' && item.status !== 'rejected') return false;

      if (!q) return true;
      return (
        item.fullName.toLowerCase().includes(q) ||
        item.email.toLowerCase().includes(q) ||
        item.phone.toLowerCase().includes(q) ||
        (item.department?.toLowerCase().includes(q) ?? false)
      );
    });
  }, [registrations, filterTab, searchQuery]);

  const handleReview = async (
    target: UserRegistrationRecord,
    nextStatus: 'approved' | 'rejected',
    reason?: string
  ) => {
    setProcessingId(target.id);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/admin/user-approvals', {
        method: 'POST',
        credentials: 'same-origin',
        headers: buildHeaders(),
        body: JSON.stringify({
          registrationId: target.id,
          status: nextStatus,
          rejectionReason: reason?.trim() || undefined,
        }),
      });
      const data = (await res.json()) as {
        success?: boolean;
        record?: UserRegistrationRecord;
        activationToken?: string;
        error?: string;
      };

      if (!res.ok || !data.success || !data.record) {
        setErrorMsg(
          data.error ?? 'មិនអាចធ្វើបច្ចុប្បន្នភាពស្ថានភាពគណនីបានទេ។'
        );
        return;
      }

      if (nextStatus === 'approved' && data.activationToken) {
        const origin =
          typeof window !== 'undefined' ? window.location.origin : '';
        const url = `${origin}/?setup_token=${encodeURIComponent(
          data.activationToken
        )}&email=${encodeURIComponent(data.record.email)}`;
        setActivationLinks((prev) => ({
          ...prev,
          [target.id]: { url, token: data.activationToken! },
        }));
      }

      await fetchRegistrations();
      if (onRegistrationReviewed) {
        await onRegistrationReviewed();
      }
      setRejectTarget(null);
      setRejectionReason('');
    } catch {
      setErrorMsg('មិនអាចភ្ជាប់ទៅម៉ាស៊ីនមេបានទេ (Network error).');
    } finally {
      setProcessingId(null);
    }
  };

  const handleCopyText = async (id: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedId(id);
      window.setTimeout(() => {
        setCopiedId((prev) => (prev === id ? null : prev));
      }, 2200);
    } catch {
      // Fallback ignored if clipboard blocked
    }
  };

  return (
    <section className="rounded-2xl bg-white border border-[#d5e0ec] shadow-sm p-5 sm:p-6 space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#e2e8f0] pb-4">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-[#e8eff5] border border-[#b8c7d9] flex items-center justify-center shrink-0">
            <UserCheck className="w-5 h-5 text-[#2b5278]" />
          </div>
          <div>
            <h2 className="text-base font-bold text-slate-900">
              អនុម័តការចុះឈ្មោះអ្នកប្រើថ្មី (User Registration Approvals)
            </h2>
            <p className="text-xs text-slate-500">
              ពិនិត្យ និងអនុម័តគណនីថ្មី មុនពេលអនុញ្ញាតឱ្យកំណត់ពាក្យសម្ងាត់
              និងចូលប្រើកម្មវិធី
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => void fetchRegistrations()}
          disabled={isLoading}
          className="min-h-[38px] px-3 py-1.5 rounded-xl bg-slate-50 hover:bg-[#e8eff5] border border-[#d5e0ec] text-xs font-semibold text-[#2b5278] inline-flex items-center gap-1.5"
        >
          <RefreshCw
            className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`}
          />
          <span>ធ្វើបច្ចុប្បន្នភាព</span>
        </button>
      </div>

      {errorMsg && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs text-rose-800"
        >
          <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Filter Tabs & Search */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          role="tablist"
          aria-label="Filter user registrations"
          className="inline-flex flex-wrap gap-1.5 p-1 rounded-xl bg-[#f4f7fa] border border-[#d5e0ec]"
        >
          {(
            [
              { id: 'pending', label: 'Pending', count: counts.pending },
              { id: 'approved', label: 'Approved', count: counts.approved },
              { id: 'rejected', label: 'Rejected', count: counts.rejected },
              { id: 'all', label: 'All', count: counts.all },
            ] as const
          ).map((tab) => {
            const active = filterTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setFilterTab(tab.id)}
                className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-[#2b5278] text-white shadow-xs'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-white'
                }`}
              >
                <span>{tab.label}</span>
                <span className="font-mono tabular-nums opacity-80">
                  ({tab.count})
                </span>
              </button>
            );
          })}
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="ស្វែងរកឈ្មោះ អ៊ីមែល ឬ ទូរស័ព្ទ..."
            className="w-full min-h-[38px] rounded-xl bg-slate-50 border border-slate-300 focus:bg-white focus:border-[#2b5278] focus:outline-none pl-8 pr-3 py-1.5 text-xs text-slate-900"
          />
        </div>
      </div>

      {/* Registrations List */}
      {isLoading && registrations.length === 0 ? (
        <div className="py-12 flex flex-col items-center justify-center gap-2 text-slate-500">
          <Loader2 className="w-6 h-6 animate-spin text-[#2b5278]" />
          <p className="text-xs font-medium">កំពុងទាញទិន្នន័យការចុះឈ្មោះ...</p>
        </div>
      ) : filteredRegistrations.length === 0 ? (
        <div className="rounded-xl bg-[#f4f7fa] border border-[#d5e0ec] py-10 px-4 text-center space-y-1.5">
          <Users className="w-7 h-7 text-slate-400 mx-auto" />
          <p className="text-xs font-bold text-slate-700">
            មិនមានគណនីក្នុងប្រភេទនេះទេ
          </p>
          <p className="text-[11px] text-slate-500">
            នៅពេលមានអ្នកប្រើប្រាស់ចុះឈ្មោះថ្មី សំណើនឹងបង្ហាញនៅទីនេះដោយស្វ័យប្រវត្តិ។
          </p>
        </div>
      ) : (
        <div className="divide-y divide-[#e2e8f0] border border-[#e2e8f0] rounded-xl overflow-hidden">
          {filteredRegistrations.map((reg) => {
            const issued = activationLinks[reg.id];
            const isBusy = processingId === reg.id;

            return (
              <div
                key={reg.id}
                className="p-4 bg-white hover:bg-slate-50/70 transition-colors space-y-3"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-sm font-bold text-slate-900 truncate">
                        {reg.fullName}
                      </p>

                      {reg.status === 'pending' && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-50 border border-amber-300 text-[11px] font-bold text-amber-800">
                          <Clock className="w-3 h-3" />
                          <span>Pending</span>
                        </span>
                      )}
                      {reg.status === 'approved' && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#e8eff5] border border-[#b8c7d9] text-[11px] font-bold text-[#2b5278]">
                          <KeyRound className="w-3 h-3" />
                          <span>Approved · Set Password Ready</span>
                        </span>
                      )}
                      {reg.status === 'active' && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 border border-emerald-200 text-[11px] font-bold text-emerald-700">
                          <CheckCircle2 className="w-3 h-3" />
                          <span>Active</span>
                        </span>
                      )}
                      {reg.status === 'rejected' && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-rose-50 border border-rose-200 text-[11px] font-bold text-rose-700">
                          <XCircle className="w-3 h-3" />
                          <span>Rejected</span>
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600">
                      <span className="inline-flex items-center gap-1 font-mono">
                        <Mail className="w-3.5 h-3.5 text-slate-400" />
                        {reg.email}
                      </span>
                      <span className="inline-flex items-center gap-1 font-mono">
                        <Phone className="w-3.5 h-3.5 text-slate-400" />
                        {reg.phone}
                      </span>
                      {reg.department && (
                        <span className="inline-flex items-center gap-1">
                          <Building2 className="w-3.5 h-3.5 text-slate-400" />
                          {reg.department}
                        </span>
                      )}
                    </div>

                    <p className="text-[11px] text-slate-500 tabular-nums">
                      ចុះឈ្មោះ៖ {formatTimestamp(reg.createdAt)}
                      {reg.approvedAt
                        ? ` · អនុម័ត៖ ${formatTimestamp(reg.approvedAt)}${
                            reg.approvedBy ? ` (${reg.approvedBy})` : ''
                          }`
                        : ''}
                      {reg.status === 'approved' && !reg.passwordSet
                        ? ' · រង់ចាំអ្នកប្រើកំណត់ពាក្យសម្ងាត់'
                        : ''}
                    </p>

                    {reg.status === 'rejected' && reg.rejectionReason && (
                      <p className="text-xs text-rose-700 font-medium pt-0.5">
                        មូលហេតុបដិសេធ៖ {reg.rejectionReason}
                      </p>
                    )}
                  </div>

                  {/* Action Buttons */}
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {reg.status === 'pending' && (
                      <>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleReview(reg, 'approved')}
                          className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-[#2b5278] hover:bg-[#1e3a5f] text-white text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-50"
                        >
                          {isBusy ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <UserCheck className="w-3.5 h-3.5" />
                          )}
                          <span>អនុម័ត (Approve)</span>
                        </button>

                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => {
                            setRejectTarget(reg);
                            setRejectionReason('');
                          }}
                          className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700 text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-50"
                        >
                          <XCircle className="w-3.5 h-3.5" />
                          <span>បដិសេធ (Reject)</span>
                        </button>
                      </>
                    )}

                    {reg.status === 'approved' && !reg.passwordSet && !issued && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleReview(reg, 'approved')}
                        className="min-h-[36px] px-3 py-1.5 rounded-xl bg-[#e8eff5] hover:bg-[#dce6f0] border border-[#b8c7d9] text-[#2b5278] text-xs font-bold inline-flex items-center gap-1.5"
                      >
                        <Link2 className="w-3.5 h-3.5" />
                        <span>បង្កើតតំណកំណត់ពាក្យសម្ងាត់</span>
                      </button>
                    )}
                  </div>
                </div>

                {/* Copyable Activation Link & Token after Approve */}
                {issued && reg.status === 'approved' && !reg.passwordSet && (
                  <div className="rounded-xl bg-[#e8eff5] border border-[#b8c7d9] p-3 flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <p className="text-[11px] font-bold text-[#1e293b]">
                        តំណភ្ជាប់កំណត់ពាក្យសម្ងាត់ (Set Password Activation Link):
                      </p>
                      <p className="text-[11px] font-mono text-[#2b5278] truncate">
                        {issued.url}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() =>
                          void handleCopyText(`url-${reg.id}`, issued.url)
                        }
                        className="px-2.5 py-1.5 rounded-lg bg-[#2b5278] hover:bg-[#1e3a5f] text-white text-[11px] font-bold inline-flex items-center gap-1"
                      >
                        {copiedId === `url-${reg.id}` ? (
                          <Check className="w-3 h-3" />
                        ) : (
                          <Copy className="w-3 h-3" />
                        )}
                        <span>
                          {copiedId === `url-${reg.id}`
                            ? 'Copied Link'
                            : 'Copy Link'}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          void handleCopyText(`tok-${reg.id}`, issued.token)
                        }
                        className="px-2.5 py-1.5 rounded-lg bg-white border border-[#b8c7d9] hover:bg-slate-50 text-[#2b5278] text-[11px] font-bold inline-flex items-center gap-1"
                      >
                        {copiedId === `tok-${reg.id}` ? (
                          <Check className="w-3 h-3" />
                        ) : (
                          <Copy className="w-3 h-3" />
                        )}
                        <span>
                          {copiedId === `tok-${reg.id}`
                            ? 'Copied Token'
                            : 'Copy Token'}
                        </span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Reject Reason Modal */}
      {rejectTarget && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
        >
          <div className="w-full max-w-md rounded-2xl bg-white border border-[#d5e0ec] shadow-xl p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-slate-900">
                បដិសេធការចុះឈ្មោះ (Reject User)
              </h3>
              <button
                type="button"
                onClick={() => setRejectTarget(null)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-slate-600">
              អ្នកកំពុងបដិសេធគណនីរបស់{' '}
              <span className="font-bold text-slate-900">
                {rejectTarget.fullName}
              </span>{' '}
              ({rejectTarget.email})។
            </p>

            <div className="space-y-1.5">
              <label
                htmlFor="reject-reason-input"
                className="block text-xs font-semibold text-slate-700"
              >
                មូលហេតុបដិសេធ (Optional Rejection Reason)
              </label>
              <textarea
                id="reject-reason-input"
                rows={3}
                value={rejectionReason}
                onChange={(e) => setRejectionReason(e.target.value)}
                placeholder="ឧ. ព័ត៌មានមិនគ្រប់គ្រាន់ ឬ មិនមែនជាជាងដៃគូផ្លូវការ..."
                className="w-full rounded-xl bg-slate-50 border border-slate-300 text-xs text-slate-900 p-3 focus:bg-white focus:border-[#2b5278] focus:outline-none"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setRejectTarget(null)}
                className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-slate-700"
              >
                បោះបង់
              </button>
              <button
                type="button"
                disabled={processingId === rejectTarget.id}
                onClick={() =>
                  void handleReview(rejectTarget, 'rejected', rejectionReason)
                }
                className="min-h-[38px] px-4 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-50"
              >
                {processingId === rejectTarget.id && (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                )}
                <span>បញ្ជាក់ការបដិសេធ</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
