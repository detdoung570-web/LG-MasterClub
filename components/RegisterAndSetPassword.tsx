'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  AtSign,
  Building2,
  CheckCircle2,
  ChevronDown,
  Clock,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Lock,
  Mail,
  Phone,
  RefreshCw,
  Search,
  ShieldCheck,
  User,
  UserPlus,
  XCircle,
} from 'lucide-react';
import { getTelegramUserId } from '@/hooks/useTelegram';
import { supabase } from '@/lib/supabaseClient';
import { scrollMainViewToTop } from '@/lib/scrollUtils';
import type { AuthSession, UserRegistrationRecord } from '@/types/club';

export const PENDING_REG_IDENTIFIER_KEY = 'lg_pending_reg_identifier';

export function writePendingRegIdentifier(identifier: string | null): void {
  if (typeof window === 'undefined') return;
  try {
    if (identifier && identifier.trim()) {
      window.sessionStorage.setItem(
        PENDING_REG_IDENTIFIER_KEY,
        identifier.trim()
      );
    } else {
      window.sessionStorage.removeItem(PENDING_REG_IDENTIFIER_KEY);
    }
  } catch {
    // Ignore storage restriction
  }
}

export function readPendingRegIdentifier(): string {
  if (typeof window === 'undefined') return '';
  try {
    return window.sessionStorage.getItem(PENDING_REG_IDENTIFIER_KEY) ?? '';
  } catch {
    return '';
  }
}

interface RegisterAndSetPasswordProps {
  initialIdentifier?: string;
  initialRecord?: UserRegistrationRecord | null;
  initialMode?: 'signup' | 'status';
  controlledMode?: 'signup' | 'status';
  onModeChange?: (mode: 'signup' | 'status') => void;
  hideModeSwitcher?: boolean;
  onAuthSuccess: (session: AuthSession, token?: string) => void;
  onBackToLogin?: (prefillIdentifier?: string) => void;
}

function evaluatePasswordStrength(password: string): {
  score: number;
  labelKm: string;
  barClass: string;
} {
  const hasMinLength = password.length >= 8;
  const hasLetter = /[a-zA-Z]/.test(password);
  const hasNumberOrSymbol = /[0-9!@#$%^&*()_+\-=[\]{};':"\\|,.<>/?]/.test(
    password
  );
  const hasUpperAndLower = /[a-z]/.test(password) && /[A-Z]/.test(password);

  let score = 0;
  if (hasMinLength) score += 1;
  if (hasLetter && hasNumberOrSymbol) score += 1;
  if (password.length >= 10 && hasUpperAndLower) score += 1;

  if (!password) {
    return {
      score: 0,
      labelKm: 'សូមបញ្ចូលយ៉ាងតិច ៨ តួអក្សរ',
      barClass: 'bg-slate-200',
    };
  }
  if (!hasMinLength || score <= 1) {
    return {
      score: 1,
      labelKm: 'ខ្សោយ (Weak) — ត្រូវការយ៉ាងតិច ៨ តួអក្សរ',
      barClass: 'bg-rose-500',
    };
  }
  if (score === 2) {
    return {
      score: 2,
      labelKm: 'មធ្យម (Medium)',
      barClass: 'bg-amber-500',
    };
  }
  return {
    score: 3,
    labelKm: 'រឹងមាំល្អ (Strong)',
    barClass: 'bg-emerald-600',
  };
}

function formatReadableDate(iso?: string): string {
  if (!iso) return '';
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

const inputBaseClass =
  'w-full min-h-[46px] rounded-xl bg-slate-50 border border-slate-200 text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-[#2b5278] focus:outline-none focus:ring-2 focus:ring-[#2b5278]/15 text-sm transition-colors';

export default function RegisterAndSetPassword({
  initialIdentifier = '',
  initialRecord = null,
  initialMode = 'signup',
  controlledMode,
  onModeChange,
  hideModeSwitcher = false,
  onAuthSuccess,
  onBackToLogin,
}: RegisterAndSetPasswordProps) {
  const [internalViewMode, setInternalViewMode] = useState<'signup' | 'status'>(
    initialRecord || initialIdentifier ? 'status' : initialMode
  );

  const viewMode = controlledMode ?? internalViewMode;
  const setViewMode = useCallback(
    (nextMode: 'signup' | 'status') => {
      if (controlledMode === undefined) {
        setInternalViewMode(nextMode);
      }
      onModeChange?.(nextMode);
    },
    [controlledMode, onModeChange]
  );

  // Registration Form State
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [shopLocation, setShopLocation] = useState('');
  const [telegramUsername, setTelegramUsername] = useState('');
  const [email, setEmail] = useState('');
  const [showOptionalFields, setShowOptionalFields] = useState(false);
  const [isRegistering, setIsRegistering] = useState(false);

  // Status Lookup State
  const [lookupIdentifier, setLookupIdentifier] = useState(
    initialRecord?.phone ||
      initialRecord?.telegramUsername ||
      initialIdentifier
  );
  const [isCheckingStatus, setIsCheckingStatus] = useState(false);
  const [hasSearchedNotFound, setHasSearchedNotFound] = useState(false);
  const [record, setRecord] = useState<UserRegistrationRecord | null>(
    initialRecord
  );

  // Create Password Form State
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [isSettingPassword, setIsSettingPassword] = useState(false);

  // Active Redirect Session State
  const [activatedSession, setActivatedSession] = useState<{
    session: AuthSession;
    token?: string;
  } | null>(null);

  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);

  const strength = useMemo(
    () => evaluatePasswordStrength(newPassword),
    [newPassword]
  );

  const handleCheckStatus = useCallback(
    async (identifierOverride?: string) => {
      const target = (identifierOverride ?? lookupIdentifier).trim();
      if (!target) {
        setErrorMessage(
          'សូមបញ្ចូលលេខទូរស័ព្ទ ឈ្មោះគណនី ឬ អ៊ីមែល ដើម្បីពិនិត្យស្ថានភាព។'
        );
        return;
      }

      setErrorMessage(null);
      setInfoMessage(null);
      setHasSearchedNotFound(false);
      setIsCheckingStatus(true);

      try {
        let res: Response;
        try {
          res = await fetch('/api/auth/registration-status', {
            method: 'POST',
            credentials: 'same-origin',
            headers: {
              'Content-Type': 'application/json',
              'X-Requested-With': 'LGMasterClub',
            },
            body: JSON.stringify({ identifier: target }),
          });
        } catch (networkErr) {
          console.error('[CheckStatus] Network request failed:', networkErr);
          setErrorMessage(
            `មិនអាចភ្ជាប់ទៅម៉ាស៊ីនមេបានទេ (${
              networkErr instanceof Error ? networkErr.message : 'Network error'
            }).`
          );
          return;
        }

        const rawText = await res.text();
        let data: {
          success?: boolean;
          found?: boolean;
          record?: UserRegistrationRecord;
          error?: string;
        } = {};
        try {
          data = rawText ? (JSON.parse(rawText) as typeof data) : {};
        } catch {
          setErrorMessage(
            `ម៉ាស៊ីនមេបានត្រឡប់ទិន្នន័យមិនត្រឹមត្រូវ (HTTP ${res.status}).`
          );
          return;
        }

        if (!res.ok) {
          setRecord(null);
          setErrorMessage(
            data.error ??
              `រកមិនឃើញព័ត៌មានចុះឈ្មោះសម្រាប់គណនីនេះទេ (HTTP ${res.status}).`
          );
          return;
        }

        if (!data.found || !data.record) {
          setRecord(null);
          setHasSearchedNotFound(true);
          setErrorMessage(
            data.error ??
              'រកមិនឃើញព័ត៌មានចុះឈ្មោះសម្រាប់លេខទូរស័ព្ទ ឬ ឈ្មោះគណនីនេះទេ (Registration record not found).'
          );
          return;
        }

        setRecord(data.record);
        setHasSearchedNotFound(false);
        const preferredId =
          data.record.phone ||
          data.record.telegramUsername ||
          data.record.email;
        setLookupIdentifier(preferredId);
        if (
          data.record.status === 'pending' ||
          (data.record.status === 'approved' && !data.record.passwordSet)
        ) {
          writePendingRegIdentifier(preferredId);
        } else {
          writePendingRegIdentifier(null);
        }
      } finally {
        setIsCheckingStatus(false);
      }
    },
    [lookupIdentifier]
  );

  // Auto-lookup initialIdentifier on mount when no initialRecord was passed
  useEffect(() => {
    let mounted = true;
    const target = initialIdentifier.trim();
    if (!target || initialRecord) return;

    void fetch('/api/auth/registration-status', {
      method: 'POST',
      credentials: 'same-origin',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'LGMasterClub',
      },
      body: JSON.stringify({ identifier: target }),
    })
      .then(async (res) => {
        const rawText = await res.text();
        let data: {
          success?: boolean;
          found?: boolean;
          record?: UserRegistrationRecord;
          error?: string;
        } = {};
        try {
          data = rawText ? (JSON.parse(rawText) as typeof data) : {};
        } catch {
          return;
        }
        if (!mounted) return;
        if (res.ok && data.found && data.record) {
          setRecord(data.record);
          setHasSearchedNotFound(false);
          const preferredId =
            data.record.phone ||
            data.record.telegramUsername ||
            data.record.email;
          setLookupIdentifier(preferredId);
        } else if (data.found === false) {
          setRecord(null);
          setHasSearchedNotFound(true);
          if (data.error) {
            setErrorMessage(data.error);
          }
        }
      })
      .catch((err) => {
        console.error('[CheckStatus:init] Request failed:', err);
      });

    return () => {
      mounted = false;
    };
  }, [initialIdentifier, initialRecord]);

  // Realtime auto-refresh while waiting for Admin approval
  const pendingRecordId = record?.status === 'pending' ? record.id : null;
  const pendingRefreshTarget =
    record?.status === 'pending'
      ? record.phone || record.email || record.id
      : '';

  useEffect(() => {
    if (!supabase || !pendingRecordId || !pendingRefreshTarget) return;

    const channel = supabase
      .channel(`pending-approval-${pendingRecordId}`)
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'user_registrations' },
        () => {
          void handleCheckStatus(pendingRefreshTarget);
        }
      )
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'technicians' },
        () => {
          void handleCheckStatus(pendingRefreshTarget);
        }
      )
      .subscribe();

    return () => {
      void supabase?.removeChannel(channel);
    };
  }, [pendingRecordId, pendingRefreshTarget, handleCheckStatus]);

  // Auto-redirect once user completes password creation
  useEffect(() => {
    if (!activatedSession) return;
    const timer = window.setTimeout(() => {
      onAuthSuccess(activatedSession.session, activatedSession.token);
    }, 900);
    return () => window.clearTimeout(timer);
  }, [activatedSession, onAuthSuccess]);

  const handleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setInfoMessage(null);

    const cleanName = fullName.trim();
    const cleanPhone = phone.trim();
    const cleanLocation = shopLocation.trim();
    const cleanEmail = email.trim().toLowerCase();
    const cleanUsername = telegramUsername.trim().replace(/^@/, '');

    if (cleanName.length < 2) {
      setErrorMessage('សូមបញ្ចូលឈ្មោះពេញរបស់អ្នក (Full name is required).');
      return;
    }
    if (cleanPhone.replace(/\D/g, '').length < 8) {
      setErrorMessage(
        'សូមបញ្ចូលលេខទូរស័ព្ទយ៉ាងតិច ៨ ខ្ទង់ (Valid phone number is required).'
      );
      return;
    }
    if (cleanLocation.length < 2) {
      setErrorMessage(
        'សូមបញ្ចូលឈ្មោះហាង ឬ ទីតាំងរបស់អ្នក (Shop / Location is required).'
      );
      return;
    }
    if (cleanEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setShowOptionalFields(true);
      setErrorMessage('សូមបញ្ចូលអ៊ីមែលឱ្យបានត្រឹមត្រូវ (Invalid email format).');
      return;
    }

    setIsRegistering(true);
    try {
      const res = await fetch('/api/auth/register', {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'LGMasterClub',
        },
        body: JSON.stringify({
          fullName: cleanName,
          phone: cleanPhone,
          department: cleanLocation,
          email: cleanEmail || undefined,
          telegramUsername: cleanUsername || undefined,
        }),
      });

      const rawText = await res.text();
      let data: {
        success?: boolean;
        record?: UserRegistrationRecord;
        error?: string;
      } = {};
      try {
        data = rawText ? (JSON.parse(rawText) as typeof data) : {};
      } catch {
        setErrorMessage(
          `ម៉ាស៊ីនមេបានត្រឡប់ទិន្នន័យមិនត្រឹមត្រូវ (HTTP ${res.status}).`
        );
        return;
      }

      if (!res.ok || !data.success || !data.record) {
        setErrorMessage(
          data.error ?? `មិនអាចដាក់ស្នើចុះឈ្មោះបានទេ (HTTP ${res.status}).`
        );
        return;
      }

      const preferredId =
        data.record.phone || data.record.telegramUsername || data.record.email;
      writePendingRegIdentifier(preferredId);

      setRecord(data.record);
      setHasSearchedNotFound(false);
      setLookupIdentifier(preferredId);
      setViewMode('status');
      setInfoMessage(
        'ការចុះឈ្មោះបានជោគជ័យ! សូមរង់ចាំ Admin អនុម័តគណនីរបស់អ្នក។'
      );
      setFullName('');
      setPhone('');
      setShopLocation('');
      setEmail('');
      setTelegramUsername('');
      setShowOptionalFields(false);
    } catch (err) {
      console.error('[Register] Network request failed:', err);
      setErrorMessage(
        `មិនអាចភ្ជាប់ទៅម៉ាស៊ីនមេបានទេ (${
          err instanceof Error ? err.message : 'Network error'
        }).`
      );
    } finally {
      setIsRegistering(false);
    }
  };

  const handleSetPasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setInfoMessage(null);

    if (!record || record.status !== 'approved' || record.passwordSet) {
      setErrorMessage(
        'គណនីរបស់អ្នកមិនទាន់ត្រូវបានអនុម័តដោយ Admin ទេ មិនអាចកំណត់ពាក្យសម្ងាត់បានឡើយ។'
      );
      return;
    }

    if (newPassword.length < 8) {
      setErrorMessage(
        'ពាក្យសម្ងាត់ត្រូវមានយ៉ាងតិច ៨ តួអក្សរ (Password must be at least 8 characters).'
      );
      return;
    }

    if (newPassword !== confirmPassword) {
      setErrorMessage(
        'ពាក្យសម្ងាត់បញ្ជាក់មិនត្រូវគ្នាទេ (Passwords do not match).'
      );
      return;
    }

    const setupIdentifier =
      record.phone || record.email || record.telegramUsername || lookupIdentifier;

    setIsSettingPassword(true);
    try {
      let res: Response;
      try {
        res = await fetch('/api/auth/set-password', {
          method: 'POST',
          credentials: 'same-origin',
          headers: {
            'Content-Type': 'application/json',
            'X-Requested-With': 'LGMasterClub',
          },
          body: JSON.stringify({
            identifier: setupIdentifier,
            email: record.email,
            password: newPassword,
            telegramId: getTelegramUserId() ?? undefined,
          }),
        });
      } catch (networkErr) {
        console.error(
          '[SetPassword] Network request to /api/auth/set-password failed:',
          networkErr
        );
        setErrorMessage(
          `មិនអាចភ្ជាប់ទៅម៉ាស៊ីនមេបានទេ (${
            networkErr instanceof Error ? networkErr.message : 'Network failure'
          }).`
        );
        return;
      }

      const rawText = await res.text();
      let data: {
        success?: boolean;
        session?: AuthSession;
        record?: UserRegistrationRecord;
        token?: string;
        error?: string;
      } = {};
      try {
        data = rawText ? (JSON.parse(rawText) as typeof data) : {};
      } catch {
        setErrorMessage(
          `ម៉ាស៊ីនមេបានត្រឡប់ទិន្នន័យមិនត្រឹមត្រូវ (HTTP ${res.status}).`
        );
        return;
      }

      if (!res.ok || !data.success || !data.session) {
        setErrorMessage(
          data.error ?? `មិនអាចកំណត់ពាក្យសម្ងាត់បានទេ (HTTP ${res.status}).`
        );
        return;
      }

      writePendingRegIdentifier(null);
      if (data.record) {
        setRecord(data.record);
      } else {
        setRecord({ ...record, status: 'active', passwordSet: true });
      }
      setNewPassword('');
      setConfirmPassword('');
      setActivatedSession({ session: data.session, token: data.token });
    } finally {
      setIsSettingPassword(false);
    }
  };

  const canCreatePassword =
    record?.status === 'approved' && !record.passwordSet && !activatedSession;

  const isPasswordAlreadySet =
    Boolean(record) &&
    (record?.status === 'active' ||
      (record?.status === 'approved' && record?.passwordSet));

  return (
    <div className="space-y-4">
      {/* Optional standalone mode switcher (hidden when embedded in unified LoginForm card) */}
      {!hideModeSwitcher && (
        <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-slate-100 border border-slate-200">
          <button
            type="button"
            onClick={() => {
              setViewMode('signup');
              setErrorMessage(null);
              setInfoMessage(null);
            }}
            onDoubleClick={() => scrollMainViewToTop()}
            className={`touch-manipulation min-h-[44px] px-3 py-2 rounded-lg text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
              viewMode === 'signup'
                ? 'bg-white text-[#2b5278] shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <UserPlus className="w-3.5 h-3.5 shrink-0" />
            <span>ចុះឈ្មោះថ្មី</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setViewMode('status');
              setErrorMessage(null);
              setInfoMessage(null);
            }}
            onDoubleClick={() => scrollMainViewToTop()}
            className={`touch-manipulation min-h-[44px] px-3 py-2 rounded-lg text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
              viewMode === 'status'
                ? 'bg-white text-[#2b5278] shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <KeyRound className="w-3.5 h-3.5 shrink-0" />
            <span>ស្ថានភាព &amp; ពាក្យសម្ងាត់</span>
          </button>
        </div>
      )}

      {errorMessage && (
        <div
          role="alert"
          className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-3 text-xs text-rose-800 space-y-2"
        >
          <div className="flex items-start gap-2">
            <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
            <span className="leading-relaxed">{errorMessage}</span>
          </div>
          {viewMode === 'status' && hasSearchedNotFound && (
            <button
              type="button"
              onClick={() => {
                setErrorMessage(null);
                setHasSearchedNotFound(false);
                setViewMode('signup');
              }}
              onDoubleClick={() => scrollMainViewToTop()}
              className="touch-manipulation min-h-[40px] px-3 py-1.5 rounded-lg bg-white border border-rose-200 hover:bg-rose-100/60 text-rose-900 text-xs font-bold inline-flex items-center gap-1.5 transition-colors"
            >
              <UserPlus className="w-3.5 h-3.5 shrink-0" />
              <span>ចុះឈ្មោះគណនីជាងថ្មី (Register Now)</span>
            </button>
          )}
        </div>
      )}

      {infoMessage && (
        <div
          role="status"
          className="flex items-start gap-2 rounded-xl bg-emerald-50 border border-emerald-200 px-3.5 py-3 text-xs text-emerald-900 font-medium"
        >
          <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
          <span className="leading-relaxed">{infoMessage}</span>
        </div>
      )}

      {/* VIEW 1: REGISTRATION (SIGN UP) */}
      {viewMode === 'signup' && (
        <form onSubmit={handleRegisterSubmit} className="space-y-3.5" noValidate>
          <div className="space-y-1.5">
            <label
              htmlFor="reg-fullname"
              className="block text-xs font-semibold text-slate-700"
            >
              ឈ្មោះពេញ (Full Name) *
            </label>
            <div className="relative">
              <User className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[#2b5278]/60" />
              <input
                id="reg-fullname"
                type="text"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="ឧ. សុខា ម៉ាស៊ីនត្រជាក់ (Sokha Aircon)"
                required
                className={`${inputBaseClass} pl-10 pr-3.5`}
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="reg-phone"
              className="block text-xs font-semibold text-slate-700"
            >
              លេខទូរស័ព្ទ (Phone Number) *
            </label>
            <div className="relative">
              <Phone className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[#2b5278]/60" />
              <input
                id="reg-phone"
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="012 345 678"
                required
                className={`${inputBaseClass} pl-10 pr-3.5 font-mono tabular-nums`}
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="reg-location"
              className="block text-xs font-semibold text-slate-700"
            >
              ហាង / ទីតាំង (Shop / Location) *
            </label>
            <div className="relative">
              <Building2 className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[#2b5278]/60" />
              <input
                id="reg-location"
                type="text"
                value={shopLocation}
                onChange={(e) => setShopLocation(e.target.value)}
                placeholder="ឧ. ហាង សុខា ម៉ាស៊ីនត្រជាក់ · ភ្នំពេញ"
                required
                className={`${inputBaseClass} pl-10 pr-3.5`}
              />
            </div>
          </div>

          {/* Collapsible Optional Fields */}
          <div className="border-t border-slate-100 pt-2">
            <button
              type="button"
              aria-expanded={showOptionalFields}
              onClick={() => setShowOptionalFields((prev) => !prev)}
              onDoubleClick={() => scrollMainViewToTop()}
              className="touch-manipulation w-full min-h-[44px] px-2 py-2 rounded-xl flex items-center justify-between text-left text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors"
            >
              <span>
                ព័ត៌មានបន្ថែម (Optional){' '}
                <span className="font-normal text-slate-400">
                  · Username / Email
                </span>
              </span>
              <ChevronDown
                className={`w-4 h-4 text-slate-500 shrink-0 transition-transform duration-200 ${
                  showOptionalFields ? 'rotate-180' : ''
                }`}
              />
            </button>

            {showOptionalFields && (
              <div className="pt-2.5 space-y-3">
                <div className="space-y-1.5">
                  <label
                    htmlFor="reg-telegram"
                    className="block text-xs font-semibold text-slate-700"
                  >
                    ឈ្មោះគណនី / Username (Optional)
                  </label>
                  <div className="relative">
                    <AtSign className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[#2b5278]/60" />
                    <input
                      id="reg-telegram"
                      type="text"
                      value={telegramUsername}
                      onChange={(e) => setTelegramUsername(e.target.value)}
                      placeholder="sokha_aircon"
                      className={`${inputBaseClass} pl-10 pr-3.5 font-mono`}
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="reg-email"
                    className="block text-xs font-semibold text-slate-700"
                  >
                    អ៊ីមែល (Email — Optional)
                  </label>
                  <div className="relative">
                    <Mail className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[#2b5278]/60" />
                    <input
                      id="reg-email"
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="technician@example.com"
                      className={`${inputBaseClass} pl-10 pr-3.5`}
                    />
                  </div>
                </div>
              </div>
            )}
          </div>

          <p className="text-[11px] text-slate-500 leading-relaxed">
            ចំណាំ៖ បន្ទាប់ពីចុះឈ្មោះ អ្នកអាចបង្កើតពាក្យសម្ងាត់ផ្ទាល់ខ្លួនបានភ្លាមៗ
            បន្ទាប់ពី Admin អនុម័តគណនីរបស់អ្នក។
          </p>

          <button
            type="submit"
            disabled={isRegistering}
            onDoubleClick={() => scrollMainViewToTop()}
            className="touch-manipulation w-full min-h-[48px] px-4 py-3 rounded-xl bg-[#2b5278] hover:bg-[#224261] active:scale-[0.98] text-white text-sm font-bold shadow-md shadow-[#2b5278]/20 inline-flex items-center justify-center gap-2 transition-all disabled:opacity-60"
          >
            {isRegistering ? (
              <Loader2 className="w-4 h-4 animate-spin shrink-0" />
            ) : (
              <UserPlus className="w-4 h-4 shrink-0" />
            )}
            <span>
              {isRegistering
                ? 'កំពុងបញ្ជូនការចុះឈ្មោះ...'
                : 'ដាក់ស្នើចុះឈ្មោះ (Submit Registration)'}
            </span>
          </button>
        </form>
      )}

      {/* VIEW 2: APPROVAL STATUS & DIRECT CREATE PASSWORD */}
      {viewMode === 'status' && (
        <div className="space-y-4">
          {/* Status Lookup Search (inside unified card) */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleCheckStatus();
            }}
            className="space-y-2"
          >
            <label
              htmlFor="status-lookup-input"
              className="block text-xs font-semibold text-slate-700"
            >
              លេខទូរស័ព្ទ ឈ្មោះគណនី ឬ អ៊ីមែល (Phone / Username / Email)
            </label>
            <div className="flex items-stretch gap-2">
              <div className="relative flex-1 min-w-0">
                <Search className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[#2b5278]/60" />
                <input
                  id="status-lookup-input"
                  type="text"
                  value={lookupIdentifier}
                  onChange={(e) => {
                    setLookupIdentifier(e.target.value);
                    if (hasSearchedNotFound) {
                      setHasSearchedNotFound(false);
                    }
                  }}
                  placeholder="012 882 419 ឬ sokha_aircon"
                  className={`${inputBaseClass} min-h-[44px] pl-10 pr-3`}
                />
              </div>
              <button
                type="submit"
                disabled={isCheckingStatus}
                onDoubleClick={() => scrollMainViewToTop()}
                className="touch-manipulation min-h-[44px] px-4 py-2 rounded-xl bg-[#2b5278] hover:bg-[#224261] active:scale-[0.98] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 shrink-0 transition-all disabled:opacity-60 whitespace-nowrap"
              >
                {isCheckingStatus ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                ) : (
                  <RefreshCw className="w-3.5 h-3.5 shrink-0" />
                )}
                <span>ពិនិត្យ</span>
              </button>
            </div>
          </form>

          {/* Initial helpful prompt before any search */}
          {!record && !errorMessage && !isCheckingStatus && (
            <div className="border-t border-slate-100 pt-3 text-xs text-slate-500 leading-relaxed">
              បញ្ចូលលេខទូរស័ព្ទ ឈ្មោះគណនី ឬ អ៊ីមែល ដែលបានចុះឈ្មោះ ដើម្បីពិនិត្យការអនុម័ត
              និងកំណត់ពាក្យសម្ងាត់ថ្មី។
            </div>
          )}

          {/* STATE A: PENDING */}
          {record?.status === 'pending' && (
            <div className="rounded-xl bg-amber-50/90 border border-amber-200 p-4 space-y-3">
              <div className="flex items-start gap-2.5">
                <Clock className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <p className="text-xs font-bold text-amber-900">
                    ស្ថានភាព៖ កំពុងរង់ចាំ Admin អនុម័ត (Pending Admin Approval)
                  </p>
                  <p className="text-xs text-amber-800 leading-relaxed">
                    ការចុះឈ្មោះបានជោគជ័យ! សូមរង់ចាំ Admin អនុម័តគណនីរបស់អ្នក។
                    អ្នកនឹងអាចបង្កើតពាក្យសម្ងាត់បានភ្លាមៗ បន្ទាប់ពីត្រូវបានអនុម័ត។
                  </p>
                </div>
              </div>

              <div className="border-t border-amber-200/80 pt-2.5 text-[11px] text-amber-900 space-y-1">
                <p>
                  <span className="font-semibold">ឈ្មោះ៖</span>{' '}
                  {record.fullName}
                </p>
                <p className="font-mono tabular-nums">
                  <span className="font-sans font-semibold">លេខទូរស័ព្ទ៖</span>{' '}
                  {record.phone}
                  {record.telegramUsername
                    ? ` · @${record.telegramUsername}`
                    : ''}
                </p>
                {record.department && (
                  <p>
                    <span className="font-semibold">ហាង/ទីតាំង៖</span>{' '}
                    {record.department}
                  </p>
                )}
              </div>

              <button
                type="button"
                disabled={isCheckingStatus}
                onClick={() =>
                  void handleCheckStatus(record.phone || record.email)
                }
                onDoubleClick={() => scrollMainViewToTop()}
                className="touch-manipulation w-full min-h-[44px] px-3 py-2 rounded-xl bg-white border border-amber-200 hover:bg-amber-100/60 text-xs font-bold text-amber-900 inline-flex items-center justify-center gap-1.5 transition-colors"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 shrink-0 ${
                    isCheckingStatus ? 'animate-spin' : ''
                  }`}
                />
                <span>ពិនិត្យស្ថានភាពម្ដងទៀត (Check Approval Status)</span>
              </button>
            </div>
          )}

          {/* STATE B: REJECTED */}
          {record?.status === 'rejected' && (
            <div className="rounded-xl bg-rose-50/90 border border-rose-200 p-4 space-y-2.5">
              <div className="flex items-start gap-2.5">
                <XCircle className="w-5 h-5 text-rose-700 shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <p className="text-xs font-bold text-rose-900">
                    ស្ថានភាព៖ ត្រូវបានបដិសេធ (Registration Rejected)
                  </p>
                  <p className="text-xs text-rose-800 leading-relaxed">
                    សំណើចុះឈ្មោះសម្រាប់ {record.phone} ត្រូវបានបដិសេធដោយ Admin
                    ហើយមិនអាចកំណត់ពាក្យសម្ងាត់ ឬ ចូលប្រើកម្មវិធីបានទេ។
                  </p>
                  {record.rejectionReason && (
                    <p className="text-xs font-semibold text-rose-900 pt-1">
                      មូលហេតុ៖ {record.rejectionReason}
                    </p>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* STATE C: APPROVED -> INLINE CREATE YOUR PASSWORD FORM */}
          {canCreatePassword && (
            <div className="space-y-4">
              <div className="rounded-xl bg-emerald-50/90 border border-emerald-200 p-3.5 flex items-start gap-2.5">
                <CheckCircle2 className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" />
                <div className="space-y-0.5">
                  <p className="text-xs font-bold text-emerald-900">
                    គណនីត្រូវបានអនុម័តរួចរាល់! សូមបង្កើតពាក្យសម្ងាត់ថ្មី
                  </p>
                  <p className="text-[11px] text-emerald-800">
                    {record.fullName} ({record.phone})
                    {record.approvedAt
                      ? ` · Approved ${formatReadableDate(record.approvedAt)}`
                      : ''}
                  </p>
                </div>
              </div>

              <form
                onSubmit={handleSetPasswordSubmit}
                className="border-t border-slate-100 pt-4 space-y-3.5"
                noValidate
              >
                <div className="flex items-center gap-2 text-xs font-bold text-[#2b5278]">
                  <KeyRound className="w-4 h-4 shrink-0" />
                  <span>បង្កើតពាក្យសម្ងាត់ថ្មី (Create Your Password)</span>
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="setup-new-password"
                    className="block text-xs font-semibold text-slate-700"
                  >
                    ពាក្យសម្ងាត់ថ្មី (New Password) *
                  </label>
                  <div className="relative">
                    <Lock className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[#2b5278]/60" />
                    <input
                      id="setup-new-password"
                      type={showNewPassword ? 'text' : 'password'}
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="យ៉ាងតិច ៨ តួអក្សរ (Min 8 characters)"
                      autoComplete="new-password"
                      required
                      className={`${inputBaseClass} pl-10 pr-12`}
                    />
                    <button
                      type="button"
                      onClick={() => setShowNewPassword((prev) => !prev)}
                      onDoubleClick={() => scrollMainViewToTop()}
                      aria-label={
                        showNewPassword ? 'Hide password' : 'Show password'
                      }
                      className="touch-manipulation absolute right-1 top-1/2 -translate-y-1/2 min-h-[44px] min-w-[44px] flex items-center justify-center text-slate-500 hover:text-[#2b5278] transition-colors"
                    >
                      {showNewPassword ? (
                        <EyeOff className="w-4 h-4" />
                      ) : (
                        <Eye className="w-4 h-4" />
                      )}
                    </button>
                  </div>

                  {/* Strength bar */}
                  <div className="space-y-1 pt-1">
                    <div className="grid grid-cols-3 gap-1.5 h-1.5">
                      <div
                        className={`rounded-sm transition-colors ${
                          strength.score >= 1 ? strength.barClass : 'bg-slate-200'
                        }`}
                      />
                      <div
                        className={`rounded-sm transition-colors ${
                          strength.score >= 2 ? strength.barClass : 'bg-slate-200'
                        }`}
                      />
                      <div
                        className={`rounded-sm transition-colors ${
                          strength.score >= 3 ? strength.barClass : 'bg-slate-200'
                        }`}
                      />
                    </div>
                    <p className="text-[11px] font-medium text-slate-600">
                      {strength.labelKm}
                    </p>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="setup-confirm-password"
                    className="block text-xs font-semibold text-slate-700"
                  >
                    បញ្ជាក់ពាក្យសម្ងាត់ (Confirm Password) *
                  </label>
                  <div className="relative">
                    <Lock className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[#2b5278]/60" />
                    <input
                      id="setup-confirm-password"
                      type={showConfirmPassword ? 'text' : 'password'}
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="បញ្ចូលពាក្យសម្ងាត់ម្ដងទៀត"
                      autoComplete="new-password"
                      required
                      className={`${inputBaseClass} pl-10 pr-12`}
                    />
                    <button
                      type="button"
                      onClick={() => setShowConfirmPassword((prev) => !prev)}
                      onDoubleClick={() => scrollMainViewToTop()}
                      aria-label={
                        showConfirmPassword ? 'Hide password' : 'Show password'
                      }
                      className="touch-manipulation absolute right-1 top-1/2 -translate-y-1/2 min-h-[44px] min-w-[44px] flex items-center justify-center text-slate-500 hover:text-[#2b5278] transition-colors"
                    >
                      {showConfirmPassword ? (
                        <EyeOff className="w-4 h-4" />
                      ) : (
                        <Eye className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={isSettingPassword}
                  onDoubleClick={() => scrollMainViewToTop()}
                  className="touch-manipulation w-full min-h-[48px] px-4 py-3 rounded-xl bg-[#2b5278] hover:bg-[#224261] active:scale-[0.98] text-white text-sm font-bold shadow-md shadow-[#2b5278]/20 inline-flex items-center justify-center gap-2 transition-all disabled:opacity-60"
                >
                  {isSettingPassword ? (
                    <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                  ) : (
                    <KeyRound className="w-4 h-4 shrink-0" />
                  )}
                  <span>
                    {isSettingPassword
                      ? 'កំពុងរក្សាទុកពាក្យសម្ងាត់...'
                      : 'បង្កើតពាក្យសម្ងាត់ថ្មី (Create Password)'}
                  </span>
                </button>
              </form>
            </div>
          )}

          {/* STATE D: ACTIVE / ALREADY SET PASSWORD */}
          {(isPasswordAlreadySet || activatedSession) && (
            <div className="rounded-xl bg-emerald-50/90 border border-emerald-200 p-4 space-y-3">
              <div className="flex items-start gap-2.5">
                <CheckCircle2 className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <p className="text-xs font-bold text-emerald-900">
                    គណនីសកម្មហើយ! (Account Active)
                  </p>
                  <p className="text-xs text-emerald-800 leading-relaxed">
                    {activatedSession
                      ? 'បង្កើតពាក្យសម្ងាត់ជោគជ័យ! កំពុងបញ្ជូនអ្នកចូលទៅក្នុងកម្មវិធី...'
                      : 'គណនីនេះបានកំណត់ពាក្យសម្ងាត់រួចរាល់ហើយ។ អ្នកអាចចូលប្រើប្រាស់តាមទំព័រ Login បានភ្លាម។'}
                  </p>
                </div>
              </div>

              {activatedSession ? (
                <button
                  type="button"
                  onClick={() =>
                    onAuthSuccess(activatedSession.session, activatedSession.token)
                  }
                  onDoubleClick={() => scrollMainViewToTop()}
                  className="touch-manipulation w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-[#2b5278] hover:bg-[#224261] text-white text-xs font-bold transition-colors"
                >
                  ចូលប្រើប្រាស់កម្មវិធីឥឡូវនេះ (Enter App)
                </button>
              ) : (
                onBackToLogin && (
                  <button
                    type="button"
                    onClick={() =>
                      onBackToLogin(
                        record?.phone ||
                          record?.telegramUsername ||
                          lookupIdentifier
                      )
                    }
                    onDoubleClick={() => scrollMainViewToTop()}
                    className="touch-manipulation w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-[#2b5278] hover:bg-[#224261] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors"
                  >
                    <ArrowLeft className="w-3.5 h-3.5 shrink-0" />
                    <span>ទៅកាន់ទំព័រចូលប្រើ (Go to Login)</span>
                  </button>
                )
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
