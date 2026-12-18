'use client';

import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  Mail,
  MapPin,
  Phone,
  Send,
  SquarePen,
  User,
} from 'lucide-react';
import { scrollMainViewToTop } from '@/lib/scrollUtils';
import {
  updateAccountProfileViaApi,
  uploadAccountAvatarViaApi,
} from '@/lib/supabaseClient';
import type { AuthSession, TechnicianProfile } from '@/types/club';

const MAX_AVATAR_FILE_BYTES = 5 * 1024 * 1024; // 5MB
const ALLOWED_AVATAR_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
]);

async function compressAvatarImage(file: File): Promise<File> {
  if (
    typeof window === 'undefined' ||
    !file.type.startsWith('image/') ||
    file.type === 'image/gif'
  ) {
    return file;
  }

  const maxDim = 512;
  const quality = 0.85;
  const objectUrl = URL.createObjectURL(file);

  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const element = new window.Image();
      element.onload = () => resolve(element);
      element.onerror = () => reject(new Error('Image decode failed'));
      element.src = objectUrl;
    });

    let width = img.naturalWidth || img.width;
    let height = img.naturalHeight || img.height;
    if (width <= 0 || height <= 0) {
      return file;
    }

    if (width > maxDim || height > maxDim) {
      if (width >= height) {
        height = Math.round((height * maxDim) / width);
        width = maxDim;
      } else {
        width = Math.round((width * maxDim) / height);
        height = maxDim;
      }
    }

    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, width);
    canvas.height = Math.max(1, height);
    const ctx = canvas.getContext('2d');
    if (!ctx) return file;

    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

    const compressedBlob = await new Promise<Blob | null>((resolve) => {
      canvas.toBlob((blob) => resolve(blob), 'image/jpeg', quality);
    });

    if (!compressedBlob) return file;
    if (compressedBlob.size >= file.size && file.type === 'image/jpeg') {
      return file;
    }

    const baseName = file.name.replace(/\.[^.]+$/, '') || 'avatar';
    return new File([compressedBlob], `${baseName}.jpg`, {
      type: 'image/jpeg',
      lastModified: Date.now(),
    });
  } catch {
    return file;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

interface AccountSettingsViewProps {
  profile: TechnicianProfile;
  authToken?: string | null;
  onProfileSaved: (result: {
    session?: AuthSession;
    token?: string;
    photoUrl?: string;
    passwordChanged?: boolean;
  }) => Promise<void> | void;
  onClose: () => void;
  onLogout: () => void;
}

function formatUsernameForInput(raw?: string): string {
  const trimmed = (raw ?? '').trim();
  if (!trimmed) return '';
  return trimmed.startsWith('@') ? trimmed : `@${trimmed}`;
}

function formatPhoneBannerDisplay(rawPhone: string): string {
  const trimmed = rawPhone.trim();
  if (!trimmed) return '+855 —';
  if (trimmed.startsWith('+')) return trimmed;
  return `+855 ${trimmed}`;
}

export default function AccountSettingsView({
  profile,
  authToken,
  onProfileSaved,
  onClose,
  onLogout,
}: AccountSettingsViewProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const initialFullName = profile.displayName || '';
  const initialPhone = profile.phone || '';
  const initialShopLocation = profile.department || '';
  const initialUsername = formatUsernameForInput(profile.username);
  const initialEmail = profile.email || '';

  const [fullName, setFullName] = useState(initialFullName);
  const [phone, setPhone] = useState(initialPhone);
  const [shopLocation, setShopLocation] = useState(initialShopLocation);
  const [username, setUsername] = useState(initialUsername);
  const [email, setEmail] = useState(initialEmail);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showCurrentPassword, setShowCurrentPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  const [stagedAvatarFile, setStagedAvatarFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [savedPhotoUrl, setSavedPhotoUrl] = useState<string | undefined>(
    profile.photoUrl
  );
  const [failedAvatarUrl, setFailedAvatarUrl] = useState<string | null>(null);
  const [photoError, setPhotoError] = useState<string | null>(null);

  const [isSaving, setIsSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [formSuccess, setFormSuccess] = useState<string | null>(null);

  // Revoke object URL preview on change or unmount to avoid memory leaks
  useEffect(() => {
    return () => {
      if (previewUrl) {
        URL.revokeObjectURL(previewUrl);
      }
    };
  }, [previewUrl]);

  const resolvedPersistedPhotoUrl = savedPhotoUrl || profile.photoUrl;
  const activeAvatarSrc = useMemo(() => {
    if (previewUrl) return previewUrl;
    if (
      resolvedPersistedPhotoUrl &&
      failedAvatarUrl !== resolvedPersistedPhotoUrl
    ) {
      return resolvedPersistedPhotoUrl;
    }
    return null;
  }, [previewUrl, resolvedPersistedPhotoUrl, failedAvatarUrl]);

  const handleOpenFilePicker = () => {
    if (isSaving) return;
    setPhotoError(null);
    setFormError(null);
    fileInputRef.current?.click();
  };

  const resetFileInput = () => {
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleAvatarFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setPhotoError(null);
    setFormError(null);
    setFormSuccess(null);

    if (!ALLOWED_AVATAR_TYPES.has(file.type)) {
      resetFileInput();
      setPhotoError(
        'ប្រភេទរូបភាពមិនត្រឹមត្រូវទេ — សូមជ្រើសរើស JPG, PNG, WEBP ឬ GIF។'
      );
      return;
    }

    if (file.size > MAX_AVATAR_FILE_BYTES) {
      resetFileInput();
      setPhotoError('ទំហំរូបភាពត្រូវតែតិចជាង ឬស្មើ 5MB');
      return;
    }

    const processedFile = await compressAvatarImage(file);
    if (processedFile.size > MAX_AVATAR_FILE_BYTES) {
      resetFileInput();
      setPhotoError('ទំហំរូបភាពត្រូវតែតិចជាង ឬស្មើ 5MB');
      return;
    }

    const nextObjectUrl = URL.createObjectURL(processedFile);
    setStagedAvatarFile(processedFile);
    setFailedAvatarUrl(null);
    setPreviewUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return nextObjectUrl;
    });
  };

  const handleDiscardChanges = () => {
    setFullName(initialFullName);
    setPhone(initialPhone);
    setShopLocation(initialShopLocation);
    setUsername(initialUsername);
    setEmail(initialEmail);
    setCurrentPassword('');
    setNewPassword('');
    setConfirmPassword('');
    setPhotoError(null);
    setFormError(null);
    setFormSuccess(null);
    setStagedAvatarFile(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
    setPreviewUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return null;
    });
    onClose();
  };

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (isSaving) return;

    setFormError(null);
    setFormSuccess(null);
    setPhotoError(null);

    const cleanFullName = fullName.trim();
    const cleanPhone = phone.trim();
    const cleanShopLocation = shopLocation.trim();
    const cleanUsername = username.trim();
    const cleanEmail = email.trim();

    if (cleanFullName.length < 2) {
      setFormError('សូមបញ្ចូលឈ្មោះពេញឱ្យបានត្រឹមត្រូវ (Full name required).');
      return;
    }

    if (cleanPhone.replace(/\D/g, '').length < 8) {
      setFormError('សូមបញ្ចូលលេខទូរស័ព្ទឱ្យបានត្រឹមត្រូវ (Valid phone number required).');
      return;
    }

    const wantsPasswordChange = Boolean(
      currentPassword || newPassword || confirmPassword
    );
    if (wantsPasswordChange) {
      if (!currentPassword) {
        setFormError('សូមបញ្ចូលលេខសម្ងាត់បច្ចុប្បន្ន (Current password is required).');
        return;
      }
      if (newPassword.length < 8) {
        setFormError('លេខសម្ងាត់ថ្មីត្រូវមានយ៉ាងតិច ៨ តួអក្សរ (Minimum 8 characters).');
        return;
      }
      if (newPassword !== confirmPassword) {
        setFormError('ការបញ្ជាក់លេខសម្ងាត់ថ្មីមិនត្រូវគ្នាទេ (Passwords do not match).');
        return;
      }
    }

    if (stagedAvatarFile && stagedAvatarFile.size > MAX_AVATAR_FILE_BYTES) {
      setPhotoError('ទំហំរូបភាពត្រូវតែតិចជាង ឬស្មើ 5MB');
      return;
    }

    setIsSaving(true);
    try {
      let resolvedPhotoUrl = resolvedPersistedPhotoUrl || '';

      if (stagedAvatarFile) {
        const uploadRes = await uploadAccountAvatarViaApi(
          stagedAvatarFile,
          authToken
        );
        if (!uploadRes.success || !uploadRes.photoUrl) {
          setPhotoError(
            uploadRes.error ?? 'មិនអាចផ្ទុករូបភាពប្រវត្តិរូបបានទេ។'
          );
          return;
        }
        resolvedPhotoUrl = uploadRes.photoUrl;
      }

      const saveRes = await updateAccountProfileViaApi(
        {
          fullName: cleanFullName,
          phone: cleanPhone,
          shopLocation: cleanShopLocation,
          username: cleanUsername,
          email: cleanEmail,
          photoUrl: resolvedPhotoUrl,
          ...(wantsPasswordChange
            ? {
                currentPassword,
                newPassword,
                confirmPassword,
              }
            : {}),
        },
        authToken
      );

      if (!saveRes.success) {
        setFormError(
          saveRes.error ?? 'មិនអាចរក្សាទុកការកែប្រែបានទេ (Failed to save).'
        );
        return;
      }

      const finalSavedPhotoUrl =
        saveRes.data?.photoUrl ||
        saveRes.data?.session?.photoUrl ||
        (resolvedPhotoUrl || undefined);

      if (finalSavedPhotoUrl) {
        setSavedPhotoUrl(finalSavedPhotoUrl);
        setFailedAvatarUrl(null);
      }

      await onProfileSaved({
        session: saveRes.data?.session,
        token: saveRes.data?.token,
        photoUrl: finalSavedPhotoUrl,
        passwordChanged: saveRes.data?.passwordChanged,
      });

      setStagedAvatarFile(null);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
      setPreviewUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return null;
      });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setFormSuccess(
        saveRes.data?.passwordChanged
          ? 'បានរក្សាទុកព័ត៌មានគណនី និងប្តូរលេខសម្ងាត់ជោគជ័យ!'
          : 'បានរក្សាទុកព័ត៌មានគណនីជោគជ័យ!'
      );
    } finally {
      setIsSaving(false);
    }
  };

  const displayNameUpper = (fullName.trim() || profile.displayName || 'MEMBER').toUpperCase();
  const bannerPhoneText = formatPhoneBannerDisplay(phone || profile.phone);

  return (
    <div className="pb-2">
      <form
        onSubmit={handleSubmit}
        noValidate
        className="rounded-[22px] bg-white border border-zinc-200/85 shadow-xs overflow-hidden"
      >
        {/* Crimson / Burgundy Profile Header Banner */}
        <div className="bg-gradient-to-br from-[#A51438] via-[#9D0F33] to-[#870928] px-5 pt-6 pb-5 text-center text-white">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp,image/gif"
            onChange={handleAvatarFileChange}
            aria-label="Choose profile photo (max 5MB)"
            className="sr-only"
          />

          <div className="flex justify-center">
            <button
              type="button"
              onClick={handleOpenFilePicker}
              disabled={isSaving}
              aria-label="ប្តូររូបភាពប្រវត្តិរូប (Max 5MB)"
              className="touch-manipulation relative inline-flex items-center justify-center w-20 h-20 rounded-full border-[1.5px] border-white/80 bg-white/10 hover:bg-white/15 active:scale-[0.98] transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white disabled:opacity-70"
            >
              {activeAvatarSrc ? (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img
                  key={activeAvatarSrc}
                  src={activeAvatarSrc}
                  alt={displayNameUpper}
                  onError={() => {
                    if (activeAvatarSrc) {
                      setFailedAvatarUrl(activeAvatarSrc);
                    }
                  }}
                  className="w-full h-full rounded-full object-cover"
                />
              ) : (
                <User
                  className="w-11 h-11 text-white/65"
                  strokeWidth={1.35}
                />
              )}

              <span
                aria-hidden="true"
                className="absolute -bottom-0.5 -right-0.5 w-6 h-6 rounded-full bg-[#8A0D2B] border-[1.5px] border-white flex items-center justify-center text-white shadow-xs"
              >
                <SquarePen className="w-3 h-3" strokeWidth={2.2} />
              </span>
            </button>
          </div>

          <h2 className="mt-3 text-[18px] font-extrabold tracking-wide text-white uppercase truncate">
            {displayNameUpper}
          </h2>
          <p className="mt-0.5 text-[14px] font-medium text-white/95 tabular-nums">
            {bannerPhoneText}
          </p>
        </div>

        {/* Form Body */}
        <div className="p-5 space-y-5">
          {photoError && (
            <div
              role="alert"
              className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 flex items-start gap-2 text-xs font-semibold text-rose-700"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{photoError}</span>
            </div>
          )}

          {!photoError && stagedAvatarFile && (
            <div className="rounded-xl bg-[#FDF2F4] border border-[#F3C6D0] px-3.5 py-2 flex items-center justify-between gap-2 text-[11.5px] font-semibold text-[#A51438]">
              <span className="truncate">
                រូបភាពថ្មីត្រូវបានជ្រើសរើស ({(stagedAvatarFile.size / (1024 * 1024)).toFixed(2)} MB)
              </span>
              <span className="shrink-0">ចុច «រក្សាទុកការកែប្រែ»</span>
            </div>
          )}

          {/* Account Overview Section */}
          <section aria-label="Account Overview" className="space-y-3">
            <h3 className="text-[17px] font-extrabold text-zinc-950 tracking-tight">
              Account Overview
            </h3>

            <div className="space-y-2.5">
              {/* Full Name */}
              <div className="grid grid-cols-[120px_1fr] items-center gap-2.5">
                <label
                  htmlFor="acc-full-name"
                  className="inline-flex items-center gap-2 text-[12.5px] font-medium text-zinc-900 min-w-0"
                >
                  <User
                    className="w-4 h-4 text-[#A51438] shrink-0"
                    strokeWidth={1.9}
                  />
                  <span className="truncate">ឈ្មោះពេញ:</span>
                </label>
                <input
                  id="acc-full-name"
                  type="text"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Your Full Name"
                  autoComplete="name"
                  className="w-full min-h-[40px] rounded-full border border-zinc-300 bg-white px-3.5 text-[13.5px] text-zinc-800 placeholder:text-zinc-400 focus:border-[#A51438] focus:outline-none focus:ring-2 focus:ring-[#A51438]/15 transition-colors"
                />
              </div>

              {/* Phone */}
              <div className="grid grid-cols-[120px_1fr] items-center gap-2.5">
                <label
                  htmlFor="acc-phone"
                  className="inline-flex items-center gap-2 text-[12.5px] font-medium text-zinc-900 min-w-0"
                >
                  <Phone
                    className="w-4 h-4 text-[#A51438] shrink-0"
                    strokeWidth={1.9}
                  />
                  <span className="truncate">លេខទូរស័ព្ទ:</span>
                </label>
                <input
                  id="acc-phone"
                  type="tel"
                  inputMode="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="your phone number"
                  autoComplete="tel"
                  className="w-full min-h-[40px] rounded-full border border-zinc-300 bg-white px-3.5 text-[13.5px] text-zinc-800 placeholder:text-zinc-400 focus:border-[#A51438] focus:outline-none focus:ring-2 focus:ring-[#A51438]/15 transition-colors tabular-nums"
                />
              </div>

              {/* Shop Location */}
              <div className="grid grid-cols-[120px_1fr] items-center gap-2.5">
                <label
                  htmlFor="acc-location"
                  className="inline-flex items-center gap-2 text-[12.5px] font-medium text-zinc-900 min-w-0"
                >
                  <MapPin
                    className="w-4 h-4 text-[#A51438] shrink-0"
                    strokeWidth={1.9}
                  />
                  <span className="truncate">ទីតាំងហាង:</span>
                </label>
                <input
                  id="acc-location"
                  type="text"
                  value={shopLocation}
                  onChange={(e) => setShopLocation(e.target.value)}
                  placeholder="your location"
                  className="w-full min-h-[40px] rounded-full border border-zinc-300 bg-white px-3.5 text-[13.5px] text-zinc-800 placeholder:text-zinc-400 focus:border-[#A51438] focus:outline-none focus:ring-2 focus:ring-[#A51438]/15 transition-colors"
                />
              </div>

              {/* Account Username */}
              <div className="grid grid-cols-[120px_1fr] items-center gap-2.5">
                <label
                  htmlFor="acc-username"
                  className="inline-flex items-center gap-2 text-[12.5px] font-medium text-zinc-900 min-w-0"
                >
                  <Send
                    className="w-4 h-4 text-[#A51438] shrink-0"
                    strokeWidth={1.9}
                  />
                  <span className="truncate">ឈ្មោះគណនី:</span>
                </label>
                <input
                  id="acc-username"
                  type="text"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="@example"
                  autoComplete="username"
                  className="w-full min-h-[40px] rounded-full border border-zinc-300 bg-white px-3.5 text-[13.5px] text-zinc-800 placeholder:text-zinc-400 focus:border-[#A51438] focus:outline-none focus:ring-2 focus:ring-[#A51438]/15 transition-colors"
                />
              </div>

              {/* Email */}
              <div className="grid grid-cols-[120px_1fr] items-center gap-2.5">
                <label
                  htmlFor="acc-email"
                  className="inline-flex items-center gap-2 text-[12.5px] font-medium text-zinc-900 min-w-0"
                >
                  <Mail
                    className="w-4 h-4 text-[#A51438] shrink-0"
                    strokeWidth={1.9}
                  />
                  <span className="truncate">អ៊ីមែល:</span>
                </label>
                <input
                  id="acc-email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="youremail@example.com"
                  autoComplete="email"
                  className="w-full min-h-[40px] rounded-full border border-zinc-300 bg-white px-3.5 text-[13.5px] text-zinc-800 placeholder:text-zinc-400 focus:border-[#A51438] focus:outline-none focus:ring-2 focus:ring-[#A51438]/15 transition-colors"
                />
              </div>
            </div>
          </section>

          {/* Change Password Section */}
          <section aria-label="ប្តូរលេខសម្ងាត់" className="space-y-3 pt-1">
            <h3 className="text-[17px] font-extrabold text-zinc-950 tracking-tight">
              ប្តូរលេខសម្ងាត់
            </h3>

            <div className="space-y-2.5">
              {/* Current Password */}
              <div className="grid grid-cols-[136px_1fr] items-center gap-2.5">
                <label
                  htmlFor="acc-current-password"
                  className="text-[12.5px] font-medium text-zinc-900 leading-snug"
                >
                  លេខសម្ងាត់បច្ចុប្បន្ន:
                </label>
                <div className="relative">
                  <input
                    id="acc-current-password"
                    type={showCurrentPassword ? 'text' : 'password'}
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    placeholder="Current Password"
                    autoComplete="current-password"
                    className="w-full min-h-[40px] rounded-full border border-zinc-300 bg-white pl-3.5 pr-10 text-[13.5px] text-zinc-800 placeholder:text-zinc-400 focus:border-[#A51438] focus:outline-none focus:ring-2 focus:ring-[#A51438]/15 transition-colors"
                  />
                  <button
                    type="button"
                    onClick={() => setShowCurrentPassword((prev) => !prev)}
                    aria-label={
                      showCurrentPassword
                        ? 'Hide current password'
                        : 'Show current password'
                    }
                    className="touch-manipulation absolute right-1 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full flex items-center justify-center text-zinc-500 hover:text-zinc-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#A51438]"
                  >
                    {showCurrentPassword ? (
                      <Eye className="w-4 h-4" strokeWidth={1.85} />
                    ) : (
                      <EyeOff className="w-4 h-4" strokeWidth={1.85} />
                    )}
                  </button>
                </div>
              </div>

              {/* New Password */}
              <div className="grid grid-cols-[136px_1fr] items-center gap-2.5">
                <label
                  htmlFor="acc-new-password"
                  className="text-[12.5px] font-medium text-zinc-900 leading-snug"
                >
                  លេខសម្ងាត់ថ្មី:
                </label>
                <div className="relative">
                  <input
                    id="acc-new-password"
                    type={showNewPassword ? 'text' : 'password'}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="New Password"
                    autoComplete="new-password"
                    className="w-full min-h-[40px] rounded-full border border-zinc-300 bg-white pl-3.5 pr-10 text-[13.5px] text-zinc-800 placeholder:text-zinc-400 focus:border-[#A51438] focus:outline-none focus:ring-2 focus:ring-[#A51438]/15 transition-colors"
                  />
                  <button
                    type="button"
                    onClick={() => setShowNewPassword((prev) => !prev)}
                    aria-label={
                      showNewPassword ? 'Hide new password' : 'Show new password'
                    }
                    className="touch-manipulation absolute right-1 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full flex items-center justify-center text-zinc-500 hover:text-zinc-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#A51438]"
                  >
                    {showNewPassword ? (
                      <Eye className="w-4 h-4" strokeWidth={1.85} />
                    ) : (
                      <EyeOff className="w-4 h-4" strokeWidth={1.85} />
                    )}
                  </button>
                </div>
              </div>

              {/* Confirm New Password */}
              <div className="grid grid-cols-[136px_1fr] items-center gap-2.5">
                <label
                  htmlFor="acc-confirm-password"
                  className="text-[12.5px] font-medium text-zinc-900 leading-snug"
                >
                  បញ្ជាក់លេខសម្ងាត់ថ្មី:
                </label>
                <div className="relative">
                  <input
                    id="acc-confirm-password"
                    type={showConfirmPassword ? 'text' : 'password'}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Confirmed New Password"
                    autoComplete="new-password"
                    className="w-full min-h-[40px] rounded-full border border-zinc-300 bg-white pl-3.5 pr-10 text-[13.5px] text-zinc-800 placeholder:text-zinc-400 focus:border-[#A51438] focus:outline-none focus:ring-2 focus:ring-[#A51438]/15 transition-colors"
                  />
                  <button
                    type="button"
                    onClick={() => setShowConfirmPassword((prev) => !prev)}
                    aria-label={
                      showConfirmPassword
                        ? 'Hide confirmed password'
                        : 'Show confirmed password'
                    }
                    className="touch-manipulation absolute right-1 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full flex items-center justify-center text-zinc-500 hover:text-zinc-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#A51438]"
                  >
                    {showConfirmPassword ? (
                      <Eye className="w-4 h-4" strokeWidth={1.85} />
                    ) : (
                      <EyeOff className="w-4 h-4" strokeWidth={1.85} />
                    )}
                  </button>
                </div>
              </div>
            </div>
          </section>

          {formError && (
            <div
              role="alert"
              className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 flex items-start gap-2 text-xs font-semibold text-rose-700"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{formError}</span>
            </div>
          )}

          {formSuccess && (
            <div
              role="status"
              className="rounded-xl bg-emerald-50 border border-emerald-200 px-3.5 py-2.5 flex items-start gap-2 text-xs font-semibold text-emerald-700"
            >
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{formSuccess}</span>
            </div>
          )}

          {/* Bottom Action Buttons */}
          <div className="grid grid-cols-3 gap-2 pt-1">
            <button
              type="button"
              onClick={onLogout}
              onDoubleClick={() => scrollMainViewToTop()}
              disabled={isSaving}
              className="touch-manipulation min-h-[44px] rounded-full bg-[#4A0518] hover:bg-[#380412] active:scale-[0.98] text-white px-2 text-[12.5px] font-bold transition-all disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-1 focus-visible:ring-[#4A0518]"
            >
              ចាកចេញ
            </button>

            <button
              type="button"
              onClick={handleDiscardChanges}
              onDoubleClick={() => scrollMainViewToTop()}
              disabled={isSaving}
              className="touch-manipulation min-h-[44px] rounded-full bg-[#A8A8AC] hover:bg-[#939398] active:scale-[0.98] text-white px-2 text-[12px] font-bold leading-tight transition-all disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-1 focus-visible:ring-zinc-400"
            >
              បោះបង់ការកែប្រែ
            </button>

            <button
              type="submit"
              onDoubleClick={() => scrollMainViewToTop()}
              disabled={isSaving}
              className="touch-manipulation min-h-[44px] rounded-full bg-[#A51438] hover:bg-[#8A0F2E] active:scale-[0.98] text-white px-2 text-[12px] font-bold leading-tight transition-all inline-flex items-center justify-center gap-1 disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-1 focus-visible:ring-[#A51438]"
            >
              {isSaving && <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />}
              <span>រក្សាទុកការកែប្រែ</span>
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}
