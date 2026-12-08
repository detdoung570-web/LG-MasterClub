'use client';

import { useState } from 'react';
import {
  AlertCircle,
  AtSign,
  CheckCircle2,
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
} from 'lucide-react';
import type { MutationResult } from '@/lib/supabaseClient';
import type {
  AuthConfigStatus,
  AuthRole,
  TechnicianProfile,
} from '@/types/club';

export interface LoginSubmitOutcome {
  error: string | null;
  setupRequired?: boolean;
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

export default function LoginForm({
  authStatus,
  onTechnicianSubmit,
  onTechnicianRegister,
  onAdminSubmit,
  onClaimInitialPassword,
}: LoginFormProps) {
  const [roleTab, setRoleTab] = useState<AuthRole>('technician');
  const [techAuthMode, setTechAuthMode] = useState<'login' | 'register'>('login');

  // Technician Login State
  const [techIdentifier, setTechIdentifier] = useState('');
  const [techPassword, setTechPassword] = useState('');

  // Technician Registration State
  const [regDisplayName, setRegDisplayName] = useState('');
  const [regPhone, setRegPhone] = useState('');
  const [regUsername, setRegUsername] = useState('');
  const [isRegistering, setIsRegistering] = useState(false);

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

  const isCurrentRoleConfigured =
    roleTab === 'admin'
      ? Boolean(authStatus?.adminConfigured)
      : Boolean(authStatus?.technicianConfigured);

  const handleTabSwitch = (nextRole: AuthRole) => {
    setRoleTab(nextRole);
    setTechAuthMode('login');
    setErrorMessage(null);
    setSuccessMessage(null);
    setShowSetupForm(false);
    setShowPassword(false);
  };

  const handleTechModeSwitch = (mode: 'login' | 'register') => {
    setTechAuthMode(mode);
    setErrorMessage(null);
    setSuccessMessage(null);
    setShowSetupForm(false);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setSuccessMessage(null);

    if (roleTab === 'technician') {
      if (!techIdentifier.trim() || !techPassword.trim()) {
        setErrorMessage(
          'សូមបញ្ចូលលេខទូរស័ព្ទ/លេខសម្គាល់ជាង និង ពាក្យសម្ងាត់ (Phone/Technician ID and password are required).'
        );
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
      setErrorMessage(outcome.error);
      if (outcome.setupRequired) {
        setShowSetupForm(true);
      }
    }
  };

  const handleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setSuccessMessage(null);

    const cleanName = regDisplayName.trim();
    const cleanPhone = regPhone.trim();

    if (cleanName.length < 2) {
      setErrorMessage(
        'សូមបញ្ចូលឈ្មោះពេញរបស់អ្នកឱ្យបានត្រឹមត្រូវ (Full name is required).'
      );
      return;
    }

    if (cleanPhone.replace(/\D/g, '').length < 8) {
      setErrorMessage(
        'សូមបញ្ចូលលេខទូរស័ព្ទឱ្យបានត្រឹមត្រូវ យ៉ាងតិច ៨ ខ្ទង់ (Valid phone number required).'
      );
      return;
    }

    if (!onTechnicianRegister) {
      setErrorMessage(
        'មុខងារចុះឈ្មោះជាងថ្មីមិនទាន់ត្រូវបានភ្ជាប់ទេ (Registration handler missing).'
      );
      return;
    }

    setIsRegistering(true);
    const res = await onTechnicianRegister({
      displayName: cleanName,
      phone: cleanPhone,
      username: regUsername.trim() || undefined,
    });
    setIsRegistering(false);

    if (!res.success) {
      setErrorMessage(
        res.error ??
          'មិនអាចចុះឈ្មោះគណនីជាងថ្មីបានទេ (Unable to register technician).'
      );
      return;
    }

    setTechIdentifier(cleanPhone);
    setRegDisplayName('');
    setRegPhone('');
    setRegUsername('');
    setTechAuthMode('login');
    setSuccessMessage(
      'ចុះឈ្មោះគណនីជាងថ្មីបានជោគជ័យ! សូមរង់ចាំការអនុម័តពី Admin (Pending Approval) មុននឹងចូលប្រើប្រាស់។'
    );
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

  return (
    <div className="min-h-screen bg-[#f4f7fa] text-slate-900 flex flex-col items-center justify-center px-4 py-8">
      <div className="w-full max-w-md space-y-6">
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
              GGear Partner Cambodia · Loyalty &amp; Technical Hub
            </p>
          </div>
        </div>

        {/* Role-Based Login / Register Card */}
        <div className="rounded-2xl bg-white border border-[#d5e0ec] p-5 shadow-xl shadow-[#2b5278]/10 space-y-5">
          {/* Role Segmented Tabs */}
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
              className={`min-h-[44px] px-2.5 py-2 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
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
              className={`min-h-[44px] px-2.5 py-2 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
                roleTab === 'admin'
                  ? 'bg-[#2b5278] text-white shadow-xs'
                  : 'text-slate-700 hover:text-[#2b5278]'
              }`}
            >
              <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
              <span>អ្នកគ្រប់គ្រង</span>
            </button>
          </div>

          {/* Role Heading + Technician Login/Register Toggle */}
          <div className="space-y-3">
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                {roleTab === 'admin'
                  ? 'ចូលប្រើជាអ្នកគ្រប់គ្រង (Admin Login)'
                  : techAuthMode === 'register'
                    ? 'ចុះឈ្មោះគណនីជាងថ្មី (Technician Registration)'
                    : 'ចូលប្រើជាជាងបច្ចេកទេស (Technician Login)'}
              </h2>
              <p className="text-xs text-slate-600 mt-0.5">
                {roleTab === 'admin'
                  ? 'គ្រប់គ្រងប្រូម៉ូសិន ម៉ូដែល រង្វាន់ វីដេអូបង្រៀន និងគណនីជាងទាំងអស់'
                  : techAuthMode === 'register'
                    ? 'បំពេញព័ត៌មានខាងក្រោមដើម្បីស្នើសុំបើកគណនីជាងបច្ចេកទេស LG Master Club'
                    : 'ប្រើលេខទូរស័ព្ទ ឬ លេខសម្គាល់ជាង ដើម្បីស្កេនយកពិន្ទុ និងដោះដូររង្វាន់'}
              </p>
            </div>

            {roleTab === 'technician' && (
              <div className="grid grid-cols-2 gap-2 pt-0.5">
                <button
                  type="button"
                  onClick={() => handleTechModeSwitch('login')}
                  className={`min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors ${
                    techAuthMode === 'login'
                      ? 'bg-[#e8eff5] border-[#2b5278] text-[#2b5278]'
                      : 'bg-slate-50 border-slate-200 text-slate-600 hover:text-slate-900'
                  }`}
                >
                  ចូលប្រើ (Login)
                </button>
                <button
                  type="button"
                  onClick={() => handleTechModeSwitch('register')}
                  className={`min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-bold border inline-flex items-center justify-center gap-1.5 transition-colors ${
                    techAuthMode === 'register'
                      ? 'bg-[#e8eff5] border-[#2b5278] text-[#2b5278]'
                      : 'bg-slate-50 border-slate-200 text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  <span>ចុះឈ្មោះជាងថ្មី</span>
                </button>
              </div>
            )}
          </div>

          {/* TECHNICIAN REGISTRATION FORM */}
          {roleTab === 'technician' && techAuthMode === 'register' ? (
            <form onSubmit={handleRegisterSubmit} className="space-y-4" noValidate>
              <div className="space-y-1.5">
                <label
                  htmlFor="reg-fullname-input"
                  className="block text-xs font-semibold text-slate-700"
                >
                  ឈ្មោះពេញរបស់ជាង (Full Name) *
                </label>
                <div className="relative">
                  <User className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[#2b5278]/60" />
                  <input
                    id="reg-fullname-input"
                    type="text"
                    value={regDisplayName}
                    onChange={(e) => setRegDisplayName(e.target.value)}
                    placeholder="ឧ. សុខា ម៉ាស៊ីនត្រជាក់ (Sokha Aircon)"
                    required
                    className="w-full min-h-[46px] rounded-xl bg-slate-50 border border-slate-300 text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-[#2b5278] focus:outline-none focus:ring-1 focus:ring-[#2b5278] pl-10 pr-3.5 text-sm transition-colors"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="reg-phone-input"
                  className="block text-xs font-semibold text-slate-700"
                >
                  លេខទូរស័ព្ទ (Phone Number) *
                </label>
                <div className="relative">
                  <Phone className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[#2b5278]/60" />
                  <input
                    id="reg-phone-input"
                    type="tel"
                    value={regPhone}
                    onChange={(e) => setRegPhone(e.target.value)}
                    placeholder="012 345 678"
                    required
                    className="w-full min-h-[46px] rounded-xl bg-slate-50 border border-slate-300 text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-[#2b5278] focus:outline-none focus:ring-1 focus:ring-[#2b5278] pl-10 pr-3.5 text-sm font-mono transition-colors"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="reg-telegram-input"
                  className="block text-xs font-semibold text-slate-700"
                >
                  Telegram Username (បើមាន / Optional)
                </label>
                <div className="relative">
                  <AtSign className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[#2b5278]/60" />
                  <input
                    id="reg-telegram-input"
                    type="text"
                    value={regUsername}
                    onChange={(e) => setRegUsername(e.target.value)}
                    placeholder="sokha_aircon"
                    className="w-full min-h-[46px] rounded-xl bg-slate-50 border border-slate-300 text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-[#2b5278] focus:outline-none focus:ring-1 focus:ring-[#2b5278] pl-10 pr-3.5 text-sm font-mono transition-colors"
                  />
                </div>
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

              {successMessage && (
                <div
                  role="status"
                  className="flex items-start gap-2 rounded-xl bg-emerald-50 border border-emerald-200 px-3 py-2.5 text-xs text-emerald-800"
                >
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  <span>{successMessage}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={isRegistering}
                className="w-full min-h-[48px] px-4 py-3 rounded-xl bg-[#2b5278] hover:bg-[#224261] active:scale-[0.98] transition-all text-white text-sm font-bold shadow-md shadow-[#2b5278]/20 inline-flex items-center justify-center gap-2 disabled:opacity-60"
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
                      លេខទូរស័ព្ទ ឬ លេខសម្គាល់ជាង (Phone / Technician ID)
                    </label>
                    <div className="relative">
                      <Phone className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[#2b5278]/60" />
                      <input
                        id="tech-id-input"
                        type="text"
                        value={techIdentifier}
                        onChange={(e) => setTechIdentifier(e.target.value)}
                        placeholder="012 882 419 ឬ tech-sokha-8820419"
                        autoComplete="username"
                        required
                        className="w-full min-h-[46px] rounded-xl bg-slate-50 border border-slate-300 text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-[#2b5278] focus:outline-none focus:ring-1 focus:ring-[#2b5278] pl-10 pr-3.5 text-sm transition-colors"
                      />
                    </div>
                  </div>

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
                        className="w-full min-h-[46px] rounded-xl bg-slate-50 border border-slate-300 text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-[#2b5278] focus:outline-none focus:ring-1 focus:ring-[#2b5278] pl-10 pr-11 text-sm transition-colors"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((prev) => !prev)}
                        aria-label={
                          showPassword ? 'Hide password' : 'Show password'
                        }
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 text-slate-500 hover:text-[#2b5278] transition-colors"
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
                        className="w-full min-h-[46px] rounded-xl bg-slate-50 border border-slate-300 text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-[#2b5278] focus:outline-none focus:ring-1 focus:ring-[#2b5278] pl-10 pr-3.5 text-sm transition-colors"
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
                        className="w-full min-h-[46px] rounded-xl bg-slate-50 border border-slate-300 text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-[#2b5278] focus:outline-none focus:ring-1 focus:ring-[#2b5278] pl-10 pr-11 text-sm transition-colors"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((prev) => !prev)}
                        aria-label={
                          showPassword ? 'Hide password' : 'Show password'
                        }
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 text-slate-500 hover:text-[#2b5278] transition-colors"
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
                  className="flex items-start gap-2 rounded-xl bg-rose-50 border border-rose-200 px-3 py-2.5 text-xs text-rose-800"
                >
                  <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                  <span>{errorMessage}</span>
                </div>
              )}

              {successMessage && (
                <div
                  role="status"
                  className="flex items-start gap-2 rounded-xl bg-emerald-50 border border-emerald-200 px-3 py-2.5 text-xs text-emerald-800"
                >
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  <span>{successMessage}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full min-h-[48px] px-4 py-3 rounded-xl bg-[#2b5278] hover:bg-[#224261] active:scale-[0.98] transition-all text-white text-sm font-bold shadow-md shadow-[#2b5278]/20 disabled:opacity-60"
              >
                {isSubmitting ? 'កំពុងផ្ទៀងផ្ទាត់...' : 'ចូលប្រើប្រាស់ / Login'}
              </button>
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
                    className="w-full min-h-[42px] rounded-xl bg-slate-50 border border-slate-300 text-slate-900 focus:bg-white focus:border-[#2b5278] focus:outline-none px-3 text-xs"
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
                  className="w-full min-h-[42px] rounded-xl bg-slate-50 border border-slate-300 text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-[#2b5278] focus:outline-none px-3 text-xs"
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
                  className="w-full min-h-[42px] rounded-xl bg-slate-50 border border-slate-300 text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-[#2b5278] focus:outline-none px-3 text-xs"
                />
              </div>

              <button
                type="submit"
                disabled={isSavingSetup}
                className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-[#2b5278] hover:bg-[#224261] text-xs font-bold text-white transition-colors disabled:opacity-60"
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
