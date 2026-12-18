import lgOfficialPoloImg from '@/src/assets/images/lg_official_polo_1796632953397.jpg';
import cashVoucherCardImg from '@/src/assets/images/cash_voucher_card_1796632952613.jpg';
import heavyDutyToolBagImg from '@/src/assets/images/heavy_duty_tool_bag_1796632954689.jpg';
import racPodcastCoverImg from '@/src/assets/images/rac_podcast_cover_1796632954335.jpg';
import type { StaticImageData } from 'next/image';
import type {
  ChecklistItem,
  ClubState,
  InstallationRecord,
  PromoBannerConfig,
  RacModel,
  RedemptionRecord,
  RewardItem,
  TechnicianProfile,
  TechnicianTier,
  TrainingVideo,
} from '@/types/club';

export const REWARD_IMAGE_MAP: Record<'polo' | 'voucher' | 'toolbag', StaticImageData> = {
  polo: lgOfficialPoloImg,
  voucher: cashVoucherCardImg,
  toolbag: heavyDutyToolBagImg,
};

export const VIDEO_COVER_IMAGE = racPodcastCoverImg;

export function getTierLabelKm(tier: TechnicianTier): string {
  switch (tier) {
    case 'VIP':
      return 'អ្នកដំឡើងជំនាញកំពូល VIP (VIP Tier)';
    case 'Gold':
      return 'អ្នកដំឡើងជំនាញ VIP (Gold Tier)';
    case 'Silver':
    default:
      return 'ជាងដំឡើងស្តង់ដារ (Silver Tier)';
  }
}

export const DEFAULT_PROMO_BANNER: PromoBannerConfig = {
  badgeKm: 'ឱកាសពិសេស Q1-Q2 2027',
  titleKm: 'ពិន្ទុគុណនឹង ២ (Double Points!)',
  subtitleKm:
    'រាល់ការដំឡើង VM Series & S3 Series ទទួលបានពិន្ទុបន្ថែមទ្វេដង!',
  dateRangeKm: '01 មករា - 31 មេសា 2027',
  multiplierBadgeKm: 'រហូតដល់ 300 Pts/គ្រឿង',
};

export const DEFAULT_TECHNICIANS: TechnicianProfile[] = [
  {
    id: 'tech-sokha-8820419',
    telegramId: 8820419,
    phone: '012 882 419',
    displayName: 'Sokha Tech',
    username: 'sokha_hvac',
    roleBadgeKm: 'ជាង',
    tierName: 'Gold',
    tierLabelKm: 'អ្នកដំឡើងជំនាញ VIP (Gold Tier)',
    points: 1250,
    totalInstallations: 18,
    totalRedeemed: 3,
  },
  {
    id: 'tech-dara-9041122',
    telegramId: 9041122,
    phone: '077 904 112',
    displayName: 'Dara HVAC Master',
    username: 'dara_rac_kh',
    roleBadgeKm: 'ជាង',
    tierName: 'VIP',
    tierLabelKm: 'អ្នកដំឡើងជំនាញកំពូល VIP (VIP Tier)',
    points: 2480,
    totalInstallations: 34,
    totalRedeemed: 6,
  },
  {
    id: 'tech-vanna-7120338',
    telegramId: 7120338,
    phone: '096 712 033',
    displayName: 'Vanna Cooling Pro',
    username: 'vanna_cool',
    roleBadgeKm: 'ជាង',
    tierName: 'Silver',
    tierLabelKm: 'ជាងដំឡើងស្តង់ដារ (Silver Tier)',
    points: 620,
    totalInstallations: 9,
    totalRedeemed: 1,
  },
];

export const DEFAULT_TECHNICIAN_PROFILE: TechnicianProfile = DEFAULT_TECHNICIANS[0];

export const LG_RAC_MODELS: RacModel[] = [
  {
    id: 'mdl-vm09',
    code: 'VM092C8.J0',
    name: 'LG Inverter VM Series 1HP (VM092C8.J0)',
    series: 'VM Series',
    capacity: '1.0 HP',
    basePoints: 150,
    bonusPoints: 150,
    serialPrefix: 'LG-VM092C8',
    isDoublePromo: true,
  },
  {
    id: 'mdl-vm12',
    code: 'VM122C8.J0',
    name: 'LG Inverter VM Series 1.5HP (VM122C8.J0)',
    series: 'VM Series',
    capacity: '1.5 HP',
    basePoints: 150,
    bonusPoints: 150,
    serialPrefix: 'LG-VM122C8',
    isDoublePromo: true,
  },
  {
    id: 'mdl-s3q12',
    code: 'S3-Q12JA3AA',
    name: 'LG Dualcool S3 Series 1.5HP (S3-Q12JA3AA)',
    series: 'S3 Series',
    capacity: '1.5 HP',
    basePoints: 200,
    bonusPoints: 0,
    serialPrefix: 'LG-S3Q12JA',
    isDoublePromo: false,
  },
  {
    id: 'mdl-s3q09',
    code: 'S3-Q09JA3AA',
    name: 'LG Dualcool S3 Series 1HP (S3-Q09JA3AA)',
    series: 'S3 Series',
    capacity: '1.0 HP',
    basePoints: 150,
    bonusPoints: 150,
    serialPrefix: 'LG-S3Q09JA',
    isDoublePromo: true,
  },
  {
    id: 'mdl-s3q18',
    code: 'S3-Q18KL31A',
    name: 'LG Dualcool S3 Series 2HP (S3-Q18KL31A)',
    series: 'S3 Series',
    capacity: '2.0 HP',
    basePoints: 150,
    bonusPoints: 150,
    serialPrefix: 'LG-S3Q18KL',
    isDoublePromo: true,
  },
];

export const INITIAL_INSTALLATION_HISTORY: InstallationRecord[] = [
  {
    id: 'inst-1001',
    technicianId: 'tech-sokha-8820419',
    technicianName: 'Sokha Tech',
    modelCode: 'VM092C8.J0',
    modelName: 'LG Inverter VM Series 1HP',
    serialNumber: 'LG-VM092C8-9921',
    installedAt: '21 Nov 2026',
    basePoints: 150,
    bonusPoints: 150,
    totalPoints: 300,
    status: 'verified',
  },
  {
    id: 'inst-1002',
    technicianId: 'tech-sokha-8820419',
    technicianName: 'Sokha Tech',
    modelCode: 'S3-Q12JA3AA',
    modelName: 'LG Dualcool S3 Series 1.5HP',
    serialNumber: 'LG-S3Q12JA-7410',
    installedAt: '18 Nov 2026',
    basePoints: 200,
    bonusPoints: 0,
    totalPoints: 200,
    status: 'verified',
  },
  {
    id: 'inst-1003',
    technicianId: 'tech-dara-9041122',
    technicianName: 'Dara HVAC Master',
    modelCode: 'VM122C8.J0',
    modelName: 'LG Inverter VM Series 1.5HP',
    serialNumber: 'LG-VM122C8-6834',
    installedAt: '15 Nov 2026',
    basePoints: 150,
    bonusPoints: 150,
    totalPoints: 300,
    status: 'pending',
  },
  {
    id: 'inst-1004',
    technicianId: 'tech-sokha-8820419',
    technicianName: 'Sokha Tech',
    modelCode: 'VM122C8.J0',
    modelName: 'LG Inverter VM Series 1.5HP',
    serialNumber: 'LG-VM122C8-5519',
    installedAt: '12 Nov 2026',
    basePoints: 150,
    bonusPoints: 150,
    totalPoints: 300,
    status: 'verified',
  },
];

export const REWARDS_CATALOG: RewardItem[] = [
  {
    id: 'rew-lg-polo',
    titleKm: 'អាវយឺតជាងដំឡើង LG Official Polo',
    titleEn: 'LG Official Master Polo',
    descriptionKm:
      'អាវយឺតសាច់ត្រជាក់ផ្លូវការ LG Master Club សម្រាប់ការងារដំឡើងប្រចាំថ្ងៃ',
    pointsCost: 300,
    stock: 42,
    category: 'apparel',
    imageKey: 'polo',
    image: lgOfficialPoloImg,
    requiresDetail: 'size',
    detailLabelKm: 'ជ្រើសរើសទំហំអាវ (Select Shirt Size)',
  },
  {
    id: 'rew-cash-10',
    titleKm: 'ប័ណ្ណសាច់ប្រាក់ $10 Cash Voucher',
    titleEn: '$10 Instant Cash Voucher',
    descriptionKm: 'ផ្ទេរតាមគណនី ABA ឬ Wing ភ្លាមៗ',
    pointsCost: 500,
    stock: 100,
    category: 'voucher',
    imageKey: 'voucher',
    image: cashVoucherCardImg,
    requiresDetail: 'phone',
    detailLabelKm: 'លេខគណនី ABA ឬ លេខទូរស័ព្ទ Wing',
    detailPlaceholder: '012 345 678 / ABA 000 123 456',
  },
  {
    id: 'rew-tool-bag',
    titleKm: 'កាបូបឧបករណ៍ជាង (Heavy Duty Tool Bag)',
    titleEn: 'Heavy Duty HVAC Tool Bag',
    descriptionKm:
      'កាបូបក្រណាត់ក្រាស់ធន់ខ្ពស់ មានហោប៉ៅច្រើនសម្រាប់ដាក់ឧបករណ៍វាស់សម្ពាធ និងឧបករណ៍ជាង',
    pointsCost: 800,
    stock: 18,
    category: 'gear',
    imageKey: 'toolbag',
    image: heavyDutyToolBagImg,
  },
];

export const INITIAL_REDEMPTION_HISTORY: RedemptionRecord[] = [
  {
    id: 'red-202',
    technicianId: 'tech-dara-9041122',
    technicianName: 'Dara HVAC Master',
    rewardId: 'rew-tool-bag',
    rewardTitle: 'កាបូបឧបករណ៍ជាង (Heavy Duty Tool Bag)',
    pointsCost: 800,
    redeemedAt: '22 Nov 2026',
    referenceCode: 'GGEAR-91204',
    fulfillmentNote: 'Phnom Penh Branch Pickup',
    status: 'pending',
  },
  {
    id: 'red-201',
    technicianId: 'tech-sokha-8820419',
    technicianName: 'Sokha Tech',
    rewardId: 'rew-cash-10',
    rewardTitle: 'ប័ណ្ណសាច់ប្រាក់ $10 Cash Voucher',
    pointsCost: 500,
    redeemedAt: '14 Nov 2026',
    referenceCode: 'GGEAR-88412',
    fulfillmentNote: 'ABA 012 882 419',
    status: 'approved',
  },
];

export const R32_CHECKLIST_ITEMS: ChecklistItem[] = [
  {
    id: 'chk-vacuum',
    textKm: '១. បូមសូន្យ (Vacuuming) យ៉ាងតិច ១៥ នាទីរហូតដល់ -30 inHg',
    specNote: 'Target: -30 inHg (-760 mmHg) · Hold test 5 min',
  },
  {
    id: 'chk-flaring',
    textKm: '២. ពង្រីកមាត់ទុយោស្ពាន់ (Copper Pipe Flaring) ដោយប្រើក្បាល R32',
    specNote: 'R32 Torque Spec · Inspect smooth flare cone',
  },
  {
    id: 'chk-cbswitch',
    textKm: '៣. ប្រើប្រាស់ឌីសង់ទ័រ (CB Switch) ស្តង់ដារសមស្របតាមកម្លាំងសេះ HP',
    specNote: '1HP–1.5HP: 15A–20A CB · Proper Earth Grounding',
  },
];

export const INITIAL_TRAINING_VIDEOS: TrainingVideo[] = [
  {
    id: 'vid-s1-ep5',
    season: 1,
    episodeNumber: 5,
    titleKm: 'Ep. 5 — ស្តង់ដារបូមសូន្យ និង ការពង្រីកទុយោស្ពាន់ R32 សម្រាប់ Inverter',
    durationLabel: '22 Min',
    categoryLabel: 'Technical Video',
    summaryKm:
      'ការបង្ហាញផ្ទាល់ពីបច្ចេកទេសបូមសូន្យឱ្យអស់សំណើមដល់ -30 inHg និងការពង្រីកមាត់ទុយោស្ពាន់ R32 ដើម្បីការពារការលេចធ្លាយហ្គាស។',
    videoUrl: 'https://www.youtube.com/watch?v=aqz-KE-bpKQ',
    coverImage: racPodcastCoverImg,
  },
  {
    id: 'vid-s1-ep4',
    season: 1,
    episodeNumber: 4,
    titleKm: 'Ep. 4 — ការវិភាគកូដកំហុស LG Dual Inverter (CH05, CH38, CH21)',
    durationLabel: '18 Min',
    categoryLabel: 'Diagnostics Video',
    summaryKm:
      'របៀបត្រួតពិនិត្យខ្សែសញ្ញា Communication រវាង Indoor/Outdoor Unit និងវាស់សម្ពាធហ្គាស R32 នៅទីតាំងដំឡើង។',
    videoUrl: 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerBlazes.mp4',
    coverImage: racPodcastCoverImg,
  },
  {
    id: 'vid-s1-ep3',
    season: 1,
    episodeNumber: 3,
    titleKm: 'Ep. 3 — កម្រាស់ទុយោស្ពាន់ និង ប្រវែងស្តង់ដារ VM & S3 Series',
    durationLabel: '16 Min',
    categoryLabel: 'Installation Video',
    summaryKm:
      'ស្តង់ដារកម្រាស់ទុយោស្ពាន់ 0.8mm ការរុំអ៊ីសូឡង់ និងការគណនាបន្ថែមហ្គាស R32 នៅពេលប្រវែងទុយោលើស 7.5 ម៉ែត្រ។',
    videoUrl: 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerEscapes.mp4',
    coverImage: racPodcastCoverImg,
  },
];

export function createInitialClubState(): ClubState {
  return {
    promoBanner: { ...DEFAULT_PROMO_BANNER },
    promotions: [],
    racModels: LG_RAC_MODELS.map((m) => ({ ...m })),
    pointsTableModels: LG_RAC_MODELS.map((m, idx) => ({
      id: m.id,
      sortOrder: idx + 1,
      modelCode: m.code,
      hpLabel: m.capacity.replace(/\s+/g, ''),
      points: m.basePoints,
      bonusPoints: m.bonusPoints,
      isActive: true,
      racModelId: m.id,
    })),
    productSerials: [],
    installations: INITIAL_INSTALLATION_HISTORY.map((i) => ({ ...i })),
    rewards: REWARDS_CATALOG.map((r) => ({ ...r })),
    redemptions: INITIAL_REDEMPTION_HISTORY.map((r) => ({ ...r })),
    checklistItems: R32_CHECKLIST_ITEMS.map((c) => ({ ...c })),
    checkedChecklistByTech: {
      'tech-sokha-8820419': ['chk-vacuum'],
    },
    trainingVideos: INITIAL_TRAINING_VIDEOS.map((v) => ({ ...v })),
    technicians: DEFAULT_TECHNICIANS.map((t) => ({ ...t })),
  };
}

export function formatRacModelOptionLabel(model: RacModel): string {
  const ptsText =
    model.bonusPoints > 0
      ? `+${model.basePoints} pts + ${model.bonusPoints} bonus`
      : `+${model.basePoints} pts`;
  return `${model.name} — ${ptsText}`;
}
