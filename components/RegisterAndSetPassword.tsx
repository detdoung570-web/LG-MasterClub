'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  AtSign,
  Building2,
  CheckCircle2,
  Clock,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Lock,
  Mail,
  Phone,
  RefreshCw,
  ShieldCheck,
  User,
  UserPlus,
  XCircle,
} from 'lucide-react';
import { supabase } from '@/lib/supabaseClient';
import type { AuthSession, UserRegistrationRecord } from '@/types/club';

interface RegisterAndSetPasswordProps {
  initialEmail?: string;
  initialToken?: string;
  initialMode?: 'signup' | 'status';
  onAuthSuccess: (session: AuthSession, token?: string) => void;
  onBackToLogin?: () => void;
}

const DEPARTMENT_OPTIONS = [
  'AC Installation & Service',
  'HVAC Maintenance & Cleaning',
  'Authorized Partner Technician',
  'Dealer / Showroom Technical',
];

function evaluatePasswordStrength(password: string): {
  score: number;
  labelKm: string;
  barClass: string;
  hasMinLength: boolean;
  hasLetter: boolean;
  hasNumberOrSymbol: boolean;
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
      hasMinLength,
      hasLetter,
      hasNumberOrSymbol,
    };
  }
  if (!hasMinLength || score <= 1) {
    return {
      score: 1,
      labelKm: 'ខ្សោយ (Weak) — ត្រូវការយ៉ាងតិច ៨ តួអក្សរ',
      barClass: 'bg-rose-500',
      hasMinLength,
      hasLetter,
      hasNumberOrSymbol,
    };
  }
  if (score === 2) {
    return {
      score: 2,
      labelKm: 'មធ្យម (Medium)',
      barClass: 'bg-amber-500',
      hasMinLength,
      hasLetter,
      hasNumberOrSymbol,
    };
  }
  return {
    score: 3,
    labelKm: 'រឹងមាំល្អ (Strong)',
    barClass: 'bg-emerald-600',
    hasMinLength,
    hasLetter,
    hasNumberOrSymbol,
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

export default function RegisterAndSetPassword({
  initialEmail = '',
  initialToken = '',
  initialMode = 'signup',
  onAuthSuccess,
  onBackToLogin,
}: RegisterAndSetPasswordProps) {
  const [viewMode, setViewMode] = useState<'signup' | 'status'>(
    initialToken || initialEmail ? 'status' : initialMode
  );

  // Registration Form State
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState(initialEmail);
  const [phone, setPhone] = useState('');
  const [department, setDepartment] = useState(DEPARTMENT_OPTIONS[0]);
  const [telegramUsername, setTelegramUsername] = useState('');
  const [isRegistering, setIsRegistering] = useState(false);

  // Status Lookup & Verification State
  const [lookupIdentifier, setLookupIdentifier] = useState(initialEmail);
  const [isCheckingStatus, setIsCheckingStatus] = useState(false);
  const [record, setRecord] = useState<UserRegistrationRecord | null>(null);
  const [activationToken, setActivationToken] = useState(initialToken);

  // Optional Supabase OTP verification for approved users without an activation link
  const [otpSent, setOtpSent] = useState(false);
  const [otpCode, setOtpCode] = useState('');
  const [isSendingOtp, setIsSendingOtp] = useState(false);
  const [isVerifyingOtp, setIsVerifyingOtp] = useState(false);
  const [supabaseSession, setSupabaseSession] = useState<{
    token: string;
    email: string;
  } | null>(null);

  // Set Password Form State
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

  const hasMatchingSupabaseSession = Boolean(
    supabaseSession &&
      record?.email &&
      supabaseSession.email.toLowerCase() === record.email.toLowerCase()
  );

  const handleCheckStatus = useCallback(
    async (identifierOverride?: string) => {
      const target = (identifierOverride ?? lookupIdentifier).trim();
      if (!target) {
        setErrorMessage(
          'សូមបញ្ចូលអ៊ីមែល ឬ លេខទូរស័ព្ទ ដើម្បីពិនិត្យស្ថានភាព (Email or phone required).'
        );
        return;
      }

      setErrorMessage(null);
      setInfoMessage(null);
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
        } catch (parseErr) {
          console.error(
            '[CheckStatus] Non-JSON server response:',
            res.status,
            rawText,
            parseErr
          );
          setErrorMessage(
            `ម៉ាស៊ីនមេបានត្រឡប់ទិន្នន័យមិនត្រឹមត្រូវ (HTTP ${res.status}).`
          );
          return;
        }

        if (!res.ok) {
          if (res.status >= 500) {
            console.error('[CheckStatus] Server error:', res.status, data);
          } else {
            console.warn('[CheckStatus] Lookup rejected:', res.status, data);
          }
          setRecord(null);
          setErrorMessage(
            data.error ??
              `រកមិនឃើញព័ត៌មានចុះឈ្មោះសម្រាប់អ៊ីមែល ឬ លេខទូរស័ព្ទនេះទេ (HTTP ${res.status}).`
          );
          return;
        }

        if (!data.found || !data.record) {
          setRecord(null);
          setErrorMessage(
            data.error ??
              'រកមិនឃើញព័ត៌មានចុះឈ្មោះសម្រាប់អ៊ីមែល ឬ លេខទូរស័ព្ទនេះទេ (Registration record not found).'
          );
          return;
        }

        setRecord(data.record);
        setLookupIdentifier(data.record.email || data.record.phone);
      } finally {
        setIsCheckingStatus(false);
      }
    },
    [lookupIdentifier]
  );

  // Check active Supabase Auth session (e.g. if user clicked magic/recovery link) and initialEmail
  useEffect(() => {
    let mounted = true;
    const targetEmail = initialEmail.trim();

    if (targetEmail) {
      void fetch('/api/auth/registration-status', {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'LGMasterClub',
        },
        body: JSON.stringify({ identifier: targetEmail }),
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
            setLookupIdentifier(data.record.email || data.record.phone);
          } else if (data.error) {
            setErrorMessage(data.error);
          }
        })
        .catch((err) => {
          console.error('[CheckStatus:init] Request failed:', err);
        });
    }

    if (supabase) {
      void supabase.auth
        .getSession()
        .then(({ data }) => {
          if (!mounted) return;
          const sess = data.session;
          if (sess?.access_token && sess.user?.email) {
            setSupabaseSession({
              token: sess.access_token,
              email: sess.user.email,
            });
          } else {
            setSupabaseSession(null);
          }
        })
        .catch((err) => {
          console.warn('[RegisterAndSetPassword] getSession warning:', err);
        });

      const { data: sub } = supabase.auth.onAuthStateChange((_event, sess) => {
        if (!mounted) return;
        if (sess?.access_token && sess.user?.email) {
          setSupabaseSession({
            token: sess.access_token,
            email: sess.user.email,
          });
        } else {
          setSupabaseSession(null);
        }
      });

      return () => {
        mounted = false;
        sub.subscription.unsubscribe();
      };
    }

    return () => {
      mounted = false;
    };
  }, [initialEmail]);

  // Auto-redirect once user reaches 'active' state
  useEffect(() => {
    if (!activatedSession) return;
    const timer = window.setTimeout(() => {
      onAuthSuccess(activatedSession.session, activatedSession.token);
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [activatedSession, onAuthSuccess]);

  const handleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setInfoMessage(null);

    const cleanName = fullName.trim();
    const cleanEmail = email.trim().toLowerCase();
    const cleanPhone = phone.trim();

    if (cleanName.length < 2) {
      setErrorMessage('សូមបញ្ចូលឈ្មោះពេញរបស់អ្នក (Full name is required).');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setErrorMessage('សូមបញ្ចូលអ៊ីមែលឱ្យបានត្រឹមត្រូវ (Valid email is required).');
      return;
    }
    if (cleanPhone.replace(/\D/g, '').length < 8) {
      setErrorMessage(
        'សូមបញ្ចូលលេខទូរស័ព្ទយ៉ាងតិច ៨ ខ្ទង់ (Valid phone number is required).'
      );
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
          email: cleanEmail,
          phone: cleanPhone,
          department: department.trim() || undefined,
          telegramUsername: telegramUsername.trim() || undefined,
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
      } catch (parseErr) {
        console.error(
          '[Register] Non-JSON server response:',
          res.status,
          rawText,
          parseErr
        );
        setErrorMessage(
          `ម៉ាស៊ីនមេបានត្រឡប់ទិន្នន័យមិនត្រឹមត្រូវ (HTTP ${res.status}).`
        );
        return;
      }

      if (!res.ok || !data.success || !data.record) {
        if (res.status >= 500) {
          console.error('[Register] Server error:', res.status, data);
        } else {
          console.warn('[Register] Validation/status response:', res.status, data);
        }
        setErrorMessage(
          data.error ??
            `មិនអាចដាក់ស្នើចុះឈ្មោះបានទេ (HTTP ${res.status}).`
        );
        return;
      }

      setRecord(data.record);
      setLookupIdentifier(data.record.email);
      setViewMode('status');
      setFullName('');
      setPhone('');
      setTelegramUsername('');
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

  const handleSendEmailOtp = async () => {
    if (!record?.email || !supabase) return;
    setErrorMessage(null);
    setInfoMessage(null);
    setIsSendingOtp(true);

    try {
      const { error } = await supabase.auth.signInWithOtp({
        email: record.email,
        options: {
          shouldCreateUser: true,
        },
      });
      if (error) {
        console.error('[SendOTP] Supabase signInWithOtp failed:', error);
        setErrorMessage(`Supabase OTP Error: ${error.message}`);
        return;
      }
      setOtpSent(true);
      setInfoMessage(
        `បានផ្ញើលេខកូដផ្ទៀងផ្ទាត់ទៅអ៊ីមែល ${record.email} រួចរាល់! (Verification code sent to your email.)`
      );
    } catch (err) {
      console.error('[SendOTP] Exception:', err);
      setErrorMessage(
        err instanceof Error
          ? `មិនអាចផ្ញើលេខកូដទៅអ៊ីមែលបានទេ៖ ${err.message}`
          : 'មិនអាចផ្ញើលេខកូដទៅអ៊ីមែលបានទេ។'
      );
    } finally {
      setIsSendingOtp(false);
    }
  };

  const handleVerifyEmailOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!record?.email || !supabase || !otpCode.trim()) return;
    setErrorMessage(null);
    setInfoMessage(null);
    setIsVerifyingOtp(true);

    try {
      const { data, error } = await supabase.auth.verifyOtp({
        email: record.email,
        token: otpCode.trim(),
        type: 'email',
      });
      if (error || !data.session?.access_token) {
        console.error('[VerifyOTP] Failed:', error);
        setErrorMessage(
          error?.message || 'លេខកូដ OTP មិនត្រឹមត្រូវ ឬ ផុតកំណត់ហើយ។'
        );
        return;
      }
      setSupabaseSession({
        token: data.session.access_token,
        email: data.session.user?.email || record.email,
      });
      setInfoMessage(
        'បានផ្ទៀងផ្ទាត់អ៊ីមែលជោគជ័យ! ឥឡូវអ្នកអាចកំណត់ពាក្យសម្ងាត់ថ្មីបានហើយ។'
      );
    } catch (err) {
      console.error('[VerifyOTP] Exception:', err);
      setErrorMessage(
        err instanceof Error
          ? `ការផ្ទៀងផ្ទាត់ OTP មានបញ្ហា៖ ${err.message}`
          : 'ការផ្ទៀងផ្ទាត់ OTP មានបញ្ហា។'
      );
    } finally {
      setIsVerifyingOtp(false);
    }
  };

  const handleSetPasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setInfoMessage(null);

    if (!record || record.status !== 'approved' || record.canSetPassword === false) {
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

    const cleanToken = activationToken.trim();
    if (!cleanToken && !hasMatchingSupabaseSession) {
      setErrorMessage(
        'សូមបញ្ចូលកូដអនុម័ត (Activation Code) ពី Admin ឬ ផ្ទៀងផ្ទាត់អ៊ីមែលតាម OTP ជាមុនសិន។'
      );
      return;
    }

    setIsSettingPassword(true);
    try {
      let currentAccessToken = hasMatchingSupabaseSession
        ? supabaseSession?.token ?? null
        : null;

      // Update Supabase Auth user password only when an active matching Supabase Auth session exists
      if (supabase && currentAccessToken) {
        try {
          const { data: updateData, error: updateErr } =
            await supabase.auth.updateUser({
              password: newPassword,
            });
          if (updateErr) {
            console.error(
              '[SetPassword] supabase.auth.updateUser error:',
              updateErr
            );
            if (!cleanToken) {
              setErrorMessage(`Supabase Auth Error: ${updateErr.message}`);
              return;
            }
          } else if (updateData.user) {
            const { data: sessData } = await supabase.auth.getSession();
            currentAccessToken =
              sessData.session?.access_token ?? currentAccessToken;
          }
        } catch (supaErr) {
          console.error(
            '[SetPassword] supabase.auth.updateUser threw exception:',
            supaErr
          );
          if (!cleanToken) {
            setErrorMessage(
              supaErr instanceof Error
                ? `Supabase Auth Error: ${supaErr.message}`
                : 'Supabase Auth update failed.'
            );
            return;
          }
        }
      }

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
            email: record.email,
            password: newPassword,
            activationToken: cleanToken || undefined,
            supabaseAccessToken: currentAccessToken || undefined,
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
      } catch (parseErr) {
        console.error(
          '[SetPassword] Non-JSON server response:',
          res.status,
          rawText,
          parseErr
        );
        setErrorMessage(
          `ម៉ាស៊ីនមេបានត្រឡប់ទិន្នន័យមិនត្រឹមត្រូវ (HTTP ${res.status}). សូមពិនិត្យ Server Logs ។`
        );
        return;
      }

      if (!res.ok || !data.success || !data.session) {
        if (res.status >= 500) {
          console.error('[SetPassword] Server error:', res.status, data);
        } else {
          console.warn('[SetPassword] Request rejected:', res.status, data);
        }
        setErrorMessage(
          data.error ??
            `មិនអាចកំណត់ពាក្យសម្ងាត់បានទេ (HTTP ${res.status}).`
        );
        return;
      }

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

  const canRenderPasswordInputs =
    record?.status === 'approved' &&
    !record.passwordSet &&
    record.canSetPassword !== false &&
    (Boolean(activationToken.trim()) || hasMatchingSupabaseSession);

  return (
    <div className="space-y-4">
      {/* Sub-mode switcher: SignUp vs Check Status / Set Password */}
      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={() => {
            setViewMode('signup');
            setErrorMessage(null);
            setInfoMessage(null);
          }}
          className={`min-h-[42px] px-3 py-2 rounded-xl text-xs font-bold border inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
            viewMode === 'signup'
              ? 'bg-[#e8eff5] border-[#2b5278] text-[#2b5278]'
              : 'bg-slate-50 border-slate-200 text-slate-600 hover:text-slate-900'
          }`}
        >
          <UserPlus className="w-3.5 h-3.5 shrink-0" />
          <span>ចុះឈ្មោះថ្មី (Sign Up)</span>
        </button>

        <button
          type="button"
          onClick={() => {
            setViewMode('status');
            setErrorMessage(null);
            setInfoMessage(null);
          }}
          className={`min-h-[42px] px-3 py-2 rounded-xl text-xs font-bold border inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
            viewMode === 'status'
              ? 'bg-[#e8eff5] border-[#2b5278] text-[#2b5278]'
              : 'bg-slate-50 border-slate-200 text-slate-600 hover:text-slate-900'
          }`}
        >
          <KeyRound className="w-3.5 h-3.5 shrink-0" />
          <span>ស្ថានភាព &amp; កំណត់លេខសម្ងាត់</span>
        </button>
      </div>

      {errorMessage && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-xl bg-rose-50 border border-rose-200 px-3 py-2.5 text-xs text-rose-800"
        >
          <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
          <span>{errorMessage}</span>
        </div>
      )}

      {infoMessage && (
        <div
          role="status"
          className="flex items-start gap-2 rounded-xl bg-[#e8eff5] border border-[#b8c7d9] px-3 py-2.5 text-xs text-[#1e293b]"
        >
          <ShieldCheck className="w-4 h-4 text-[#2b5278] shrink-0 mt-0.5" />
          <span>{infoMessage}</span>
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
                className="w-full min-h-[44px] rounded-xl bg-slate-50 border border-slate-300 text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-[#2b5278] focus:outline-none focus:ring-1 focus:ring-[#2b5278] pl-10 pr-3.5 text-sm transition-colors"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="reg-email"
              className="block text-xs font-semibold text-slate-700"
            >
              អ៊ីមែល (Email Address) *
            </label>
            <div className="relative">
              <Mail className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[#2b5278]/60" />
              <input
                id="reg-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="technician@example.com"
                required
                className="w-full min-h-[44px] rounded-xl bg-slate-50 border border-slate-300 text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-[#2b5278] focus:outline-none focus:ring-1 focus:ring-[#2b5278] pl-10 pr-3.5 text-sm transition-colors"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label
                htmlFor="reg-phone"
                className="block text-xs font-semibold text-slate-700"
              >
                លេខទូរស័ព្ទ (Phone) *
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
                  className="w-full min-h-[44px] rounded-xl bg-slate-50 border border-slate-300 text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-[#2b5278] focus:outline-none focus:ring-1 focus:ring-[#2b5278] pl-10 pr-3.5 text-sm font-mono transition-colors"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="reg-telegram"
                className="block text-xs font-semibold text-slate-700"
              >
                Telegram (Optional)
              </label>
              <div className="relative">
                <AtSign className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[#2b5278]/60" />
                <input
                  id="reg-telegram"
                  type="text"
                  value={telegramUsername}
                  onChange={(e) => setTelegramUsername(e.target.value)}
                  placeholder="sokha_aircon"
                  className="w-full min-h-[44px] rounded-xl bg-slate-50 border border-slate-300 text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-[#2b5278] focus:outline-none focus:ring-1 focus:ring-[#2b5278] pl-10 pr-3.5 text-sm font-mono transition-colors"
                />
              </div>
            </div>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="reg-department"
              className="block text-xs font-semibold text-slate-700"
            >
              ផ្នែក / ក្រុមបច្ចេកទេស (Department / Team)
            </label>
            <div className="relative">
              <Building2 className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[#2b5278]/60" />
              <select
                id="reg-department"
                value={department}
                onChange={(e) => setDepartment(e.target.value)}
                className="w-full min-h-[44px] rounded-xl bg-slate-50 border border-slate-300 text-slate-900 focus:bg-white focus:border-[#2b5278] focus:outline-none focus:ring-1 focus:ring-[#2b5278] pl-10 pr-3.5 text-xs font-medium transition-colors"
              >
                {DEPARTMENT_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <p className="text-[11px] text-slate-500 leading-relaxed">
            ចំណាំ៖ បន្ទាប់ពីចុះឈ្មោះ អ្នកនឹងអាចកំណត់ពាក្យសម្ងាត់បាន លុះត្រាតែ Admin
            ពិនិត្យ និងអនុម័តគណនីរបស់អ្នកជាមុនសិន។
          </p>

          <button
            type="submit"
            disabled={isRegistering}
            className="w-full min-h-[46px] px-4 py-2.5 rounded-xl bg-[#2b5278] hover:bg-[#1e3a5f] text-white text-sm font-bold shadow-sm inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-60"
          >
            {isRegistering ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <UserPlus className="w-4 h-4" />
            )}
            <span>
              {isRegistering
                ? 'កំពុងបញ្ជូនការចុះឈ្មោះ...'
                : 'ដាក់ស្នើចុះឈ្មោះ (Submit Registration)'}
            </span>
          </button>
        </form>
      )}

      {/* VIEW 2: APPROVAL STATUS & SET PASSWORD */}
      {viewMode === 'status' && (
        <div className="space-y-4">
          {/* Status Lookup Search */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleCheckStatus();
            }}
            className="flex items-center gap-2"
          >
            <div className="relative flex-1">
              <Mail className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
              <input
                type="text"
                value={lookupIdentifier}
                onChange={(e) => setLookupIdentifier(e.target.value)}
                placeholder="បញ្ចូលអ៊ីមែល ឬ លេខទូរស័ព្ទ..."
                className="w-full min-h-[42px] rounded-xl bg-slate-50 border border-slate-300 text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-[#2b5278] focus:outline-none pl-9 pr-3 text-xs transition-colors"
              />
            </div>
            <button
              type="submit"
              disabled={isCheckingStatus}
              className="min-h-[42px] px-3.5 py-2 rounded-xl bg-[#2b5278] hover:bg-[#1e3a5f] text-white text-xs font-bold inline-flex items-center gap-1.5 shrink-0 disabled:opacity-60"
            >
              {isCheckingStatus ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <RefreshCw className="w-3.5 h-3.5" />
              )}
              <span>ពិនិត្យ</span>
            </button>
          </form>

          {/* STATE A: PENDING */}
          {record?.status === 'pending' && (
            <div className="rounded-xl bg-amber-50 border border-amber-300 p-4 space-y-3">
              <div className="flex items-start gap-2.5">
                <Clock className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <p className="text-xs font-bold text-amber-900">
                    ស្ថានភាព៖ កំពុងរង់ចាំអនុម័ត (Pending Admin Approval)
                  </p>
                  <p className="text-xs text-amber-800 leading-relaxed">
                    គណនីរបស់អ្នកបានចុះឈ្មោះរួចរាល់ កំពុងរង់ចាំការពិនិត្យ
                    និងអនុម័តពី Admin
                  </p>
                </div>
              </div>

              <div className="border-t border-amber-200 pt-2.5 text-[11px] text-amber-900 space-y-1">
                <p>
                  <span className="font-semibold">ឈ្មោះ៖</span>{' '}
                  {record.fullName}
                </p>
                <p className="font-mono">
                  <span className="font-sans font-semibold">អ៊ីមែល៖</span>{' '}
                  {record.email} · {record.phone}
                </p>
                {record.department && (
                  <p>
                    <span className="font-semibold">ផ្នែក៖</span>{' '}
                    {record.department}
                  </p>
                )}
              </div>

              <button
                type="button"
                disabled={isCheckingStatus}
                onClick={() => void handleCheckStatus(record.email)}
                className="w-full min-h-[40px] px-3 py-2 rounded-xl bg-white border border-amber-300 hover:bg-amber-100/60 text-xs font-bold text-amber-900 inline-flex items-center justify-center gap-1.5"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${isCheckingStatus ? 'animate-spin' : ''}`}
                />
                <span>ពិនិត្យស្ថានភាពម្ដងទៀត (Check Approval Status)</span>
              </button>
            </div>
          )}

          {/* STATE B: REJECTED */}
          {record?.status === 'rejected' && (
            <div className="rounded-xl bg-rose-50 border border-rose-300 p-4 space-y-2.5">
              <div className="flex items-start gap-2.5">
                <XCircle className="w-5 h-5 text-rose-700 shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <p className="text-xs font-bold text-rose-900">
                    ស្ថានភាព៖ ត្រូវបានបដិសេធ (Registration Rejected)
                  </p>
                  <p className="text-xs text-rose-800 leading-relaxed">
                    សំណើចុះឈ្មោះសម្រាប់ {record.email} ត្រូវបានបដិសេធដោយ Admin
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

          {/* STATE C: APPROVED (READY TO SET PASSWORD) */}
          {record?.status === 'approved' && !activatedSession && (
            <div className="space-y-4">
              <div className="rounded-xl bg-emerald-50 border border-emerald-300 p-3.5 flex items-start gap-2.5">
                <CheckCircle2 className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" />
                <div className="space-y-0.5">
                  <p className="text-xs font-bold text-emerald-900">
                    គណនីត្រូវបានអនុម័តរួចរាល់ (Approved — Ready to Set Password)
                  </p>
                  <p className="text-[11px] text-emerald-800">
                    {record.fullName} ({record.email})
                    {record.approvedAt
                      ? ` · Approved ${formatReadableDate(record.approvedAt)}`
                      : ''}
                  </p>
                </div>
              </div>

              {/* Identity Verification Step before Password Setup */}
              {!canRenderPasswordInputs && (
                <div className="rounded-xl bg-[#f4f7fa] border border-[#d5e0ec] p-4 space-y-3.5">
                  <p className="text-xs font-bold text-slate-900">
                    ជំហានផ្ទៀងផ្ទាត់សុវត្ថិភាព (Verify Identity to Unlock Password Setup)
                  </p>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="activation-token-input"
                      className="block text-[11px] font-semibold text-slate-700"
                    >
                      កូដ/តំណភ្ជាប់អនុម័តពី Admin (Activation Token)
                    </label>
                    <input
                      id="activation-token-input"
                      type="text"
                      value={activationToken}
                      onChange={(e) => setActivationToken(e.target.value)}
                      placeholder="បិទភ្ជាប់កូដអនុម័តដែល Admin ផ្ញើជូន..."
                      className="w-full min-h-[42px] rounded-xl bg-white border border-slate-300 text-slate-900 px-3 text-xs font-mono focus:border-[#2b5278] focus:outline-none"
                    />
                  </div>

                  {supabase && (
                    <div className="border-t border-[#d5e0ec] pt-3 space-y-2.5">
                      <p className="text-[11px] text-slate-600">
                        ឬ ផ្ទៀងផ្ទាត់តាមអ៊ីមែល OTP ដោយផ្ទាល់ (Supabase Email OTP):
                      </p>

                      {!otpSent ? (
                        <button
                          type="button"
                          disabled={isSendingOtp}
                          onClick={() => void handleSendEmailOtp()}
                          className="w-full min-h-[40px] px-3 py-2 rounded-xl bg-white border border-[#b8c7d9] hover:bg-[#e8eff5] text-xs font-bold text-[#2b5278] inline-flex items-center justify-center gap-1.5"
                        >
                          {isSendingOtp ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Mail className="w-3.5 h-3.5" />
                          )}
                          <span>ផ្ញើលេខកូដ OTP ទៅ {record.email}</span>
                        </button>
                      ) : (
                        <form
                          onSubmit={handleVerifyEmailOtp}
                          className="flex items-center gap-2"
                        >
                          <input
                            type="text"
                            value={otpCode}
                            onChange={(e) => setOtpCode(e.target.value)}
                            placeholder="បញ្ចូលលេខកូដ OTP ៦ ខ្ទង់"
                            className="flex-1 min-h-[40px] rounded-xl bg-white border border-slate-300 px-3 text-xs font-mono text-slate-900"
                          />
                          <button
                            type="submit"
                            disabled={isVerifyingOtp}
                            className="min-h-[40px] px-3.5 py-2 rounded-xl bg-[#2b5278] hover:bg-[#1e3a5f] text-white text-xs font-bold shrink-0"
                          >
                            {isVerifyingOtp ? 'កំពុងផ្ទៀងផ្ទាត់...' : 'ផ្ទៀងផ្ទាត់'}
                          </button>
                        </form>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* Set Password Form (Unlocked once verified) */}
              {canRenderPasswordInputs && (
                <form
                  onSubmit={handleSetPasswordSubmit}
                  className="space-y-3.5"
                  noValidate
                >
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
                        className="w-full min-h-[44px] rounded-xl bg-slate-50 border border-slate-300 text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-[#2b5278] focus:outline-none focus:ring-1 focus:ring-[#2b5278] pl-10 pr-11 text-sm transition-colors"
                      />
                      <button
                        type="button"
                        onClick={() => setShowNewPassword((prev) => !prev)}
                        aria-label={
                          showNewPassword ? 'Hide password' : 'Show password'
                        }
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 text-slate-500 hover:text-[#2b5278]"
                      >
                        {showNewPassword ? (
                          <EyeOff className="w-4 h-4" />
                        ) : (
                          <Eye className="w-4 h-4" />
                        )}
                      </button>
                    </div>

                    {/* Strength bar & validation rules */}
                    <div className="space-y-1 pt-1">
                      <div className="grid grid-cols-3 gap-1.5 h-1.5">
                        <div
                          className={`rounded-sm ${
                            strength.score >= 1 ? strength.barClass : 'bg-slate-200'
                          }`}
                        />
                        <div
                          className={`rounded-sm ${
                            strength.score >= 2 ? strength.barClass : 'bg-slate-200'
                          }`}
                        />
                        <div
                          className={`rounded-sm ${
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
                        className="w-full min-h-[44px] rounded-xl bg-slate-50 border border-slate-300 text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-[#2b5278] focus:outline-none focus:ring-1 focus:ring-[#2b5278] pl-10 pr-11 text-sm transition-colors"
                      />
                      <button
                        type="button"
                        onClick={() => setShowConfirmPassword((prev) => !prev)}
                        aria-label={
                          showConfirmPassword ? 'Hide password' : 'Show password'
                        }
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 text-slate-500 hover:text-[#2b5278]"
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
                    className="w-full min-h-[46px] px-4 py-2.5 rounded-xl bg-[#2b5278] hover:bg-[#1e3a5f] text-white text-sm font-bold shadow-sm inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-60"
                  >
                    {isSettingPassword ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <KeyRound className="w-4 h-4" />
                    )}
                    <span>
                      {isSettingPassword
                        ? 'កំពុងកំណត់ពាក្យសម្ងាត់...'
                        : 'កំណត់ពាក្យសម្ងាត់ (Set Password)'}
                    </span>
                  </button>
                </form>
              )}
            </div>
          )}

          {/* STATE D: ACTIVE */}
          {(record?.status === 'active' || activatedSession) && (
            <div className="rounded-xl bg-emerald-50 border border-emerald-300 p-4 space-y-3">
              <div className="flex items-start gap-2.5">
                <CheckCircle2 className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <p className="text-xs font-bold text-emerald-900">
                    គណនីសកម្មហើយ! (Account Active)
                  </p>
                  <p className="text-xs text-emerald-800">
                    {activatedSession
                      ? 'កំណត់ពាក្យសម្ងាត់ជោគជ័យ! កំពុងបញ្ជូនអ្នកចូលទៅក្នុងកម្មវិធី...'
                      : 'គណនីនេះបានកំណត់ពាក្យសម្ងាត់រួចរាល់ហើយ។ សូមចូលប្រើប្រាស់តាមទំព័រ Login ។'}
                  </p>
                </div>
              </div>

              {activatedSession ? (
                <button
                  type="button"
                  onClick={() =>
                    onAuthSuccess(activatedSession.session, activatedSession.token)
                  }
                  className="w-full min-h-[42px] px-4 py-2 rounded-xl bg-[#2b5278] hover:bg-[#1e3a5f] text-white text-xs font-bold"
                >
                  ចូលប្រើប្រាស់កម្មវិធីឥឡូវនេះ (Enter App)
                </button>
              ) : (
                onBackToLogin && (
                  <button
                    type="button"
                    onClick={onBackToLogin}
                    className="w-full min-h-[42px] px-4 py-2 rounded-xl bg-[#2b5278] hover:bg-[#1e3a5f] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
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
