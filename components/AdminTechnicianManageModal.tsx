'use client';

import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Award,
  Ban,
  CheckCircle2,
  Clock,
  Eye,
  EyeOff,
  Gift,
  KeyRound,
  Loader2,
  Lock,
  Mail,
  MapPin,
  Phone,
  Save,
  Send,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  User,
  Wrench,
  X,
} from 'lucide-react';
import { formatPointsValue, parsePointsValue } from '@/lib/pointsUtils';
import { updateAdminTechnicianViaApi, deleteAdminTechnicianViaApi } from '@/lib/supabaseClient';
import {
  formatDisplayEmail,
  formatPasswordLastUpdated,
  formatTechnicianMemberId,
  getTechnicianInitial,
} from '@/lib/technicianFormat';
import type {
  TechnicianProfile,
  TechnicianStatus,
  TechnicianTier,
} from '@/types/club';

interface AdminTechnicianManageModalProps {
  technician: TechnicianProfile;
  authToken?: string | null;
  onClose: () => void;
  onTechnicianUpdated: (updated?: TechnicianProfile) => Promise<void> | void;
  onTechnicianDeleted: (technicianId: string, action: 'deleted' | 'deactivated', updated?: TechnicianProfile) => Promise<void> | void;
}

export default function AdminTechnicianManageModal({
  technician,
  authToken,
  onClose,
  onTechnicianUpdated,
  onTechnicianDeleted,
}: AdminTechnicianManageModalProps) {
  const [currentTech, setCurrentTech] = useState<TechnicianProfile>(technician);
  const [failedAvatarUrl, setFailedAvatarUrl] = useState<string | null>(null);

  // Editable Profile Fields
  const [displayName, setDisplayName] = useState(technician.displayName);
  const [phone, setPhone] = useState(technician.phone);
  const [department, setDepartment] = useState(technician.department ?? '');
  const [username, setUsername] = useState(technician.username ?? '');
  const [email, setEmail] = useState(formatDisplayEmail(technician.email));
  const [pointsInput, setPointsInput] = useState(String(technician.points));
  const [tierName, setTierName] = useState<TechnicianTier>(technician.tierName);
  const [status, setStatus] = useState<TechnicianStatus>(
    technician.status ?? 'active'
  );

  const [isSavingProfile, setIsSavingProfile] = useState(false);

  // Password Reset Fields
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [isResettingPassword, setIsResettingPassword] = useState(false);

  // Status / Delete Controls
  const [isTogglingSuspend, setIsTogglingSuspend] = useState(false);
  const [confirmDeleteMode, setConfirmDeleteMode] = useState<'none' | 'deactivate' | 'delete'>('none');
  const [isDeleting, setIsDeleting] = useState(false);

  const [modalAlert, setModalAlert] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSavingProfile && !isResettingPassword && !isDeleting) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isDeleting, isResettingPassword, isSavingProfile, onClose]);

  const memberId = formatTechnicianMemberId(currentTech);
  const hasPhoto = Boolean(currentTech.photoUrl && currentTech.photoUrl !== failedAvatarUrl);
  const isSuspended = currentTech.status === 'suspended' || currentTech.status === 'rejected';
  const passwordLastUpdatedLabel = formatPasswordLastUpdated(currentTech.passwordUpdatedAt);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setModalAlert(null);

    const cleanName = displayName.trim();
    const cleanPhone = phone.trim();
    if (cleanName.length < 2) {
      setModalAlert({
        type: 'error',
        message: 'សូមបញ្ចូលឈ្មោះពេញឱ្យបានត្រឹមត្រូវ (យ៉ាងតិច ២ តួអក្សរ)។',
      });
      return;
    }
    if (cleanPhone.replace(/\D/g, '').length < 8) {
      setModalAlert({
        type: 'error',
        message: 'សូមបញ្ចូលលេខទូរស័ព្ទឱ្យបានត្រឹមត្រូវ (យ៉ាងតិច ៨ ខ្ទង់)។',
      });
      return;
    }

    const parsedPoints = parsePointsValue(pointsInput, currentTech.points);
    if (parsedPoints < 0) {
      setModalAlert({
        type: 'error',
        message: 'ពិន្ទុមិនអាចតិចជាង 0 បានទេ។',
      });
      return;
    }

    setIsSavingProfile(true);
    const res = await updateAdminTechnicianViaApi(
      {
        technicianId: currentTech.id,
        displayName: cleanName,
        phone: cleanPhone,
        department: department.trim(),
        username: username.trim().replace(/^@+/, ''),
        email: email.trim(),
        points: parsedPoints,
        tierName,
        status,
      },
      authToken
    );
    setIsSavingProfile(false);

    if (!res.success) {
      setModalAlert({
        type: 'error',
        message: res.error ?? 'មិនអាចរក្សាទុកព័ត៌មានជាងបានទេ។',
      });
      return;
    }

    const updated = res.data?.technician ?? {
      ...currentTech,
      displayName: cleanName,
      phone: cleanPhone,
      department: department.trim() || undefined,
      username: username.trim().replace(/^@+/, '') || undefined,
      email: email.trim() || undefined,
      points: parsedPoints,
      tierName,
      status,
    };

    setCurrentTech(updated);
    setModalAlert({
      type: 'success',
      message: 'បានរក្សាទុកការកែប្រែគណនីជាងបច្ចេកទេសដោយជោគជ័យ!',
    });
    await onTechnicianUpdated(updated);
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setModalAlert(null);

    if (newPassword.length < 8 || newPassword.length > 128) {
      setModalAlert({
        type: 'error',
        message: 'លេខសម្ងាត់ថ្មីត្រូវមានយ៉ាងតិច ៨ តួអក្សរ។',
      });
      return;
    }
    if (newPassword !== confirmPassword) {
      setModalAlert({
        type: 'error',
        message: 'លេខសម្ងាត់ថ្មី និងការបញ្ជាក់មិនត្រូវគ្នាទេ។',
      });
      return;
    }

    setIsResettingPassword(true);
    const res = await updateAdminTechnicianViaApi(
      {
        technicianId: currentTech.id,
        newPassword,
      },
      authToken
    );
    setIsResettingPassword(false);

    if (!res.success) {
      setModalAlert({
        type: 'error',
        message: res.error ?? 'មិនអាចកំណត់លេខសម្ងាត់ថ្មីបានទេ។',
      });
      return;
    }

    const nextUpdatedAt =
      res.data?.passwordUpdatedAt ||
      res.data?.technician?.passwordUpdatedAt ||
      new Date().toISOString();
    const updated: TechnicianProfile = {
      ...(res.data?.technician ?? currentTech),
      passwordUpdatedAt: nextUpdatedAt,
    };

    setCurrentTech(updated);
    setNewPassword('');
    setConfirmPassword('');
    setModalAlert({
      type: 'success',
      message: `បានកំណត់លេខសម្ងាត់ថ្មីដោយជោគជ័យ (${formatPasswordLastUpdated(nextUpdatedAt)})`,
    });
    await onTechnicianUpdated(updated);
  };

  const handleToggleSuspend = async () => {
    setModalAlert(null);
    const nextStatus: TechnicianStatus = isSuspended ? 'active' : 'suspended';

    setIsTogglingSuspend(true);
    const res = await updateAdminTechnicianViaApi(
      {
        technicianId: currentTech.id,
        status: nextStatus,
      },
      authToken
    );
    setIsTogglingSuspend(false);

    if (!res.success) {
      setModalAlert({
        type: 'error',
        message: res.error ?? 'មិនអាចផ្លាស់ប្តូរស្ថានភាពគណនីបានទេ។',
      });
      return;
    }

    const updated = res.data?.technician ?? {
      ...currentTech,
      status: nextStatus,
    };
    setCurrentTech(updated);
    setStatus(updated.status ?? nextStatus);
    setModalAlert({
      type: 'success',
      message:
        nextStatus === 'suspended'
          ? 'បានផ្អាកគណនីជាងបណ្តោះអាសន្នរួចរាល់!'
          : 'បានបើកដំណើរការគណនីជាងឡើងវិញរួចរាល់!',
    });
    await onTechnicianUpdated(updated);
  };

  const handleConfirmDeleteOrDeactivate = async (mode: 'deactivate' | 'delete') => {
    setModalAlert(null);
    setIsDeleting(true);
    const res = await deleteAdminTechnicianViaApi(currentTech.id, mode, authToken);
    setIsDeleting(false);

    if (!res.success) {
      setModalAlert({
        type: 'error',
        message: res.error ?? 'មិនអាចលុប ឬ បិទគណនីជាងបានទេ។',
      });
      return;
    }

    setConfirmDeleteMode('none');
    await onTechnicianDeleted(
      currentTech.id,
      res.data?.action ?? (mode === 'delete' ? 'deleted' : 'deactivated'),
      res.data?.technician
    );
    onClose();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="tech-manage-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-zinc-950/60 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl max-h-[92vh] flex flex-col rounded-2xl bg-white border border-zinc-200 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Crimson Header */}
        <div className="bg-gradient-to-r from-[#A51438] to-[#830D2B] px-5 py-4 text-white flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="w-12 h-12 rounded-2xl bg-white/15 border border-white/25 overflow-hidden flex items-center justify-center shrink-0">
              {hasPhoto ? (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img
                  src={currentTech.photoUrl}
                  alt={currentTech.displayName}
                  className="w-full h-full object-cover"
                  onError={() => setFailedAvatarUrl(currentTech.photoUrl ?? null)}
                />
              ) : (
                <span className="text-lg font-extrabold text-white">
                  {getTechnicianInitial(currentTech.displayName)}
                </span>
              )}
            </div>

            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h3
                  id="tech-manage-modal-title"
                  className="text-sm sm:text-base font-bold truncate"
                >
                  គ្រប់គ្រងគណនីជាងបច្ចេកទេស
                </h3>
                <span className="px-2 py-0.5 rounded-md bg-white/15 border border-white/25 text-[10px] font-mono font-bold tracking-wide">
                  {memberId}
                </span>
                <span
                  className={`px-2 py-0.5 rounded-md text-[10px] font-bold ${
                    isSuspended
                      ? 'bg-rose-950/70 text-rose-200 border border-rose-300/30'
                      : 'bg-emerald-500/25 text-emerald-100 border border-emerald-300/30'
                  }`}
                >
                  {isSuspended ? 'Suspended' : 'Active'}
                </span>
              </div>
              <p className="text-xs text-rose-100/90 truncate mt-0.5">
                {currentTech.displayName} • {currentTech.phone}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="w-8 h-8 rounded-xl bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition-colors shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-4 sm:p-5 overflow-y-auto space-y-5 bg-[#f7f7f9]">
          {modalAlert && (
            <div
              role="alert"
              className={`rounded-xl px-4 py-3 text-xs font-medium border flex items-start gap-2 ${
                modalAlert.type === 'success'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  : 'bg-rose-50 border-rose-200 text-rose-800'
              }`}
            >
              {modalAlert.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              ) : (
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              )}
              <span>{modalAlert.message}</span>
            </div>
          )}

          {/* Compact Summary Strip */}
          <div className="grid grid-cols-3 gap-2.5">
            <div className="rounded-xl bg-white border border-zinc-200 px-3.5 py-2.5 flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-[#FDF2F4] border border-[#F3C6D0] flex items-center justify-center shrink-0">
                <Award className="w-4 h-4 text-[#A51438]" />
              </div>
              <div className="min-w-0">
                <p className="text-[10px] text-slate-500">ពិន្ទុបច្ចុប្បន្ន</p>
                <p className="text-xs sm:text-sm font-extrabold font-mono text-slate-900 truncate">
                  {formatPointsValue(currentTech.points)} Pts
                </p>
              </div>
            </div>

            <div className="rounded-xl bg-white border border-zinc-200 px-3.5 py-2.5 flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-slate-100 border border-zinc-200 flex items-center justify-center shrink-0">
                <Wrench className="w-4 h-4 text-slate-700" />
              </div>
              <div className="min-w-0">
                <p className="text-[10px] text-slate-500">ម៉ាស៊ីនបានតម្លើង</p>
                <p className="text-xs sm:text-sm font-extrabold font-mono text-slate-900 truncate">
                  {currentTech.totalInstallations} គ្រឿង
                </p>
              </div>
            </div>

            <div className="rounded-xl bg-white border border-zinc-200 px-3.5 py-2.5 flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-slate-100 border border-zinc-200 flex items-center justify-center shrink-0">
                <Gift className="w-4 h-4 text-slate-700" />
              </div>
              <div className="min-w-0">
                <p className="text-[10px] text-slate-500">រង្វាន់បានប្តូរ</p>
                <p className="text-xs sm:text-sm font-extrabold font-mono text-slate-900 truncate">
                  {currentTech.totalRedeemed} រង្វាន់
                </p>
              </div>
            </div>
          </div>

          {/* Section 1: Editable Account Information */}
          <form
            onSubmit={handleSaveProfile}
            className="rounded-2xl bg-white border border-zinc-200 p-4 sm:p-5 space-y-4 shadow-xs"
          >
            <div className="flex items-center justify-between gap-2 border-b border-zinc-100 pb-3">
              <div className="flex items-center gap-2">
                <User className="w-4 h-4 text-[#A51438]" />
                <h4 className="text-xs sm:text-sm font-bold text-slate-900">
                  ព័ត៌មានគណនីជាងបច្ចេកទេស (Account Overview)
                </h4>
              </div>
              <span className="text-[10px] font-mono text-slate-500">
                {memberId}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-700 mb-1.5">
                  <User className="w-3.5 h-3.5 text-[#A51438]" />
                  <span>ឈ្មោះពេញ (Full Name) *</span>
                </label>
                <input
                  type="text"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  required
                  className="w-full min-h-[38px] rounded-xl bg-slate-50 border border-slate-300 focus:bg-white focus:border-[#A51438] focus:outline-none px-3 py-1.5 text-xs text-slate-900"
                />
              </div>

              <div>
                <label className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-700 mb-1.5">
                  <Phone className="w-3.5 h-3.5 text-[#A51438]" />
                  <span>លេខទូរស័ព្ទ (Phone Number) *</span>
                </label>
                <input
                  type="text"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  required
                  className="w-full min-h-[38px] rounded-xl bg-slate-50 border border-slate-300 focus:bg-white focus:border-[#A51438] focus:outline-none px-3 py-1.5 text-xs font-mono text-slate-900"
                />
              </div>

              <div>
                <label className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-700 mb-1.5">
                  <MapPin className="w-3.5 h-3.5 text-[#A51438]" />
                  <span>ទីតាំងហាង (Location)</span>
                </label>
                <input
                  type="text"
                  value={department}
                  onChange={(e) => setDepartment(e.target.value)}
                  placeholder="Phnom Penh / ឈ្មោះហាង"
                  className="w-full min-h-[38px] rounded-xl bg-slate-50 border border-slate-300 focus:bg-white focus:border-[#A51438] focus:outline-none px-3 py-1.5 text-xs text-slate-900"
                />
              </div>

              <div>
                <label className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-700 mb-1.5">
                  <Send className="w-3.5 h-3.5 text-[#A51438]" />
                  <span>ឈ្មោះគណនេយ្យ (Account / Username)</span>
                </label>
                <input
                  type="text"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="username ឬ @telegram"
                  className="w-full min-h-[38px] rounded-xl bg-slate-50 border border-slate-300 focus:bg-white focus:border-[#A51438] focus:outline-none px-3 py-1.5 text-xs text-slate-900"
                />
              </div>

              <div>
                <label className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-700 mb-1.5">
                  <Mail className="w-3.5 h-3.5 text-[#A51438]" />
                  <span>អ៊ីមែល (Email)</span>
                </label>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="technician@example.com"
                  className="w-full min-h-[38px] rounded-xl bg-slate-50 border border-slate-300 focus:bg-white focus:border-[#A51438] focus:outline-none px-3 py-1.5 text-xs text-slate-900"
                />
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1.5">
                    ពិន្ទុ (Points)
                  </label>
                  <input
                    type="number"
                    step="any"
                    min="0"
                    value={pointsInput}
                    onChange={(e) => setPointsInput(e.target.value)}
                    className="w-full min-h-[38px] rounded-xl bg-slate-50 border border-slate-300 focus:bg-white focus:border-[#A51438] focus:outline-none px-2.5 py-1.5 text-xs font-mono text-slate-900"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1.5">
                    កម្រិត (Tier)
                  </label>
                  <select
                    value={tierName}
                    onChange={(e) => setTierName(e.target.value as TechnicianTier)}
                    className="w-full min-h-[38px] rounded-xl bg-slate-50 border border-slate-300 focus:bg-white focus:border-[#A51438] focus:outline-none px-2 py-1.5 text-xs text-slate-900"
                  >
                    <option value="Silver">Silver</option>
                    <option value="Gold">Gold</option>
                    <option value="VIP">VIP</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1.5">
                    ស្ថានភាព
                  </label>
                  <select
                    value={status === 'suspended' ? 'suspended' : 'active'}
                    onChange={(e) => setStatus(e.target.value as TechnicianStatus)}
                    className="w-full min-h-[38px] rounded-xl bg-slate-50 border border-slate-300 focus:bg-white focus:border-[#A51438] focus:outline-none px-2 py-1.5 text-xs text-slate-900"
                  >
                    <option value="active">Active</option>
                    <option value="suspended">Suspended</option>
                  </select>
                </div>
              </div>
            </div>

            <div className="flex justify-end pt-1">
              <button
                type="submit"
                disabled={isSavingProfile}
                className="min-h-[38px] px-4 py-2 rounded-xl bg-[#A51438] hover:bg-[#8A0D2B] text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors disabled:opacity-50"
              >
                {isSavingProfile ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Save className="w-3.5 h-3.5" />
                )}
                <span>រក្សាទុកការកែប្រែ</span>
              </button>
            </div>
          </form>

          {/* Section 2: Password Status & Reset */}
          <form
            onSubmit={handleResetPassword}
            className="rounded-2xl bg-white border border-zinc-200 p-4 sm:p-5 space-y-4 shadow-xs"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-100 pb-3">
              <div className="flex items-center gap-2">
                <KeyRound className="w-4 h-4 text-[#A51438]" />
                <h4 className="text-xs sm:text-sm font-bold text-slate-900">
                  លេខសម្ងាត់ &amp; សុវត្ថិភាព (Password Reset)
                </h4>
              </div>
              <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-100 border border-zinc-200 text-[11px] text-slate-700">
                <Lock className="w-3 h-3 text-[#A51438]" />
                <Clock className="w-3 h-3 text-slate-400" />
                <span>Password (last update):</span>
                <span className="font-semibold text-slate-900">
                  {passwordLastUpdatedLabel}
                </span>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1.5">
                  លេខសម្ងាត់ថ្មី (New Password)
                </label>
                <div className="relative">
                  <input
                    type={showNewPassword ? 'text' : 'password'}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="យ៉ាងតិច ៨ តួអក្សរ"
                    minLength={8}
                    className="w-full min-h-[38px] rounded-xl bg-slate-50 border border-slate-300 focus:bg-white focus:border-[#A51438] focus:outline-none pl-3 pr-9 py-1.5 text-xs text-slate-900"
                  />
                  <button
                    type="button"
                    onClick={() => setShowNewPassword((prev) => !prev)}
                    aria-label="Toggle password visibility"
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                  >
                    {showNewPassword ? (
                      <EyeOff className="w-4 h-4" />
                    ) : (
                      <Eye className="w-4 h-4" />
                    )}
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1.5">
                  បញ្ជាក់លេខសម្ងាត់ថ្មី (Confirm Password)
                </label>
                <div className="relative">
                  <input
                    type={showConfirmPassword ? 'text' : 'password'}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="វាយលេខសម្ងាត់ថ្មីម្តងទៀត"
                    minLength={8}
                    className="w-full min-h-[38px] rounded-xl bg-slate-50 border border-slate-300 focus:bg-white focus:border-[#A51438] focus:outline-none pl-3 pr-9 py-1.5 text-xs text-slate-900"
                  />
                  <button
                    type="button"
                    onClick={() => setShowConfirmPassword((prev) => !prev)}
                    aria-label="Toggle confirm password visibility"
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                  >
                    {showConfirmPassword ? (
                      <EyeOff className="w-4 h-4" />
                    ) : (
                      <Eye className="w-4 h-4" />
                    )}
                  </button>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <p className="text-[11px] text-slate-500">
                លេខសម្ងាត់ត្រូវបានរក្សាទុកជាទម្រង់អ៊ិនគ្រីបសុវត្ថិភាព (Encrypted Hash)។
              </p>
              <button
                type="submit"
                disabled={isResettingPassword || !newPassword || !confirmPassword}
                className="min-h-[38px] px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors disabled:opacity-50"
              >
                {isResettingPassword ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <KeyRound className="w-3.5 h-3.5" />
                )}
                <span>កំណត់លេខសម្ងាត់ថ្មី</span>
              </button>
            </div>
          </form>

          {/* Section 3: Suspend / Deactivate / Delete Controls */}
          <div className="rounded-2xl bg-white border border-rose-200 p-4 sm:p-5 space-y-3 shadow-xs">
            <div className="flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 text-[#A51438]" />
              <h4 className="text-xs sm:text-sm font-bold text-slate-900">
                គ្រប់គ្រងស្ថានភាព &amp; ការលុបគណនី (Account Access Controls)
              </h4>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2.5 pt-1">
              <button
                type="button"
                disabled={isTogglingSuspend}
                onClick={() => void handleToggleSuspend()}
                className={`min-h-[38px] px-3.5 py-2 rounded-xl border text-xs font-bold inline-flex items-center gap-1.5 transition-colors disabled:opacity-50 ${
                  isSuspended
                    ? 'bg-emerald-50 hover:bg-emerald-100 border-emerald-200 text-emerald-700'
                    : 'bg-amber-50 hover:bg-amber-100 border-amber-200 text-amber-800'
                }`}
              >
                {isTogglingSuspend ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : isSuspended ? (
                  <ShieldCheck className="w-3.5 h-3.5" />
                ) : (
                  <Ban className="w-3.5 h-3.5" />
                )}
                <span>
                  {isSuspended
                    ? 'បើកដំណើរការគណនីឡើងវិញ (Activate)'
                    : 'ផ្អាកគណនីបណ្តោះអាសន្ន (Suspend)'}
                </span>
              </button>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    setConfirmDeleteMode((prev) =>
                      prev === 'deactivate' ? 'none' : 'deactivate'
                    )
                  }
                  className="min-h-[38px] px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 border border-slate-300 text-slate-700 text-xs font-bold inline-flex items-center gap-1.5 transition-colors"
                >
                  <Ban className="w-3.5 h-3.5" />
                  <span>បិទដំណើរការ (Deactivate)</span>
                </button>

                <button
                  type="button"
                  onClick={() =>
                    setConfirmDeleteMode((prev) =>
                      prev === 'delete' ? 'none' : 'delete'
                    )
                  }
                  className="min-h-[38px] px-3.5 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700 text-xs font-bold inline-flex items-center gap-1.5 transition-colors"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>លុបគណនី (Delete)</span>
                </button>
              </div>
            </div>

            {confirmDeleteMode !== 'none' && (
              <div className="rounded-xl bg-rose-50 border border-rose-200 p-3.5 flex flex-wrap items-center justify-between gap-3">
                <p className="text-xs text-rose-900 font-medium">
                  {confirmDeleteMode === 'delete'
                    ? `តើអ្នកប្រាកដជាចង់លុបគណនី "${currentTech.displayName}" ជាអចិន្ត្រៃយ៍មែនទេ?`
                    : `តើអ្នកចង់បិទដំណើរការ (Suspend) គណនី "${currentTech.displayName}" មែនទេ?`}
                </p>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={isDeleting}
                    onClick={() => setConfirmDeleteMode('none')}
                    className="px-3 py-1.5 rounded-lg bg-white border border-zinc-300 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    បោះបង់
                  </button>
                  <button
                    type="button"
                    disabled={isDeleting}
                    onClick={() =>
                      void handleConfirmDeleteOrDeactivate(confirmDeleteMode)
                    }
                    className="px-3 py-1.5 rounded-lg bg-[#A51438] hover:bg-[#8A0D2B] text-white text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-50"
                  >
                    {isDeleting && <Loader2 className="w-3 h-3 animate-spin" />}
                    <span>
                      {confirmDeleteMode === 'delete'
                        ? 'បញ្ជាក់ការលុប'
                        : 'បញ្ជាក់ការបិទ'}
                    </span>
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
