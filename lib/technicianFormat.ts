import { PROMO_TIMEZONE, parsePromotionTimestampMs } from '@/lib/promoUtils';
import type { TechnicianProfile } from '@/types/club';

export function formatTechnicianMemberId(
  profile: Pick<TechnicianProfile, 'id' | 'telegramId' | 'phone'>
): string {
  if (profile.telegramId && profile.telegramId > 0) {
    const raw = String(profile.telegramId);
    const tail = raw.slice(-5).padStart(5, '0');
    return `LGM ${tail}`;
  }
  const digits = profile.phone.replace(/\D/g, '');
  if (digits.length >= 4) {
    return `LGM ${digits.slice(-5).padStart(5, '0')}`;
  }
  const cleanId = profile.id.replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
  return `LGM ${(cleanId.slice(0, 5) || '00001').padStart(5, '0')}`;
}

export function formatDisplayEmail(email?: string): string {
  const trimmed = (email ?? '').trim();
  if (!trimmed || trimmed.toLowerCase().endsWith('@partner.local')) {
    return '';
  }
  return trimmed;
}

export function formatPasswordLastUpdated(iso?: string): string {
  if (!iso || !iso.trim()) {
    return 'មិនទាន់បានកែប្រែ';
  }
  const ms = parsePromotionTimestampMs(iso, PROMO_TIMEZONE);
  if (!Number.isFinite(ms)) {
    return 'មិនទាន់បានកែប្រែ';
  }
  const formatter = new Intl.DateTimeFormat('en-GB', {
    timeZone: PROMO_TIMEZONE,
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  return formatter.format(new Date(ms));
}

export function getTechnicianInitial(displayName: string): string {
  const first = displayName.trim().charAt(0).toUpperCase();
  return first || 'T';
}
