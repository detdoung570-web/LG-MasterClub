'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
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
  ShieldCheck,
  User,
  UserPlus,
  Wrench,
  XCircle,
} from 'lucide-react';
import {
  readPendingRegIdentifier,
  writePendingRegIdentifier,
} from '@/components/RegisterAndSetPassword';
import { getTelegramUserId } from '@/hooks/useTelegram';
import { scrollMainViewToTop } from '@/lib/scrollUtils';
import { supabase, type MutationResult } from '@/lib/supabaseClient';
import type {
  AuthConfigStatus,
  AuthRole,
  AuthSession,
  TechnicianProfile,
  UserApprovalStatus,
  UserRegistrationRecord,
} from '@/types/club';

export interface LoginSubmitOutcome {
  error: string | null;
  setupRequired?: boolean;
  approvalStatus?: UserApprovalStatus;
  canSetPassword?: boolean;
  email?: string;
}

interface LoginFormProps {
  authStatus: AuthConfigStatus | null;
  onTechnicianSubmit: (
    identifier: string,
    password: string
  ) => Promise<LoginSubmitOutcome>;
  onTechnicianRegister?: (payload: {
    displayName: string;
    phone: string;
    username?: string;
    telegramId?: number;
  }) => Promise<MutationResult<TechnicianProfile>>;
  onRegistrationAuthSuccess?: (session: AuthSession, token?: string) => void;
  onAdminSubmit: (
    emailOrUsername: string,
    password: string
  ) => Promise<LoginSubmitOutcome>;
  onClaimInitialPassword: (params: {
    role: AuthRole;
    adminEmail?: string;
    password: string;
  }) => Promise<{ success: boolean; error?: string }>;
}

type TechnicianTabMode = 'signin' | 'register';

const inputBaseClass =
  'w-full min-h-[46px] rounded-xl bg-slate-50 border border-slate-200 text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-[#2b5278] focus:outline-none focus:ring-2 focus:ring-[#2b5278]/15 text-sm transition-colors';

export default function LoginForm({
  authStatus,
  onTechnicianSubmit,
  onTechnicianRegister,
  onRegistrationAuthSuccess,
  onAdminSubmit,
  onClaimInitialPassword,
}: LoginFormProps) {
  void onTechnicianRegister;

  const [roleTab, setRoleTab] = useState<AuthRole>('technician');
  const [techTabMode, setTechTabMode] = useState<TechnicianTabMode>('signin');
  const [isPasswordSetupView, setIsPasswordSetupView] = useState(false);

  // Sign In Mode ("ចូលប្រើ") State
  const [techIdentifier, setTechIdentifier] = useState('');
  const [techPassword, setTechPassword] = useState('');
  const [showTechPassword, setShowTechPassword] = useState(false);

  // Initial Password Setup & Status State (within "ចូលប្រើ")
  const [statusRecord, setStatusRecord] =
    useState<UserRegistrationRecord | null>(null);
  const [isCheckingStatus, setIsCheckingStatus] = useState(false);
  const [hasSearchedNotFound, setHasSearchedNotFound] = useState(false);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [isSettingPassword, setIsSettingPassword] = useState(false);

  // Create New Account Mode ("បង្កើតគណនីថ្មី") State
  const [regFullName, setRegFullName] = useState('');
  const [regPhone, setRegPhone] = useState('');
  const [regShopLocation, setRegShopLocation] = useState('');
  const [regUsername, setRegUsername] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [showOptionalFields, setShowOptionalFields] = useState(false);
  const [isRegistering, setIsRegistering] = useState(false);

  // Admin Login State
  const [adminEmail, setAdminEmail] = useState('');
  const [adminPassword, setAdminPassword] = useState('');
  const [showAdminPassword, setShowAdminPassword] = useState(false);

  // Shared Feedback & Setup State
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  // First-run server passcode setup (only shown when env passcodes are not yet configured)
  const [showSetupForm, setShowSetupForm] = useState(false);
  const [setupAdminEmail, setSetupAdminEmail] = useState('e.g.kai@deo.com');
  const [setupPassword, setSetupPassword] = useState('');
  const [setupConfirmPassword, setSetupConfirmPassword] = useState('');
  const [isSavingSetup, setIsSavingSetup] = useState(false);

  const lastCheckedIdRef = useRef<string>('');
  const isCurrentRoleConfigured =
    roleTab === 'admin'
      ? Boolean(authStatus?.adminConfigured)
      : Boolean(authStatus?.technicianConfigured);

  const checkRegistrationStatus = useCallback(
    async (
      rawIdentifier: string,
      options?: {
        force?: boolean;
        autoOpenSetupIfApproved?: boolean;
        isMountAutoCheck?: boolean;
      }
    ): Promise<UserRegistrationRecord | null> => {
      const clean = rawIdentifier.trim();
      if (clean.length < 4) {
        if (!options?.isMountAutoCheck) {
          setStatusRecord(null);
          setHasSearchedNotFound(false);
        }
        return null;
      }

      if (!options?.force && lastCheckedIdRef.current === clean) {
        return statusRecord;
      }
      lastCheckedIdRef.current = clean;
      setIsCheckingStatus(true);

      try {
        const res = await fetch('/api/auth/registration-status', {
          method: 'POST',
          credentials: 'same-origin',
          headers: {
            'Content-Type': 'application/json',
            'X-Requested-With': 'LGMasterClub',
          },
          body: JSON.stringify({ identifier: clean }),
        });
        if (!res.ok) return null;

        const data = (await res.json()) as {
          found?: boolean;
          record?: UserRegistrationRecord;
        };

        if (!data.found || !data.record) {
          setStatusRecord(null);
          setHasSearchedNotFound(true);
          return null;
        }

        const rec = data.record;
        setStatusRecord(rec);
        setHasSearchedNotFound(false);

        if (rec.status === 'approved' && !rec.passwordSet) {
          writePendingRegIdentifier(rec.phone || rec.email || clean);
          if (options?.autoOpenSetupIfApproved !== false) {
            setIsPasswordSetupView(true);
            setErrorMessage(null);
          }
          if (options?.isMountAutoCheck) {
            setTechIdentifier(rec.phone || rec.telegramUsername || clean);
          }
        } else if (rec.status === 'pending') {
          writePendingRegIdentifier(rec.phone || rec.email || clean);
          if (options?.isMountAutoCheck) {
            setTechIdentifier(rec.phone || clean);
          }
        } else if (rec.status === 'rejected') {
          if (options?.isMountAutoCheck) {
            writePendingRegIdentifier(null);
          }
        } else if (rec.status === 'active' || rec.passwordSet) {
          if (options?.isMountAutoCheck) {
            writePendingRegIdentifier(null);
            setTechIdentifier(rec.phone || rec.telegramUsername || clean);
          }
        }

        return rec;
      } catch {
        return null;
      } finally {
        setIsCheckingStatus(false);
      }
    },
    [statusRecord]
  );

  // On mount, check any in-progress registration identifier from current browser tab session
  useEffect(() => {
    const savedId = readPendingRegIdentifier().trim();
    if (savedId.length < 4) return;

    let mounted = true;
    void fetch('/api/auth/registration-status', {
      method: 'POST',
      credentials: 'same-origin',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'LGMasterClub',
      },
      body: JSON.stringify({ identifier: savedId }),
    })
      .then(async (res) => {
        if (!res.ok) return null;
        return (await res.json()) as {
          found?: boolean;
          record?: UserRegistrationRecord;
        };
      })
      .then((data) => {
        if (!mounted || !data?.found || !data.record) return;
        const rec = data.record;
        lastCheckedIdRef.current = savedId;
        setStatusRecord(rec);
        setHasSearchedNotFound(false);

        if (rec.status === 'approved' && !rec.passwordSet) {
          writePendingRegIdentifier(rec.phone || rec.email || savedId);
          setTechIdentifier(rec.phone || rec.telegramUsername || savedId);
          setIsPasswordSetupView(true);
          setErrorMessage(null);
        } else if (rec.status === 'pending') {
          writePendingRegIdentifier(rec.phone || rec.email || savedId);
          setTechIdentifier(rec.phone || savedId);
        } else if (rec.status === 'rejected') {
          writePendingRegIdentifier(null);
        } else if (rec.status === 'active' || rec.passwordSet) {
          writePendingRegIdentifier(null);
          setTechIdentifier(rec.phone || rec.telegramUsername || savedId);
        }
      })
      .catch(() => {
        // Silent background check failure
      });

    return () => {
      mounted = false;
    };
  }, []);

  // Debounced background status check as technician types Phone / Username
  useEffect(() => {
    if (roleTab !== 'technician' || techTabMode !== 'signin') return;
    const clean = techIdentifier.trim();
    if (clean.length < 4) return;

    const timer = window.setTimeout(() => {
      void checkRegistrationStatus(clean, {
        autoOpenSetupIfApproved: true,
      });
    }, 450);

    return () => window.clearTimeout(timer);
  }, [roleTab, techTabMode, techIdentifier, checkRegistrationStatus]);

  // Realtime auto-refresh while waiting on a pending account
  const pendingRecordId =
    statusRecord?.status === 'pending' ? statusRecord.id : null;
  const pendingRefreshTarget =
    statusRecord?.status === 'pending'
      ? statusRecord.phone || statusRecord.email || statusRecord.id
      : '';

  useEffect(() => {
    if (!supabase || !pendingRecordId || !pendingRefreshTarget) return;

    const channel = supabase
      .channel(`login-pending-approval-${pendingRecordId}`)
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'user_registrations' },
        () => {
          void checkRegistrationStatus(pendingRefreshTarget, {
            force: true,
            autoOpenSetupIfApproved: isPasswordSetupView,
          });
        }
      )
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'technicians' },
        () => {
          void checkRegistrationStatus(pendingRefreshTarget, {
            force: true,
            autoOpenSetupIfApproved: isPasswordSetupView,
          });
        }
      )
      .subscribe();

    return () => {
      void supabase?.removeChannel(channel);
    };
  }, [
    pendingRecordId,
    pendingRefreshTarget,
    isPasswordSetupView,
    checkRegistrationStatus,
  ]);

  const handleTechTabSwitch = (nextMode: TechnicianTabMode) => {
    setTechTabMode(nextMode);
    setErrorMessage(null);
    setSuccessMessage(null);
    setShowSetupForm(false);
    if (nextMode === 'signin') {
      setIsPasswordSetupView(false);
    }
  };

  const handleRoleSwitch = (nextRole: AuthRole) => {
    setRoleTab(nextRole);
    setErrorMessage(null);
    setSuccessMessage(null);
    setShowSetupForm(false);
  };

  const handleOpenPasswordSetup = () => {
    setErrorMessage(null);
    setSuccessMessage(null);
    setNewPassword('');
    setConfirmPassword('');
    setIsPasswordSetupView(true);

    const clean = techIdentifier.trim();
    if (clean.length >= 4) {
      void checkRegistrationStatus(clean, {
        force: true,
        autoOpenSetupIfApproved: true,
      });
    }
  };

  const handleStandardSignInSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setSuccessMessage(null);

    if (roleTab === 'admin') {
      if (!adminEmail.trim() || !adminPassword.trim()) {
        setErrorMessage(
          'សូមបញ្ចូលអ៊ីមែល/ឈ្មោះអ្នកគ្រប់គ្រង និង ពាក្យសម្ងាត់។'
        );
        return;
      }

      setIsSubmitting(true);
      const outcome = await onAdminSubmit(adminEmail, adminPassword);
      setIsSubmitting(false);

      if (outcome.error) {
        setErrorMessage(outcome.error);
        if (outcome.setupRequired) {
          setShowSetupForm(true);
        }
      }
      return;
    }

    const cleanId = techIdentifier.trim();
    if (!cleanId) {
      setErrorMessage('សូមបញ្ចូលលេខទូរស័ព្ទ ឬ ឈ្មោះគណនី។');
      return;
    }

    if (!techPassword.trim()) {
      const checked = await checkRegistrationStatus(cleanId, {
        force: true,
        autoOpenSetupIfApproved: true,
      });
      if (checked?.status === 'approved' && !checked.passwordSet) {
        return;
      }
      setErrorMessage('សូមបញ្ចូលពាក្យសម្ងាត់របស់អ្នក។');
      return;
    }

    setIsSubmitting(true);
    const outcome = await onTechnicianSubmit(techIdentifier, techPassword);
    setIsSubmitting(false);

    if (outcome.error) {
      if (outcome.approvalStatus === 'approved' && outcome.canSetPassword) {
        setIsPasswordSetupView(true);
        setErrorMessage(null);
        await checkRegistrationStatus(cleanId, {
          force: true,
          autoOpenSetupIfApproved: true,
        });
        return;
      }
      setErrorMessage(outcome.error);
      if (outcome.setupRequired) {
        setShowSetupForm(true);
      }
    } else {
      writePendingRegIdentifier(null);
    }
  };

  const handleInitialPasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setSuccessMessage(null);

    const cleanId = techIdentifier.trim();
    if (!cleanId) {
      setErrorMessage('សូមបញ្ចូលលេខទូរស័ព្ទ ឬ ឈ្មោះគណនី។');
      return;
    }

    if (
      !statusRecord ||
      statusRecord.status !== 'approved' ||
      statusRecord.passwordSet
    ) {
      setErrorMessage('គណនី មិនត្រូវបានអនុម័តនៅឡើយទេ');
      return;
    }

    if (newPassword.length < 8) {
      setErrorMessage('ពាក្យសម្ងាត់ត្រូវមានយ៉ាងតិច ៨ តួអក្សរ។');
      return;
    }

    if (newPassword !== confirmPassword) {
      setErrorMessage('ពាក្យសម្ងាត់បញ្ជាក់មិនត្រូវគ្នាទេ។');
      return;
    }

    const setupIdentifier =
      statusRecord.phone ||
      statusRecord.email ||
      statusRecord.telegramUsername ||
      cleanId;

    setIsSettingPassword(true);
    try {
      const res = await fetch('/api/auth/set-password', {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'LGMasterClub',
        },
        body: JSON.stringify({
          identifier: setupIdentifier,
          email: statusRecord.email,
          password: newPassword,
          telegramId: getTelegramUserId() ?? undefined,
        }),
      });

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
        setErrorMessage(`ម៉ាស៊ីនមេបានត្រឡប់ទិន្នន័យមិនត្រឹមត្រូវ (HTTP ${res.status}).`);
        return;
      }

      if (!res.ok || !data.success || !data.session) {
        setErrorMessage(
          data.error ?? `មិនអាចបង្កើតពាក្យសម្ងាត់បានទេ (HTTP ${res.status}).`
        );
        return;
      }

      writePendingRegIdentifier(null);
      setNewPassword('');
      setConfirmPassword('');
      onRegistrationAuthSuccess?.(data.session, data.token);
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? `មិនអាចភ្ជាប់ទៅម៉ាស៊ីនមេបានទេ (${err.message}).`
          : 'មិនអាចភ្ជាប់ទៅម៉ាស៊ីនមេបានទេ។'
      );
    } finally {
      setIsSettingPassword(false);
    }
  };

  const handleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setSuccessMessage(null);

    const cleanName = regFullName.trim();
    const cleanPhone = regPhone.trim();
    const cleanLocation = regShopLocation.trim();
    const cleanUsername = regUsername.trim().replace(/^@/, '');
    const cleanEmail = regEmail.trim().toLowerCase();

    if (cleanName.length < 2) {
      setErrorMessage('សូមបញ្ចូលឈ្មោះពេញរបស់អ្នក (Full Name is required).');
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
        'សូមបញ្ចូលហាង ឬ ទីតាំងរបស់អ្នក (Shop / Location is required).'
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
        setErrorMessage(`ម៉ាស៊ីនមេបានត្រឡប់ទិន្នន័យមិនត្រឹមត្រូវ (HTTP ${res.status}).`);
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
      lastCheckedIdRef.current = preferredId;

      setStatusRecord(data.record);
      setHasSearchedNotFound(false);
      setTechIdentifier(preferredId);
      setNewPassword('');
      setConfirmPassword('');
      setRegFullName('');
      setRegPhone('');
      setRegShopLocation('');
      setRegUsername('');
      setRegEmail('');
      setShowOptionalFields(false);
      setTechTabMode('signin');
      setIsPasswordSetupView(true);
      setSuccessMessage(
        'ការចុះឈ្មោះបានជោគជ័យ! សូមរង់ចាំ Admin អនុម័តគណនីរបស់អ្នក។'
      );
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? `មិនអាចភ្ជាប់ទៅម៉ាស៊ីនមេបានទេ (${err.message}).`
          : 'មិនអាចភ្ជាប់ទៅម៉ាស៊ីនមេបានទេ។'
      );
    } finally {
      setIsRegistering(false);
    }
  };

  const handleServerSetupSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setSuccessMessage(null);

    if (setupPassword.trim().length < 8) {
      setErrorMessage('ពាក្យសម្ងាត់ត្រូវមានយ៉ាងតិច ៨ តួអក្សរ។');
      return;
    }
    if (setupPassword !== setupConfirmPassword) {
      setErrorMessage('ពាក្យសម្ងាត់បញ្ជាក់មិនត្រូវគ្នាទេ។');
      return;
    }

    setIsSavingSetup(true);
    const result = await onClaimInitialPassword({
      role: roleTab,
      adminEmail: roleTab === 'admin' ? setupAdminEmail : undefined,
      password: setupPassword,
    });
    setIsSavingSetup(false);

    if (!result.success) {
      setErrorMessage(
        result.error ?? 'មិនអាចកំណត់ពាក្យសម្ងាត់ដំបូងបានទេ។'
      );
      return;
    }

    if (roleTab === 'admin') {
      setAdminEmail(setupAdminEmail.trim());
    }
    setSetupPassword('');
    setSetupConfirmPassword('');
    setShowSetupForm(false);
    setSuccessMessage('បានកំណត់ពាក្យសម្ងាត់ដោយជោគជ័យ! សូមចូលប្រើប្រាស់ខាងលើ។');
  };

  const isApprovedForPasswordSetup =
    statusRecord?.status === 'approved' && !statusRecord.passwordSet;
  const isPasswordAlreadySet =
    Boolean(statusRecord) &&
    (statusRecord?.status === 'active' ||
      (statusRecord?.status === 'approved' && statusRecord?.passwordSet));

  const canSubmitInitialPassword =
    isApprovedForPasswordSetup &&
    newPassword.length >= 8 &&
    newPassword === confirmPassword &&
    !isSettingPassword;

  return (
    <div className="min-h-screen bg-[#eef3f7] text-slate-900 flex flex-col items-center justify-center px-4 py-8 pb-16 relative">
      <div className="w-full max-w-[440px] space-y-5">
        {/* Centered Brand Header */}
        <div className="text-center space-y-3">
          <div className="inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-[#2b5278] shadow-md shadow-[#2b5278]/20">
            <Wrench className="w-7 h-7 text-white" strokeWidth={2.2} />
          </div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight text-balance">
            LG Master Installation Club
          </h1>
        </div>

        {/* Main Auth Card */}
        <div className="rounded-3xl bg-white border border-[#7db2d6] p-5 sm:p-6 shadow-xl shadow-[#2b5278]/10 space-y-5">
          {roleTab === 'technician' ? (
            <>
              {/* Two Mode Toggle Tabs */}
              <div
                role="tablist"
                aria-label="Authentication mode"
                className="grid grid-cols-2 gap-2.5"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={techTabMode === 'signin'}
                  onClick={() => handleTechTabSwitch('signin')}
                  onDoubleClick={() => scrollMainViewToTop()}
                  className={`touch-manipulation min-h-[44px] px-3 py-2.5 rounded-xl text-xs sm:text-[13px] font-bold flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
                    techTabMode === 'signin'
                      ? 'bg-[#2b5278] text-white border border-[#2b5278] shadow-xs'
                      : 'bg-[#e8f1f8] text-[#1e293b] border border-[#b8d4e8] hover:bg-[#dceaf5]'
                  }`}
                >
                  <Lock className="w-3.5 h-3.5 shrink-0" />
                  <span>ចូលប្រើ</span>
                </button>

                <button
                  type="button"
                  role="tab"
                  aria-selected={techTabMode === 'register'}
                  onClick={() => handleTechTabSwitch('register')}
                  onDoubleClick={() => scrollMainViewToTop()}
                  className={`touch-manipulation min-h-[44px] px-3 py-2.5 rounded-xl text-xs sm:text-[13px] font-bold flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
                    techTabMode === 'register'
                      ? 'bg-[#2b5278] text-white border border-[#2b5278] shadow-xs'
                      : 'bg-[#e8f1f8] text-[#1e293b] border border-[#b8d4e8] hover:bg-[#dceaf5]'
                  }`}
                >
                  <UserPlus className="w-3.5 h-3.5 shrink-0" />
                  <span>បង្កើតគណនីថ្មី</span>
                </button>
              </div>

              {/* SIGN IN MODE ("ចូលប្រើ") */}
              {techTabMode === 'signin' && (
                <form
                  onSubmit={
                    isPasswordSetupView
                      ? handleInitialPasswordSubmit
                      : handleStandardSignInSubmit
                  }
                  className="space-y-4"
                  noValidate
                >
                  {/* Field 1: Phone / Username */}
                  <div className="space-y-1.5">
                    <label
                      htmlFor="tech-id-input"
                      className="block text-xs font-semibold text-slate-700"
                    >
                      លេខទូរស័ព្ទ ឬ ឈ្មោះគណនី (Phone / Username)
                    </label>
                    <div className="relative">
                      <Phone className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[#2b5278]/65" />
                      <input
                        id="tech-id-input"
                        type="text"
                        value={techIdentifier}
                        onChange={(e) => {
                          const val = e.target.value;
                          setTechIdentifier(val);
                          setErrorMessage(null);
                          if (val.trim() !== lastCheckedIdRef.current) {
                            lastCheckedIdRef.current = '';
                            setStatusRecord(null);
                            setHasSearchedNotFound(false);
                          }
                        }}
                        onBlur={() =>
                          void checkRegistrationStatus(techIdentifier, {
                            autoOpenSetupIfApproved: true,
                          })
                        }
                        placeholder="012 345 678 ឬ Dara Aircon"
                        autoComplete="username"
                        required
                        className={`${inputBaseClass} pl-10 pr-3.5`}
                      />
                    </div>
                  </div>

                  {/* Status Banner for Pending / Rejected / Approved / Checking */}
                  {isCheckingStatus && techIdentifier.trim().length >= 4 && (
                    <div
                      role="status"
                      className="flex items-center gap-2 rounded-xl bg-[#e8f1f8] border border-[#b8d4e8] px-3.5 py-2.5 text-xs font-medium text-[#1e293b]"
                    >
                      <Loader2 className="w-4 h-4 text-[#2b5278] animate-spin shrink-0" />
                      <span>កំពុងពិនិត្យស្ថានភាពគណនី...</span>
                    </div>
                  )}

                  {!isCheckingStatus && isApprovedForPasswordSetup && (
                    <div
                      role="status"
                      className="flex items-center gap-2 rounded-xl bg-emerald-50 border border-emerald-200 px-3.5 py-2.5 text-xs font-bold text-emerald-800"
                    >
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                      <span>គណនីត្រូវបានអនុម័ត!</span>
                    </div>
                  )}

                  {!isCheckingStatus && statusRecord?.status === 'pending' && (
                    <div
                      role="status"
                      className="flex items-center gap-2 rounded-xl bg-amber-50 border border-amber-200 px-3.5 py-2.5 text-xs font-bold text-amber-800"
                    >
                      <Clock className="w-4 h-4 text-amber-700 shrink-0" />
                      <span>គណនី មិនត្រូវបានអនុម័តនៅឡើយទេ</span>
                    </div>
                  )}

                  {!isCheckingStatus && statusRecord?.status === 'rejected' && (
                    <div
                      role="alert"
                      className="flex items-start gap-2 rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs font-bold text-rose-800"
                    >
                      <XCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                      <div className="space-y-0.5">
                        <p>គណនីត្រូវបានបដិសេធ</p>
                        {statusRecord.rejectionReason && (
                          <p className="text-[11px] font-normal text-rose-700">
                            {statusRecord.rejectionReason}
                          </p>
                        )}
                      </div>
                    </div>
                  )}

                  {isPasswordSetupView &&
                    !isCheckingStatus &&
                    isPasswordAlreadySet && (
                      <div
                        role="status"
                        className="flex items-center justify-between gap-2 rounded-xl bg-emerald-50 border border-emerald-200 px-3.5 py-2.5 text-xs font-semibold text-emerald-800"
                      >
                        <div className="flex items-center gap-2">
                          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                          <span>គណនីនេះមានពាក្យសម្ងាត់រួចហើយ</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setIsPasswordSetupView(false);
                            setErrorMessage(null);
                          }}
                          className="text-[#2b5278] font-bold underline underline-offset-2 shrink-0"
                        >
                          ចូលប្រើ
                        </button>
                      </div>
                    )}

                  {isPasswordSetupView &&
                    !isCheckingStatus &&
                    !statusRecord &&
                    hasSearchedNotFound &&
                    techIdentifier.trim().length >= 4 && (
                      <div
                        role="alert"
                        className="flex items-center gap-2 rounded-xl bg-amber-50 border border-amber-200 px-3.5 py-2.5 text-xs font-bold text-amber-800"
                      >
                        <AlertCircle className="w-4 h-4 text-amber-700 shrink-0" />
                        <span>គណនី មិនត្រូវបានអនុម័តនៅឡើយទេ</span>
                      </div>
                    )}

                  {/* Password Input(s) */}
                  {!isPasswordSetupView ? (
                    <div className="space-y-1.5">
                      <label
                        htmlFor="tech-pwd-input"
                        className="block text-xs font-semibold text-slate-700"
                      >
                        ពាក្យសម្ងាត់
                      </label>
                      <div className="relative">
                        <Lock className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[#2b5278]/65" />
                        <input
                          id="tech-pwd-input"
                          type={showTechPassword ? 'text' : 'password'}
                          value={techPassword}
                          onChange={(e) => setTechPassword(e.target.value)}
                          placeholder="................................"
                          autoComplete="current-password"
                          required
                          className={`${inputBaseClass} pl-10 pr-12`}
                        />
                        <button
                          type="button"
                          onClick={() => setShowTechPassword((prev) => !prev)}
                          onDoubleClick={() => scrollMainViewToTop()}
                          aria-label={
                            showTechPassword ? 'Hide password' : 'Show password'
                          }
                          className="touch-manipulation absolute right-1 top-1/2 -translate-y-1/2 min-h-[44px] min-w-[44px] flex items-center justify-center text-slate-500 hover:text-[#2b5278] transition-colors"
                        >
                          {showTechPassword ? (
                            <EyeOff className="w-4 h-4" />
                          ) : (
                            <Eye className="w-4 h-4" />
                          )}
                        </button>
                      </div>
                    </div>
                  ) : (
                    <>
                      <div className="space-y-1.5">
                        <label
                          htmlFor="setup-new-password"
                          className="block text-xs font-semibold text-slate-700"
                        >
                          បង្កើតពាក្យសម្ងាត់
                        </label>
                        <div className="relative">
                          <Lock className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[#2b5278]/65" />
                          <input
                            id="setup-new-password"
                            type={showNewPassword ? 'text' : 'password'}
                            value={newPassword}
                            onChange={(e) => setNewPassword(e.target.value)}
                            placeholder="................................"
                            autoComplete="new-password"
                            disabled={!isApprovedForPasswordSetup}
                            required
                            className={`${inputBaseClass} pl-10 pr-12 disabled:opacity-60 disabled:cursor-not-allowed`}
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
                      </div>

                      <div className="space-y-1.5">
                        <label
                          htmlFor="setup-confirm-password"
                          className="block text-xs font-semibold text-slate-700"
                        >
                          បញ្ជាក់ពាក្យសម្ងាត់
                        </label>
                        <div className="relative">
                          <Lock className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[#2b5278]/65" />
                          <input
                            id="setup-confirm-password"
                            type={showConfirmPassword ? 'text' : 'password'}
                            value={confirmPassword}
                            onChange={(e) => setConfirmPassword(e.target.value)}
                            placeholder="................................"
                            autoComplete="new-password"
                            disabled={!isApprovedForPasswordSetup}
                            required
                            className={`${inputBaseClass} pl-10 pr-12 disabled:opacity-60 disabled:cursor-not-allowed`}
                          />
                          <button
                            type="button"
                            onClick={() =>
                              setShowConfirmPassword((prev) => !prev)
                            }
                            onDoubleClick={() => scrollMainViewToTop()}
                            aria-label={
                              showConfirmPassword
                                ? 'Hide password'
                                : 'Show password'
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
                    </>
                  )}

                  {errorMessage && (
                    <div
                      role="alert"
                      className="flex items-start gap-2 rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs text-rose-800"
                    >
                      <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                      <span className="leading-relaxed">{errorMessage}</span>
                    </div>
                  )}

                  {successMessage && (
                    <div
                      role="status"
                      className="flex items-start gap-2 rounded-xl bg-emerald-50 border border-emerald-200 px-3.5 py-2.5 text-xs text-emerald-800"
                    >
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                      <span className="leading-relaxed">{successMessage}</span>
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={
                      isPasswordSetupView
                        ? !canSubmitInitialPassword
                        : isSubmitting
                    }
                    onDoubleClick={() => scrollMainViewToTop()}
                    className="touch-manipulation w-full min-h-[48px] px-4 py-3 rounded-xl bg-[#2b5278] hover:bg-[#224261] active:scale-[0.98] transition-all text-white text-sm font-bold shadow-md shadow-[#2b5278]/20 disabled:opacity-45 disabled:cursor-not-allowed"
                  >
                    {isPasswordSetupView
                      ? isSettingPassword
                        ? 'កំពុងកំណត់ពាក្យសម្ងាត់...'
                        : 'ចូលប្រើ'
                      : isSubmitting
                        ? 'កំពុងផ្ទៀងផ្ទាត់...'
                        : 'ចូលប្រើ'}
                  </button>

                  <div className="flex justify-end pt-0.5">
                    {!isPasswordSetupView ? (
                      <button
                        type="button"
                        onClick={handleOpenPasswordSetup}
                        onDoubleClick={() => scrollMainViewToTop()}
                        className="touch-manipulation text-xs font-semibold text-[#2b5278] hover:text-[#1e3a5f] hover:underline underline-offset-2 transition-colors"
                      >
                        មិនទាន់មានពាក្យសម្ងាត់?
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setIsPasswordSetupView(false);
                          setErrorMessage(null);
                          setSuccessMessage(null);
                        }}
                        onDoubleClick={() => scrollMainViewToTop()}
                        className="touch-manipulation text-xs font-semibold text-[#2b5278] hover:text-[#1e3a5f] hover:underline underline-offset-2 transition-colors"
                      >
                        មានពាក្យសម្ងាត់រួចហើយ? ចូលប្រើ
                      </button>
                    )}
                  </div>
                </form>
              )}

              {/* CREATE NEW ACCOUNT MODE ("បង្កើតគណនីថ្មី") */}
              {techTabMode === 'register' && (
                <form
                  onSubmit={handleRegisterSubmit}
                  className="space-y-3.5"
                  noValidate
                >
                  <div className="space-y-1.5">
                    <label
                      htmlFor="reg-fullname"
                      className="block text-xs font-semibold text-slate-700"
                    >
                      ឈ្មោះពេញ (Full Name) *
                    </label>
                    <div className="relative">
                      <User className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[#2b5278]/65" />
                      <input
                        id="reg-fullname"
                        type="text"
                        value={regFullName}
                        onChange={(e) => setRegFullName(e.target.value)}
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
                      <Phone className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[#2b5278]/65" />
                      <input
                        id="reg-phone"
                        type="tel"
                        value={regPhone}
                        onChange={(e) => setRegPhone(e.target.value)}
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
                      <Building2 className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[#2b5278]/65" />
                      <input
                        id="reg-location"
                        type="text"
                        value={regShopLocation}
                        onChange={(e) => setRegShopLocation(e.target.value)}
                        placeholder="ឧ. ហាង សុខា ម៉ាស៊ីនត្រជាក់ · ភ្នំពេញ"
                        required
                        className={`${inputBaseClass} pl-10 pr-3.5`}
                      />
                    </div>
                  </div>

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
                            htmlFor="reg-username"
                            className="block text-xs font-semibold text-slate-700"
                          >
                            ឈ្មោះគណនី / Username (Optional)
                          </label>
                          <div className="relative">
                            <AtSign className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[#2b5278]/65" />
                            <input
                              id="reg-username"
                              type="text"
                              value={regUsername}
                              onChange={(e) => setRegUsername(e.target.value)}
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
                            <Mail className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[#2b5278]/65" />
                            <input
                              id="reg-email"
                              type="email"
                              value={regEmail}
                              onChange={(e) => setRegEmail(e.target.value)}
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

                  {errorMessage && (
                    <div
                      role="alert"
                      className="flex items-start gap-2 rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs text-rose-800"
                    >
                      <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                      <span className="leading-relaxed">{errorMessage}</span>
                    </div>
                  )}

                  {successMessage && (
                    <div
                      role="status"
                      className="flex items-start gap-2 rounded-xl bg-emerald-50 border border-emerald-200 px-3.5 py-2.5 text-xs text-emerald-800"
                    >
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                      <span className="leading-relaxed">{successMessage}</span>
                    </div>
                  )}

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
            </>
          ) : (
            /* ADMIN LOGIN VIEW */
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-3">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-[#2b5278] shrink-0" />
                  <h2 className="text-sm font-bold text-slate-900">
                    ចូលប្រើជាអ្នកគ្រប់គ្រង (Admin Login)
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => handleRoleSwitch('technician')}
                  onDoubleClick={() => scrollMainViewToTop()}
                  className="touch-manipulation inline-flex items-center gap-1 text-xs font-semibold text-[#2b5278] hover:text-[#1e3a5f]"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>ត្រឡប់ក្រោយ</span>
                </button>
              </div>

              <form
                onSubmit={handleStandardSignInSubmit}
                className="space-y-4"
                noValidate
              >
                <div className="space-y-1.5">
                  <label
                    htmlFor="admin-email-input"
                    className="block text-xs font-semibold text-slate-700"
                  >
                    អ៊ីមែល ឬ ឈ្មោះអ្នកគ្រប់គ្រង (Email / Username)
                  </label>
                  <div className="relative">
                    <Mail className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[#2b5278]/65" />
                    <input
                      id="admin-email-input"
                      type="text"
                      value={adminEmail}
                      onChange={(e) => setAdminEmail(e.target.value)}
                      placeholder="e.g.kai@deo.com"
                      autoComplete="username"
                      required
                      className={`${inputBaseClass} pl-10 pr-3.5`}
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="admin-pwd-input"
                    className="block text-xs font-semibold text-slate-700"
                  >
                    ពាក្យសម្ងាត់
                  </label>
                  <div className="relative">
                    <Lock className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[#2b5278]/65" />
                    <input
                      id="admin-pwd-input"
                      type={showAdminPassword ? 'text' : 'password'}
                      value={adminPassword}
                      onChange={(e) => setAdminPassword(e.target.value)}
                      placeholder="................................"
                      autoComplete="current-password"
                      required
                      className={`${inputBaseClass} pl-10 pr-12`}
                    />
                    <button
                      type="button"
                      onClick={() => setShowAdminPassword((prev) => !prev)}
                      onDoubleClick={() => scrollMainViewToTop()}
                      aria-label={
                        showAdminPassword ? 'Hide password' : 'Show password'
                      }
                      className="touch-manipulation absolute right-1 top-1/2 -translate-y-1/2 min-h-[44px] min-w-[44px] flex items-center justify-center text-slate-500 hover:text-[#2b5278] transition-colors"
                    >
                      {showAdminPassword ? (
                        <EyeOff className="w-4 h-4" />
                      ) : (
                        <Eye className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                </div>

                {errorMessage && (
                  <div
                    role="alert"
                    className="flex items-start gap-2 rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs text-rose-800"
                  >
                    <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                    <span className="leading-relaxed">{errorMessage}</span>
                  </div>
                )}

                {successMessage && (
                  <div
                    role="status"
                    className="flex items-start gap-2 rounded-xl bg-emerald-50 border border-emerald-200 px-3.5 py-2.5 text-xs text-emerald-800"
                  >
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                    <span className="leading-relaxed">{successMessage}</span>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={isSubmitting}
                  onDoubleClick={() => scrollMainViewToTop()}
                  className="touch-manipulation w-full min-h-[48px] px-4 py-3 rounded-xl bg-[#2b5278] hover:bg-[#224261] active:scale-[0.98] transition-all text-white text-sm font-bold shadow-md shadow-[#2b5278]/20 disabled:opacity-60"
                >
                  {isSubmitting ? 'កំពុងផ្ទៀងផ្ទាត់...' : 'ចូលប្រើ'}
                </button>
              </form>
            </div>
          )}

          {/* First-Run Server Passcode Setup (only when server passcodes are not yet configured) */}
          {authStatus && !isCurrentRoleConfigured && showSetupForm && (
            <form
              onSubmit={handleServerSetupSubmit}
              className="pt-4 border-t border-slate-200 space-y-3"
            >
              <div className="flex items-center gap-2 text-xs font-semibold text-[#2b5278]">
                <KeyRound className="w-4 h-4 shrink-0 text-[#2b5278]" />
                <span>
                  {roleTab === 'admin'
                    ? 'កំណត់ពាក្យសម្ងាត់អ្នកគ្រប់គ្រងដំបូង (First-Time Admin Password Setup)'
                    : 'កំណត់ពាក្យសម្ងាត់ជាងដំបូង (First-Time Technician Password Setup)'}
                </span>
              </div>

              {roleTab === 'admin' && (
                <div className="space-y-1">
                  <label
                    htmlFor="setup-admin-email"
                    className="block text-[11px] font-medium text-slate-700"
                  >
                    អ៊ីមែលអ្នកគ្រប់គ្រង (Admin Email)
                  </label>
                  <input
                    id="setup-admin-email"
                    type="email"
                    value={setupAdminEmail}
                    onChange={(e) => setSetupAdminEmail(e.target.value)}
                    required
                    className="w-full min-h-[44px] rounded-xl bg-slate-50 border border-slate-200 text-slate-900 focus:bg-white focus:border-[#2b5278] focus:outline-none focus:ring-2 focus:ring-[#2b5278]/15 px-3.5 text-xs"
                  />
                </div>
              )}

              <div className="space-y-1">
                <label
                  htmlFor="setup-password"
                  className="block text-[11px] font-medium text-slate-700"
                >
                  ពាក្យសម្ងាត់ថ្មី (New Password, min 8 chars)
                </label>
                <input
                  id="setup-password"
                  type="password"
                  value={setupPassword}
                  onChange={(e) => setSetupPassword(e.target.value)}
                  placeholder="................................"
                  minLength={8}
                  required
                  className="w-full min-h-[44px] rounded-xl bg-slate-50 border border-slate-200 text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-[#2b5278] focus:outline-none focus:ring-2 focus:ring-[#2b5278]/15 px-3.5 text-xs"
                />
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="setup-confirm-password"
                  className="block text-[11px] font-medium text-slate-700"
                >
                  បញ្ជាក់ពាក្យសម្ងាត់ (Confirm Password)
                </label>
                <input
                  id="setup-confirm-password"
                  type="password"
                  value={setupConfirmPassword}
                  onChange={(e) => setSetupConfirmPassword(e.target.value)}
                  placeholder="................................"
                  minLength={8}
                  required
                  className="w-full min-h-[44px] rounded-xl bg-slate-50 border border-slate-200 text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-[#2b5278] focus:outline-none focus:ring-2 focus:ring-[#2b5278]/15 px-3.5 text-xs"
                />
              </div>

              <button
                type="submit"
                disabled={isSavingSetup}
                onDoubleClick={() => scrollMainViewToTop()}
                className="touch-manipulation w-full min-h-[44px] px-3 py-2 rounded-xl bg-[#2b5278] hover:bg-[#224261] text-xs font-bold text-white transition-colors disabled:opacity-60"
              >
                {isSavingSetup
                  ? 'កំពុងរក្សាទុក...'
                  : 'រក្សាទុកពាក្យសម្ងាត់ដំបូង (Save Initial Password)'}
              </button>
            </form>
          )}
        </div>
      </div>

      {/* Subtle Bottom-Right Admin Trigger */}
      <button
        type="button"
        onClick={() =>
          handleRoleSwitch(roleTab === 'admin' ? 'technician' : 'admin')
        }
        onDoubleClick={() => scrollMainViewToTop()}
        aria-label={
          roleTab === 'admin'
            ? 'Back to Technician Sign In'
            : 'Open Admin Login'
        }
        className="touch-manipulation fixed bottom-4 right-4 z-20 px-3 py-1.5 rounded-xl bg-white/85 hover:bg-white border border-[#b8d4e8] text-xs font-semibold text-slate-600 hover:text-[#2b5278] shadow-xs inline-flex items-center gap-1.5 transition-colors"
      >
        <ShieldCheck className="w-3.5 h-3.5 text-[#2b5278]" />
        <span>{roleTab === 'admin' ? 'Technician' : 'Admin'}</span>
      </button>
    </div>
  );
}
