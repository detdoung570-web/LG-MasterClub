'use client';

import { useState } from 'react';
import {
  AlertCircle,
  Lock,
  Mail,
  Phone,
  Send,
  ShieldCheck,
  UserCheck,
  Wrench,
} from 'lucide-react';
import type { TelegramUser } from '@/hooks/useTelegram';
import type { AuthRole } from '@/types/club';

interface LoginFormProps {
  telegramUser: TelegramUser | null;
  onTechnicianSubmit: (identifier: string, password: string) => Promise<string | null>;
  onAdminSubmit: (emailOrUsername: string, password: string) => Promise<string | null>;
  onDemoTechnicianLogin: () => void;
  onDemoAdminLogin: () => void;
  onTelegramConfirmLogin: () => void;
}

export default function LoginForm({
  telegramUser,
  onTechnicianSubmit,
  onAdminSubmit,
  onDemoTechnicianLogin,
  onDemoAdminLogin,
  onTelegramConfirmLogin,
}: LoginFormProps) {
  const [roleTab, setRoleTab] = useState<AuthRole>('technician');
  const [techIdentifier, setTechIdentifier] = useState('');
  const [techPassword, setTechPassword] = useState('');
  const [adminEmail, setAdminEmail] = useState('');
  const [adminPassword, setAdminPassword] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setIsSubmitting(true);

    const err =
      roleTab === 'technician'
        ? await onTechnicianSubmit(techIdentifier, techPassword)
        : await onAdminSubmit(adminEmail, adminPassword);

    setIsSubmitting(false);
    if (err) {
      setErrorMessage(err);
    }
  };

  return (
    <div className="min-h-screen bg-[#0B1120] text-white flex flex-col items-center justify-center px-4 py-8">
      <div className="w-full max-w-md space-y-6">
        {/* Brand Lockup */}
        <div className="text-center space-y-2.5">
          <div className="inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-gradient-to-br from-[#A50034] to-[#E11D48] shadow-lg shadow-[#A50034]/35">
            <Wrench className="w-7 h-7 text-white" strokeWidth={2.2} />
          </div>
          <div>
            <h1 className="text-xl font-bold text-white tracking-tight text-balance">
              LG Master Installation Club
            </h1>
            <p className="mt-1 text-xs text-slate-400">
              GGear Partner Cambodia · Loyalty &amp; Technical Hub
            </p>
          </div>
        </div>

        {/* One-Tap Telegram WebView Confirm Card (when inside Telegram) */}
        {telegramUser && (
          <div className="rounded-2xl bg-[#151E32] border border-sky-500/35 p-4 space-y-3">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-full bg-sky-500/15 border border-sky-400/35 flex items-center justify-center shrink-0">
                <Send className="w-4 h-4 text-sky-400" />
              </div>
              <div className="min-w-0">
                <p className="text-xs text-sky-300 font-semibold">
                  Telegram Account Detected
                </p>
                <p className="text-sm font-bold text-white truncate">
                  {[telegramUser.first_name, telegramUser.last_name]
                    .filter(Boolean)
                    .join(' ')}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onTelegramConfirmLogin}
              className="w-full min-h-[46px] rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-bold transition-colors active:scale-[0.98]"
            >
              បន្តជាមួយគណនី Telegram (Continue with Telegram)
            </button>
          </div>
        )}

        {/* Role-Based Login Card */}
        <div className="rounded-2xl bg-[#151E32] border border-[#1E293B] p-5 shadow-2xl shadow-black/40 space-y-5">
          {/* Role Segmented Tabs */}
          <div
            role="tablist"
            aria-label="Login role selection"
            className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-[#0B1120] border border-[#1E293B]"
          >
            <button
              type="button"
              role="tab"
              aria-selected={roleTab === 'technician'}
              onClick={() => {
                setRoleTab('technician');
                setErrorMessage(null);
              }}
              className={`min-h-[44px] px-2.5 py-2 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
                roleTab === 'technician'
                  ? 'bg-[#E11D48] text-white shadow-sm'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Wrench className="w-3.5 h-3.5 shrink-0" />
              <span>ជាងបច្ចេកទេស</span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={roleTab === 'admin'}
              onClick={() => {
                setRoleTab('admin');
                setErrorMessage(null);
              }}
              className={`min-h-[44px] px-2.5 py-2 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
                roleTab === 'admin'
                  ? 'bg-[#E11D48] text-white shadow-sm'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
              <span>អ្នកគ្រប់គ្រង</span>
            </button>
          </div>

          {/* Role Heading */}
          <div>
            <h2 className="text-sm font-bold text-white">
              {roleTab === 'technician'
                ? 'ចូលប្រើជាជាងបច្ចេកទេស (Technician Login)'
                : 'ចូលប្រើជាអ្នកគ្រប់គ្រង (Admin Login)'}
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              {roleTab === 'technician'
                ? 'ប្រើលេខទូរស័ព្ទ ឬ លេខសម្គាល់ជាង ដើម្បីស្កេនយកពិន្ទុ និងដោះដូររង្វាន់'
                : 'គ្រប់គ្រងប្រូម៉ូសិន ម៉ូដែល រង្វាន់ វីដេអូបង្រៀន និងគណនីជាងទាំងអស់'}
            </p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            {roleTab === 'technician' ? (
              <>
                <div className="space-y-1.5">
                  <label
                    htmlFor="tech-id-input"
                    className="block text-xs font-semibold text-slate-200"
                  >
                    លេខទូរស័ព្ទ ឬ លេខសម្គាល់ជាង (Phone / Technician ID)
                  </label>
                  <div className="relative">
                    <Phone className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                    <input
                      id="tech-id-input"
                      type="text"
                      value={techIdentifier}
                      onChange={(e) => setTechIdentifier(e.target.value)}
                      placeholder="012 882 419 ឬ sokha_hvac"
                      autoComplete="username"
                      className="w-full min-h-[46px] rounded-xl bg-[#0B1120] border border-[#1E293B] focus:border-[#E11D48] focus:outline-none focus:ring-1 focus:ring-[#E11D48] pl-10 pr-3.5 text-sm text-white placeholder:text-slate-500"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="tech-pwd-input"
                    className="block text-xs font-semibold text-slate-200"
                  >
                    ពាក្យសម្ងាត់ (Password)
                  </label>
                  <div className="relative">
                    <Lock className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                    <input
                      id="tech-pwd-input"
                      type="password"
                      value={techPassword}
                      onChange={(e) => setTechPassword(e.target.value)}
                      placeholder="••••••••"
                      autoComplete="current-password"
                      className="w-full min-h-[46px] rounded-xl bg-[#0B1120] border border-[#1E293B] focus:border-[#E11D48] focus:outline-none focus:ring-1 focus:ring-[#E11D48] pl-10 pr-3.5 text-sm text-white placeholder:text-slate-500"
                    />
                  </div>
                </div>
              </>
            ) : (
              <>
                <div className="space-y-1.5">
                  <label
                    htmlFor="admin-email-input"
                    className="block text-xs font-semibold text-slate-200"
                  >
                    អ៊ីមែល ឬ ឈ្មោះអ្នកគ្រប់គ្រង (Email / Username)
                  </label>
                  <div className="relative">
                    <Mail className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                    <input
                      id="admin-email-input"
                      type="text"
                      value={adminEmail}
                      onChange={(e) => setAdminEmail(e.target.value)}
                      placeholder="admin@ggear.com.kh"
                      autoComplete="username"
                      className="w-full min-h-[46px] rounded-xl bg-[#0B1120] border border-[#1E293B] focus:border-[#E11D48] focus:outline-none focus:ring-1 focus:ring-[#E11D48] pl-10 pr-3.5 text-sm text-white placeholder:text-slate-500"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="admin-pwd-input"
                    className="block text-xs font-semibold text-slate-200"
                  >
                    ពាក្យសម្ងាត់ (Password)
                  </label>
                  <div className="relative">
                    <Lock className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                    <input
                      id="admin-pwd-input"
                      type="password"
                      value={adminPassword}
                      onChange={(e) => setAdminPassword(e.target.value)}
                      placeholder="••••••••"
                      autoComplete="current-password"
                      className="w-full min-h-[46px] rounded-xl bg-[#0B1120] border border-[#1E293B] focus:border-[#E11D48] focus:outline-none focus:ring-1 focus:ring-[#E11D48] pl-10 pr-3.5 text-sm text-white placeholder:text-slate-500"
                    />
                  </div>
                </div>
              </>
            )}

            {errorMessage && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-xl bg-[#2B121B] border border-[#E11D48]/50 px-3 py-2.5 text-xs text-rose-200"
              >
                <AlertCircle className="w-4 h-4 text-[#E11D48] shrink-0 mt-0.5" />
                <span>{errorMessage}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full min-h-[48px] px-4 py-3 rounded-xl bg-gradient-to-r from-[#A50034] to-[#E11D48] hover:brightness-110 active:scale-[0.98] transition-all text-white text-sm font-bold shadow-lg shadow-[#A50034]/30 disabled:opacity-60"
            >
              {isSubmitting
                ? 'កំពុងផ្ទៀងផ្ទាត់...'
                : roleTab === 'technician'
                  ? 'ចូលប្រើកម្មវិធីជាង (Sign In)'
                  : 'ចូលប្រព័ន្ធគ្រប់គ្រង (Admin Sign In)'}
            </button>
          </form>

          {/* Divider + Instant Demo Access */}
          <div className="pt-3 border-t border-[#1E293B] space-y-2.5">
            <p className="text-[11px] font-medium text-slate-400 text-center">
              សាកល្បងភ្លាមៗ (Instant Demo Access)
            </p>
            <div className="grid grid-cols-1 gap-2">
              <button
                type="button"
                onClick={onDemoTechnicianLogin}
                className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-[#0B1120] hover:bg-slate-900 border border-[#F59E0B]/40 text-amber-200 text-xs font-semibold flex items-center justify-center gap-2 transition-colors active:scale-[0.99]"
              >
                <UserCheck className="w-4 h-4 text-[#FBBF24] shrink-0" />
                <span>Demo Technician Login (Sokha Tech)</span>
              </button>

              <button
                type="button"
                onClick={onDemoAdminLogin}
                className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-[#0B1120] hover:bg-slate-900 border border-[#1E293B] hover:border-slate-600 text-slate-200 text-xs font-semibold flex items-center justify-center gap-2 transition-colors active:scale-[0.99]"
              >
                <ShieldCheck className="w-4 h-4 text-[#E11D48] shrink-0" />
                <span>Demo Admin Login</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
