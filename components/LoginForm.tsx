'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Mail,
  Phone,
  ShieldCheck,
  UserPlus,
  Wrench,
} from 'lucide-react';
import RegisterAndSetPassword, {
  readPendingRegIdentifier,
  writePendingRegIdentifier,
} from '@/components/RegisterAndSetPassword';
import { scrollMainViewToTop } from '@/lib/scrollUtils';
import type { MutationResult } from '@/lib/supabaseClient';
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

type TechnicianAuthMode = 'login' | 'register' | 'status';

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
  const [techAuthMode, setTechAuthMode] = useState<TechnicianAuthMode>('login');

  // Technician Login State
  const [techIdentifier, setTechIdentifier] = useState('');
  const [techPassword, setTechPassword] = useState('');
  const [loginLookupNotice, setLoginLookupNotice] = useState<{
    status: 'pending' | 'rejected';
    message: string;
  } | null>(null);

  // Registration & Direct Password Creation handoff state
  const [regInitialIdentifier, setRegInitialIdentifier] = useState('');
  const [regInitialRecord, setRegInitialRecord] =
    useState<UserRegistrationRecord | null>(null);
  const [pendingSetupIdentifier, setPendingSetupIdentifier] = useState<
    string | null
  >(null);
  const [handoffVersion, setHandoffVersion] = useState(0);

  // Admin Login State
  const [adminEmail, setAdminEmail] = useState('');
  const [adminPassword, setAdminPassword] = useState('');

  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  // First-run password claim modal/section (shown ONLY if server env passcode is not yet set)
  const [showSetupForm, setShowSetupForm] = useState(false);
  const [setupAdminEmail, setSetupAdminEmail] = useState('admin@ggear.com.kh');
  const [setupPassword, setSetupPassword] = useState('');
  const [setupConfirmPassword, setSetupConfirmPassword] = useState('');
  const [isSavingSetup, setIsSavingSetup] = useState(false);

  const lastCheckedIdRef = useRef<string>('');

  const isCurrentRoleConfigured =
    roleTab === 'admin'
      ? Boolean(authStatus?.adminConfigured)
      : Boolean(authStatus?.technicianConfigured);

  const checkTechnicianIdentifierStatus = useCallback(
    async (rawId: string, isMountAutoCheck = false) => {
      const clean = rawId.trim();
      if (clean.length < 4) {
        if (!isMountAutoCheck) {
          setLoginLookupNotice(null);
        }
        return;
      }

      if (!isMountAutoCheck && lastCheckedIdRef.current === clean) {
        return;
      }
      lastCheckedIdRef.current = clean;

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
        if (!res.ok) return;

        const data = (await res.json()) as {
          found?: boolean;
          record?: UserRegistrationRecord;
        };

        if (!data.found || !data.record) {
          if (!isMountAutoCheck) {
            setLoginLookupNotice(null);
          }
          return;
        }

        const rec = data.record;

        if (rec.status === 'approved' && !rec.passwordSet) {
          // Automatically display the "Create Your Password" form directly inside the unified card
          setLoginLookupNotice(null);
          setErrorMessage(null);
          setRegInitialRecord(rec);
          setRegInitialIdentifier(rec.phone || rec.email || clean);
          setHandoffVersion((v) => v + 1);
          setTechAuthMode('status');
          return;
        }

        if (rec.status === 'pending') {
          if (isMountAutoCheck) {
            setTechIdentifier(rec.phone || clean);
          }
          setLoginLookupNotice({
            status: 'pending',
            message:
              'គណនីរបស់អ្នកកំពុងរង់ចាំ Admin អនុម័ត សូមរង់ចាំការអនុម័តជាមុនសិន មុនពេលកំណត់ពាក្យសម្ងាត់។',
          });
          return;
        }

        if (rec.status === 'rejected') {
          if (isMountAutoCheck) {
            writePendingRegIdentifier(null);
          }
          setLoginLookupNotice({
            status: 'rejected',
            message: rec.rejectionReason
              ? `គណនីរបស់អ្នកត្រូវបានបដិសេធដោយ Admin៖ ${rec.rejectionReason}`
              : 'គណនីរបស់អ្នកត្រូវបានបដិសេធដោយ Admin (Registration Rejected).',
          });
          return;
        }

        // Already approved & password set -> stay on standard Login screen
        if (rec.status === 'active' || rec.passwordSet) {
          if (isMountAutoCheck) {
            writePendingRegIdentifier(null);
            setTechIdentifier(rec.phone || rec.telegramUsername || clean);
          }
          setLoginLookupNotice(null);
        }
      } catch {
        // Silent background check failure
      }
    },
    []
  );

  // When an approved technician returns/opens the app after registering, check status automatically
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

        if (rec.status === 'approved' && !rec.passwordSet) {
          setLoginLookupNotice(null);
          setErrorMessage(null);
          setRegInitialRecord(rec);
          setRegInitialIdentifier(rec.phone || rec.email || savedId);
          setHandoffVersion((v) => v + 1);
          setTechAuthMode('status');
        } else if (rec.status === 'pending') {
          setTechIdentifier(rec.phone || savedId);
          setLoginLookupNotice({
            status: 'pending',
            message:
              'គណនីរបស់អ្នកកំពុងរង់ចាំ Admin អនុម័ត សូមរង់ចាំការអនុម័តជាមុនសិន មុនពេលកំណត់ពាក្យសម្ងាត់។',
          });
        } else if (rec.status === 'rejected') {
          writePendingRegIdentifier(null);
          setLoginLookupNotice({
            status: 'rejected',
            message: rec.rejectionReason
              ? `គណនីរបស់អ្នកត្រូវបានបដិសេធដោយ Admin៖ ${rec.rejectionReason}`
              : 'គណនីរបស់អ្នកត្រូវបានបដិសេធដោយ Admin (Registration Rejected).',
          });
        } else if (rec.status === 'active' || rec.passwordSet) {
          writePendingRegIdentifier(null);
          setTechIdentifier(rec.phone || rec.telegramUsername || savedId);
          setLoginLookupNotice(null);
        }
      })
      .catch(() => {
        // Silent background check failure
      });

    return () => {
      mounted = false;
    };
  }, []);

  // Debounced status check while typing Phone Number / Username on the Login screen
  useEffect(() => {
    if (roleTab !== 'technician' || techAuthMode !== 'login') return;
    const clean = techIdentifier.trim();
    if (clean.length < 4) return;

    const timer = window.setTimeout(() => {
      void checkTechnicianIdentifierStatus(clean, false);
    }, 550);

    return () => window.clearTimeout(timer);
  }, [
    roleTab,
    techAuthMode,
    techIdentifier,
    checkTechnicianIdentifierStatus,
  ]);

  const handleTabSwitch = (nextRole: AuthRole) => {
    setRoleTab(nextRole);
    setTechAuthMode('login');
    setErrorMessage(null);
    setSuccessMessage(null);
    setLoginLookupNotice(null);
    setPendingSetupIdentifier(null);
    setShowSetupForm(false);
    setShowPassword(false);
  };

  const handleTechModeSwitch = (
    mode: TechnicianAuthMode,
    prefillIdentifier?: string
  ) => {
    setTechAuthMode(mode);
    if (mode === 'register') {
      setRegInitialRecord(null);
      setRegInitialIdentifier('');
      setHandoffVersion((v) => v + 1);
    } else if (mode === 'status') {
      const candidate =
        prefillIdentifier?.trim() ||
        techIdentifier.trim() ||
        regInitialIdentifier.trim();
      if (candidate) {
        setRegInitialIdentifier(candidate);
      }
      if (prefillIdentifier) {
        setRegInitialRecord(null);
      }
      setHandoffVersion((v) => v + 1);
    }
    setErrorMessage(null);
    setSuccessMessage(null);
    setLoginLookupNotice(null);
    setPendingSetupIdentifier(null);
    setShowSetupForm(false);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setSuccessMessage(null);
    setPendingSetupIdentifier(null);

    if (roleTab === 'technician') {
      const cleanId = techIdentifier.trim();
      if (!cleanId) {
        setErrorMessage(
          'សូមបញ្ចូលលេខទូរស័ព្ទ ឬ ឈ្មោះគណនី (Phone/Username is required).'
        );
        return;
      }

      // If technician submits without typing password yet, check if they are approved & need password setup
      if (!techPassword.trim()) {
        await checkTechnicianIdentifierStatus(cleanId, false);
        if (!techPassword.trim()) {
          setErrorMessage(
            'សូមបញ្ចូលពាក្យសម្ងាត់របស់អ្នក (Password is required).'
          );
        }
        return;
      }
    } else {
      if (!adminEmail.trim() || !adminPassword.trim()) {
        setErrorMessage(
          'សូមបញ្ចូលអ៊ីមែល/ឈ្មោះអ្នកគ្រប់គ្រង និង ពាក្យសម្ងាត់ (Email/username and password are required).'
        );
        return;
      }
    }

    setIsSubmitting(true);

    const outcome =
      roleTab === 'technician'
        ? await onTechnicianSubmit(techIdentifier, techPassword)
        : await onAdminSubmit(adminEmail, adminPassword);

    setIsSubmitting(false);

    if (outcome.error) {
      if (outcome.approvalStatus === 'approved' && outcome.canSetPassword) {
        setPendingSetupIdentifier(outcome.email || techIdentifier.trim());
        setRegInitialRecord(null);
        setRegInitialIdentifier(techIdentifier.trim() || outcome.email || '');
        setHandoffVersion((v) => v + 1);
        setTechAuthMode('status');
        setErrorMessage(null);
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

  const handleSetupSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setSuccessMessage(null);

    if (setupPassword.trim().length < 8) {
      setErrorMessage(
        'ពាក្យសម្ងាត់ត្រូវមានយ៉ាងតិច ៨ តួអក្សរ (Password must be at least 8 characters).'
      );
      return;
    }

    if (setupPassword !== setupConfirmPassword) {
      setErrorMessage(
        'ពាក្យសម្ងាត់បញ្ជាក់មិនត្រូវគ្នាទេ (Passwords do not match).'
      );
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
        result.error ??
          'មិនអាចកំណត់ពាក្យសម្ងាត់ដំបូងបានទេ (Unable to save initial password).'
      );
      return;
    }

    if (roleTab === 'admin') {
      setAdminEmail(setupAdminEmail.trim());
    }
    setSetupPassword('');
    setSetupConfirmPassword('');
    setShowSetupForm(false);
    setSuccessMessage(
      'បានកំណត់ពាក្យសម្ងាត់ដោយជោគជ័យ! សូមបញ្ចូលព័ត៌មានខាងលើដើម្បីចូលប្រើប្រាស់ (Password configured — please sign in above).'
    );
  };

  const sectionHeading =
    roleTab === 'admin'
      ? 'ចូលប្រើជាអ្នកគ្រប់គ្រង (Admin Login)'
      : techAuthMode === 'register'
        ? 'ចុះឈ្មោះជាងថ្មី (Technician Registration)'
        : techAuthMode === 'status'
          ? 'ស្ថានភាព & បង្កើតពាក្យសម្ងាត់ (Status & Password)'
          : 'ចូលប្រើជាជាងបច្ចេកទេស (Technician Login)';

  const sectionDescription =
    roleTab === 'admin'
      ? 'គ្រប់គ្រងប្រូម៉ូសិន ម៉ូដែល រង្វាន់ វីដេអូបង្រៀន និងគណនីជាងទាំងអស់'
      : techAuthMode === 'register'
        ? 'បំពេញព័ត៌មានជាងរបស់អ្នក ដើម្បីដាក់ស្នើការអនុម័តពី Admin'
        : techAuthMode === 'status'
          ? 'ពិនិត្យស្ថានភាពចុះឈ្មោះ ឬ បង្កើតពាក្យសម្ងាត់ថ្មីបន្ទាប់ពីអនុម័ត'
          : 'ប្រើលេខទូរស័ព្ទ ឬ ឈ្មោះគណនី និងពាក្យសម្ងាត់ ដើម្បីចូលប្រើប្រាស់';

  return (
    <div className="min-h-screen bg-[#f4f7fa] text-slate-900 flex flex-col items-center justify-center px-4 py-6 sm:py-10">
      <div className="w-full max-w-[460px] space-y-5">
        {/* Brand Lockup */}
        <div className="text-center space-y-2.5">
          <div className="inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-[#2b5278] shadow-md shadow-[#2b5278]/20">
            <Wrench className="w-7 h-7 text-white" strokeWidth={2.2} />
          </div>
          <div>
            <h1 className="text-xl font-bold text-slate-900 tracking-tight text-balance">
              LG Master Installation Club
            </h1>
            <p className="mt-1 text-xs text-slate-600 font-medium">
              GGEAR Partner Cambodia · Loyalty &amp; Technical Hub
            </p>
          </div>
        </div>

        {/* Single Unified Card Container (Login + Register + Check Status & Password all inside) */}
        <div className="rounded-2xl sm:rounded-3xl bg-white border border-[#d5e0ec] p-5 sm:p-6 shadow-xl shadow-[#2b5278]/10 space-y-5">
          {/* Role Segmented Switcher */}
          <div
            role="tablist"
            aria-label="Login role selection"
            className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-[#e8eff5] border border-[#b8c7d9]"
          >
            <button
              type="button"
              role="tab"
              aria-selected={roleTab === 'technician'}
              onClick={() => handleTabSwitch('technician')}
              onDoubleClick={() => scrollMainViewToTop()}
              className={`touch-manipulation min-h-[44px] px-2.5 py-2 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
                roleTab === 'technician'
                  ? 'bg-[#2b5278] text-white shadow-xs'
                  : 'text-slate-700 hover:text-[#2b5278]'
              }`}
            >
              <Wrench className="w-3.5 h-3.5 shrink-0" />
              <span>ជាងបច្ចេកទេស</span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={roleTab === 'admin'}
              onClick={() => handleTabSwitch('admin')}
              onDoubleClick={() => scrollMainViewToTop()}
              className={`touch-manipulation min-h-[44px] px-2.5 py-2 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
                roleTab === 'admin'
                  ? 'bg-[#2b5278] text-white shadow-xs'
                  : 'text-slate-700 hover:text-[#2b5278]'
              }`}
            >
              <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
              <span>អ្នកគ្រប់គ្រង</span>
            </button>
          </div>

          {/* Technician Flow Switcher (Unified inside the card, single-line controls) */}
          {roleTab === 'technician' && (
            <div
              role="tablist"
              aria-label="Technician authentication mode"
              className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-slate-100 border border-slate-200"
            >
              <button
                type="button"
                role="tab"
                aria-selected={techAuthMode === 'login'}
                onClick={() => handleTechModeSwitch('login')}
                onDoubleClick={() => scrollMainViewToTop()}
                className={`touch-manipulation min-h-[44px] px-2 py-2 rounded-lg text-[11px] sm:text-xs font-bold inline-flex items-center justify-center gap-1 transition-colors whitespace-nowrap shrink-0 ${
                  techAuthMode === 'login'
                    ? 'bg-white text-[#2b5278] shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Lock className="w-3.5 h-3.5 shrink-0" />
                <span>ចូលប្រើ</span>
              </button>

              <button
                type="button"
                role="tab"
                aria-selected={techAuthMode === 'register'}
                onClick={() => handleTechModeSwitch('register')}
                onDoubleClick={() => scrollMainViewToTop()}
                className={`touch-manipulation min-h-[44px] px-2 py-2 rounded-lg text-[11px] sm:text-xs font-bold inline-flex items-center justify-center gap-1 transition-colors whitespace-nowrap shrink-0 ${
                  techAuthMode === 'register'
                    ? 'bg-white text-[#2b5278] shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <UserPlus className="w-3.5 h-3.5 shrink-0" />
                <span>ចុះឈ្មោះថ្មី</span>
              </button>

              <button
                type="button"
                role="tab"
                aria-selected={techAuthMode === 'status'}
                onClick={() => handleTechModeSwitch('status')}
                onDoubleClick={() => scrollMainViewToTop()}
                className={`touch-manipulation min-h-[44px] px-2 py-2 rounded-lg text-[11px] sm:text-xs font-bold inline-flex items-center justify-center gap-1 transition-colors whitespace-nowrap shrink-0 ${
                  techAuthMode === 'status'
                    ? 'bg-white text-[#2b5278] shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <KeyRound className="w-3.5 h-3.5 shrink-0" />
                <span>ស្ថានភាព</span>
              </button>
            </div>
          )}

          {/* Active Section Heading */}
          <div className="space-y-1">
            <h2 className="text-sm font-bold text-slate-900">
              {sectionHeading}
            </h2>
            <p className="text-xs text-slate-600 leading-relaxed">
              {sectionDescription}
            </p>
          </div>

          {/* TECHNICIAN REGISTRATION OR STATUS/PASSWORD FLOW (Inside Unified Card) */}
          {roleTab === 'technician' && techAuthMode !== 'login' ? (
            <RegisterAndSetPassword
              key={handoffVersion}
              initialIdentifier={regInitialIdentifier}
              initialRecord={regInitialRecord}
              controlledMode={
                techAuthMode === 'register' ? 'signup' : 'status'
              }
              hideModeSwitcher
              onModeChange={(mode) => {
                setTechAuthMode(mode === 'signup' ? 'register' : 'status');
                setErrorMessage(null);
                setSuccessMessage(null);
              }}
              onAuthSuccess={(session, token) => {
                writePendingRegIdentifier(null);
                onRegistrationAuthSuccess?.(session, token);
              }}
              onBackToLogin={(prefillId) => {
                if (prefillId) {
                  setTechIdentifier(prefillId);
                }
                handleTechModeSwitch('login');
              }}
            />
          ) : (
            /* LOGIN FORM (TECHNICIAN OR ADMIN) */
            <form onSubmit={handleSubmit} className="space-y-4" noValidate>
              {roleTab === 'technician' ? (
                <>
                  <div className="space-y-1.5">
                    <label
                      htmlFor="tech-id-input"
                      className="block text-xs font-semibold text-slate-700"
                    >
                      លេខទូរស័ព្ទ ឬ ឈ្មោះគណនី (Phone / Username)
                    </label>
                    <div className="relative">
                      <Phone className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[#2b5278]/60" />
                      <input
                        id="tech-id-input"
                        type="text"
                        value={techIdentifier}
                        onChange={(e) => {
                          setTechIdentifier(e.target.value);
                          if (!e.target.value.trim()) {
                            setLoginLookupNotice(null);
                          }
                        }}
                        onBlur={() =>
                          void checkTechnicianIdentifierStatus(
                            techIdentifier,
                            false
                          )
                        }
                        placeholder="012 882 419 ឬ sokha_aircon"
                        autoComplete="username"
                        required
                        className={`${inputBaseClass} pl-10 pr-3.5`}
                      />
                    </div>
                  </div>

                  {/* Inline Pending / Rejected Notice if detected while typing Phone/Username */}
                  {loginLookupNotice && (
                    <div
                      role="status"
                      className={`rounded-xl border px-3.5 py-2.5 text-xs space-y-2 ${
                        loginLookupNotice.status === 'pending'
                          ? 'bg-amber-50/90 border-amber-200 text-amber-900'
                          : 'bg-rose-50/90 border-rose-200 text-rose-800'
                      }`}
                    >
                      <div className="flex items-start gap-2">
                        <Clock
                          className={`w-4 h-4 shrink-0 mt-0.5 ${
                            loginLookupNotice.status === 'pending'
                              ? 'text-amber-700'
                              : 'text-rose-600'
                          }`}
                        />
                        <span className="leading-relaxed">
                          {loginLookupNotice.message}
                        </span>
                      </div>
                      {loginLookupNotice.status === 'pending' && (
                        <button
                          type="button"
                          onClick={() =>
                            handleTechModeSwitch('status', techIdentifier)
                          }
                          onDoubleClick={() => scrollMainViewToTop()}
                          className="touch-manipulation min-h-[40px] px-3 py-1.5 rounded-lg bg-white border border-amber-200 hover:bg-amber-100/60 text-amber-900 text-xs font-bold inline-flex items-center gap-1.5 transition-colors"
                        >
                          <KeyRound className="w-3.5 h-3.5 shrink-0" />
                          <span>ពិនិត្យស្ថានភាពលម្អិត (Check Status)</span>
                        </button>
                      )}
                    </div>
                  )}

                  <div className="space-y-1.5">
                    <label
                      htmlFor="tech-pwd-input"
                      className="block text-xs font-semibold text-slate-700"
                    >
                      ពាក្យសម្ងាត់ (Password)
                    </label>
                    <div className="relative">
                      <Lock className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[#2b5278]/60" />
                      <input
                        id="tech-pwd-input"
                        type={showPassword ? 'text' : 'password'}
                        value={techPassword}
                        onChange={(e) => setTechPassword(e.target.value)}
                        placeholder="••••••••"
                        autoComplete="current-password"
                        required
                        className={`${inputBaseClass} pl-10 pr-12`}
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((prev) => !prev)}
                        onDoubleClick={() => scrollMainViewToTop()}
                        aria-label={
                          showPassword ? 'Hide password' : 'Show password'
                        }
                        className="touch-manipulation absolute right-1 top-1/2 -translate-y-1/2 min-h-[44px] min-w-[44px] flex items-center justify-center text-slate-500 hover:text-[#2b5278] transition-colors"
                      >
                        {showPassword ? (
                          <EyeOff className="w-4 h-4" />
                        ) : (
                          <Eye className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                  </div>
                </>
              ) : (
                <>
                  <div className="space-y-1.5">
                    <label
                      htmlFor="admin-email-input"
                      className="block text-xs font-semibold text-slate-700"
                    >
                      អ៊ីមែល ឬ ឈ្មោះអ្នកគ្រប់គ្រង (Email / Username)
                    </label>
                    <div className="relative">
                      <Mail className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[#2b5278]/60" />
                      <input
                        id="admin-email-input"
                        type="text"
                        value={adminEmail}
                        onChange={(e) => setAdminEmail(e.target.value)}
                        placeholder={
                          authStatus?.adminEmailHint || 'admin@ggear.com.kh'
                        }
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
                      ពាក្យសម្ងាត់ (Password)
                    </label>
                    <div className="relative">
                      <Lock className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[#2b5278]/60" />
                      <input
                        id="admin-pwd-input"
                        type={showPassword ? 'text' : 'password'}
                        value={adminPassword}
                        onChange={(e) => setAdminPassword(e.target.value)}
                        placeholder="••••••••"
                        autoComplete="current-password"
                        required
                        className={`${inputBaseClass} pl-10 pr-12`}
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((prev) => !prev)}
                        onDoubleClick={() => scrollMainViewToTop()}
                        aria-label={
                          showPassword ? 'Hide password' : 'Show password'
                        }
                        className="touch-manipulation absolute right-1 top-1/2 -translate-y-1/2 min-h-[44px] min-w-[44px] flex items-center justify-center text-slate-500 hover:text-[#2b5278] transition-colors"
                      >
                        {showPassword ? (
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
                  className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs text-rose-800 space-y-2"
                >
                  <div className="flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                    <span className="leading-relaxed">{errorMessage}</span>
                  </div>
                  {pendingSetupIdentifier && (
                    <button
                      type="button"
                      onClick={() =>
                        handleTechModeSwitch('status', pendingSetupIdentifier)
                      }
                      onDoubleClick={() => scrollMainViewToTop()}
                      className="touch-manipulation w-full min-h-[44px] px-3 py-2 rounded-lg bg-[#2b5278] hover:bg-[#1e3a5f] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors"
                    >
                      <KeyRound className="w-3.5 h-3.5 shrink-0" />
                      <span>បង្កើតពាក្យសម្ងាត់ថ្មី (Create Password)</span>
                    </button>
                  )}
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
                {isSubmitting ? 'កំពុងផ្ទៀងផ្ទាត់...' : 'ចូលប្រើប្រាស់ / Login'}
              </button>

              {/* Secondary action inside card to open Status & Password setup */}
              {roleTab === 'technician' && (
                <div className="pt-3 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() =>
                      handleTechModeSwitch('status', techIdentifier)
                    }
                    onDoubleClick={() => scrollMainViewToTop()}
                    className="touch-manipulation w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-slate-50 hover:bg-[#e8eff5]/70 border border-[#d5e0ec] text-[#2b5278] text-xs font-bold inline-flex items-center justify-center gap-2 transition-colors"
                  >
                    <KeyRound className="w-3.5 h-3.5 shrink-0" />
                    <span>ស្ថានភាព &amp; បង្កើតពាក្យសម្ងាត់</span>
                  </button>
                </div>
              )}
            </form>
          )}

          {/* First-Run Password Setup (only when server passcodes are not yet configured) */}
          {authStatus && !isCurrentRoleConfigured && showSetupForm && (
            <form
              onSubmit={handleSetupSubmit}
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
                  placeholder="••••••••"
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
                  placeholder="••••••••"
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
    </div>
  );
}
