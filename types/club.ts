import type { StaticImageData } from 'next/image';

export type TabId = 'home' | 'scan' | 'rewards' | 'tech';

export type AdminTabId =
  | 'promo'
  | 'models'
  | 'points_table'
  | 'verifications'
  | 'rewards'
  | 'tech'
  | 'user_approvals'
  | 'technicians';

export type AuthRole = 'technician' | 'admin';

export type TechnicianTier = 'Silver' | 'Gold' | 'VIP';

export type UserApprovalStatus =
  | 'pending'
  | 'approved'
  | 'rejected'
  | 'active'
  | 'suspended';

export type TechnicianStatus = UserApprovalStatus;

export interface UserRegistrationRecord {
  id: string;
  technicianId?: string;
  authUserId?: string;
  fullName: string;
  email: string;
  phone: string;
  department?: string;
  telegramUsername?: string;
  status: UserApprovalStatus;
  passwordSet: boolean;
  canSetPassword: boolean;
  approvedAt?: string;
  approvedBy?: string;
  rejectedAt?: string;
  rejectionReason?: string;
  createdAt: string;
}

export interface AuthSession {
  role: AuthRole;
  technicianId?: string;
  phone?: string;
  telegramId?: string;
  email?: string;
  displayName: string;
  photoUrl?: string;
}

export interface AuthConfigStatus {
  adminConfigured: boolean;
  technicianConfigured: boolean;
  supabaseConfigured: boolean;
  adminEmailHint: string;
}

export interface PromoBannerConfig {
  id?: string;
  badgeKm: string;
  titleKm: string;
  subtitleKm: string;
  dateRangeKm: string;
  multiplierBadgeKm: string;
}

export type PromotionStatus = 'scheduled' | 'active' | 'expired' | 'ended';

export interface PromotionRecord {
  id: string;
  badgeKm: string;
  titleKm: string;
  subtitleKm: string;
  multiplierBadgeKm: string;
  bonusPoints: number;
  modelCodes: string[];
  modelIds: string[];
  startDate: string;
  endDate: string;
  timezone: string;
  status: PromotionStatus;
  isActive?: boolean;
  summaryKm?: string;
  createdBy?: string;
  endedAt?: string;
  createdAt: string;
  updatedAt?: string;
}

export interface TechnicianProfile {
  id: string;
  authUserId?: string;
  email?: string;
  telegramId: number;
  phone: string;
  displayName: string;
  username?: string;
  department?: string;
  photoUrl?: string;
  roleBadgeKm: string;
  tierName: TechnicianTier;
  tierLabelKm: string;
  points: number;
  totalInstallations: number;
  totalRedeemed: number;
  status?: TechnicianStatus;
  passwordUpdatedAt?: string;
  createdAt?: string;
}

export interface RacModel {
  id: string;
  code: string;
  name: string;
  displayName?: string;
  series: string;
  capacity: string;
  basePoints: number;
  bonusPoints: number;
  serialPrefix: string;
  isDoublePromo: boolean;
  serialCount?: number;
}

export interface PointsTableModelRecord {
  id: string;
  sortOrder: number;
  modelCode: string;
  hpLabel: string;
  points: number;
  bonusPoints?: number;
  isActive: boolean;
  racModelId?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface ProductSerialRecord {
  id: string;
  serialNumber: string;
  modelId?: string;
  modelCode: string;
  modelName?: string;
  status?: string;
  isClaimed?: boolean;
  createdAt?: string;
}

export type InstallationStatus =
  | 'pending'
  | 'approved'
  | 'successed'
  | 'verified'
  | 'rejected';

export interface InstallationRecord {
  id: string;
  technicianId: string;
  technicianName: string;
  modelCode: string;
  modelName: string;
  serialNumber: string;
  installedAt: string;
  basePoints: number;
  bonusPoints: number;
  totalPoints: number;
  pointsAwarded?: number;
  pendingPoints?: number;
  referenceImageUrl?: string;
  referencePhotoUrl?: string;
  serialPhotoUrl?: string;
  reviewedAt?: string;
  reviewedBy?: string;
  rejectReason?: string;
  rejectionReason?: string;
  status: InstallationStatus;
}

export interface RewardItem {
  id: string;
  titleKm: string;
  titleEn: string;
  descriptionKm: string;
  pointsCost: number;
  optionPrice?: number | null;
  stock: number;
  category: 'apparel' | 'voucher' | 'gear';
  imageKey?: 'polo' | 'voucher' | 'toolbag';
  image?: StaticImageData | string;
  requiresDetail?: 'phone' | 'size';
  detailLabelKm?: string;
  detailPlaceholder?: string;
}

export type RedemptionStatus = 'pending' | 'approved' | 'rejected';

export interface RedemptionRecord {
  id: string;
  technicianId: string;
  technicianName: string;
  rewardId: string;
  rewardTitle: string;
  pointsCost: number;
  redeemedAt: string;
  referenceCode: string;
  fulfillmentNote?: string;
  status: RedemptionStatus;
}

export interface ChecklistItem {
  id: string;
  textKm: string;
  specNote: string;
}

export interface TrainingVideo {
  id: string;
  season: number;
  episodeNumber: number;
  titleKm: string;
  durationLabel: string;
  categoryLabel: string;
  summaryKm: string;
  videoUrl: string;
  coverImage?: StaticImageData | string;
}

export interface ClubState {
  promoBanner: PromoBannerConfig;
  promotions: PromotionRecord[];
  racModels: RacModel[];
  pointsTableModels: PointsTableModelRecord[];
  productSerials: ProductSerialRecord[];
  installations: InstallationRecord[];
  rewards: RewardItem[];
  redemptions: RedemptionRecord[];
  checklistItems: ChecklistItem[];
  checkedChecklistByTech: Record<string, string[]>;
  trainingVideos: TrainingVideo[];
  technicians: TechnicianProfile[];
}

export interface ToastMessage {
  id: string;
  type: 'success' | 'error' | 'info';
  title: string;
  subtitle?: string;
}