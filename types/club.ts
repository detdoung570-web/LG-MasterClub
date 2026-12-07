import type { StaticImageData } from 'next/image';

export type TabId = 'home' | 'scan' | 'rewards' | 'tech';

export interface TechnicianProfile {
  id: string;
  telegramId: number;
  displayName: string;
  username?: string;
  photoUrl?: string;
  roleBadgeKm: string;
  tierLabelKm: string;
  tierName: 'Gold Tier' | 'Platinum Tier' | 'Silver Tier';
  points: number;
  totalInstallations: number;
  totalRedeemed: number;
}

export interface RacModel {
  code: string;
  name: string;
  series: 'VM Series' | 'S3 Series' | 'Artcool Series';
  capacity: string;
  basePoints: number;
  bonusPoints: number;
  serialPrefix: string;
  isDoublePromo: boolean;
}

export interface InstallationRecord {
  id: string;
  modelCode: string;
  modelName: string;
  serialNumber: string;
  installedAt: string;
  basePoints: number;
  bonusPoints: number;
  totalPoints: number;
  status: 'verified' | 'pending';
}

export interface RewardItem {
  id: string;
  titleKm: string;
  titleEn: string;
  descriptionKm: string;
  pointsCost: number;
  category: 'apparel' | 'voucher' | 'gear';
  image: StaticImageData;
  requiresDetail?: 'phone' | 'size';
  detailLabelKm?: string;
  detailPlaceholder?: string;
}

export interface RedemptionRecord {
  id: string;
  rewardId: string;
  rewardTitle: string;
  pointsCost: number;
  redeemedAt: string;
  referenceCode: string;
  fulfillmentNote?: string;
}

export interface ChecklistItem {
  id: string;
  stepNumberKm: string;
  textKm: string;
  specNote: string;
}

export interface PodcastEpisode {
  id: string;
  season: number;
  episodeNumber: number;
  titleKm: string;
  durationLabel: string;
  durationSeconds: number;
  categoryLabel: string;
  summaryKm: string;
  coverImage: StaticImageData;
}

export interface ToastMessage {
  id: string;
  type: 'success' | 'error' | 'info';
  title: string;
  subtitle?: string;
}
