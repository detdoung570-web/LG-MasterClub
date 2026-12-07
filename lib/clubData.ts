import lgOfficialPoloImg from '@/src/assets/images/lg_official_polo_1796632953397.jpg';
import cashVoucherCardImg from '@/src/assets/images/cash_voucher_card_1796632952613.jpg';
import heavyDutyToolBagImg from '@/src/assets/images/heavy_duty_tool_bag_1796632954689.jpg';
import racPodcastCoverImg from '@/src/assets/images/rac_podcast_cover_1796632954335.jpg';
import type {
  ChecklistItem,
  InstallationRecord,
  PodcastEpisode,
  RacModel,
  RedemptionRecord,
  RewardItem,
  TechnicianProfile,
} from '@/types/club';

export const DEFAULT_TECHNICIAN_PROFILE: TechnicianProfile = {
  id: 'tech-sokha-8820419',
  telegramId: 8820419,
  displayName: 'Sokha Tech',
  username: 'sokha_hvac',
  roleBadgeKm: 'ជាង',
  tierLabelKm: 'អ្នកដំឡើងជំនាញ VIP (Gold Tier)',
  tierName: 'Gold Tier',
  points: 1250,
  totalInstallations: 18,
  totalRedeemed: 3,
};

export const LG_RAC_MODELS: RacModel[] = [
  {
    code: 'VM092C8.J0',
    name: 'LG Inverter VM Series 1HP (VM092C8.J0) — +150 pts + 150 bonus',
    series: 'VM Series',
    capacity: '1.0 HP',
    basePoints: 150,
    bonusPoints: 150,
    serialPrefix: 'LG-VM092C8',
    isDoublePromo: true,
  },
  {
    code: 'VM122C8.J0',
    name: 'LG Inverter VM Series 1.5HP (VM122C8.J0) — +150 pts + 150 bonus',
    series: 'VM Series',
    capacity: '1.5 HP',
    basePoints: 150,
    bonusPoints: 150,
    serialPrefix: 'LG-VM122C8',
    isDoublePromo: true,
  },
  {
    code: 'S3-Q12JA3AA',
    name: 'LG Dualcool S3 Series 1.5HP (S3-Q12JA3AA) — +200 pts',
    series: 'S3 Series',
    capacity: '1.5 HP',
    basePoints: 200,
    bonusPoints: 0,
    serialPrefix: 'LG-S3Q12JA',
    isDoublePromo: false,
  },
  {
    code: 'S3-Q09JA3AA',
    name: 'LG Dualcool S3 Series 1HP (S3-Q09JA3AA) — +150 pts + 150 bonus',
    series: 'S3 Series',
    capacity: '1.0 HP',
    basePoints: 150,
    bonusPoints: 150,
    serialPrefix: 'LG-S3Q09JA',
    isDoublePromo: true,
  },
  {
    code: 'S3-Q18KL31A',
    name: 'LG Dualcool S3 Series 2HP (S3-Q18KL31A) — +150 pts + 150 bonus',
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
    modelCode: 'VM122C8.J0',
    modelName: 'LG Inverter VM Series 1.5HP',
    serialNumber: 'LG-VM122C8-6834',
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
    descriptionKm: 'អាវយឺតសាច់ត្រជាក់ផ្លូវការ LG Master Club សម្រាប់ការងារដំឡើងប្រចាំថ្ងៃ',
    pointsCost: 300,
    category: 'apparel',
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
    category: 'voucher',
    image: cashVoucherCardImg,
    requiresDetail: 'phone',
    detailLabelKm: 'លេខគណនី ABA ឬ លេខទូរស័ព្ទ Wing',
    detailPlaceholder: '012 345 678 / ABA 000 123 456',
  },
  {
    id: 'rew-tool-bag',
    titleKm: 'កាបូបឧបករណ៍ជាង (Heavy Duty Tool Bag)',
    titleEn: 'Heavy Duty HVAC Tool Bag',
    descriptionKm: 'កាបូបក្រណាត់ក្រាស់ធន់ខ្ពស់ មានហោប៉ៅច្រើនសម្រាប់ដាក់ឧបករណ៍វាស់សម្ពាធ និងឧបករណ៍ជាង',
    pointsCost: 800,
    category: 'gear',
    image: heavyDutyToolBagImg,
  },
];

export const INITIAL_REDEMPTION_HISTORY: RedemptionRecord[] = [
  {
    id: 'red-201',
    rewardId: 'rew-cash-10',
    rewardTitle: 'ប័ណ្ណសាច់ប្រាក់ $10 Cash Voucher',
    pointsCost: 500,
    redeemedAt: '14 Nov 2026',
    referenceCode: 'GGEAR-88412',
    fulfillmentNote: 'ABA Transfer Verified',
  },
];

export const R32_CHECKLIST_ITEMS: ChecklistItem[] = [
  {
    id: 'chk-vacuum',
    stepNumberKm: '១',
    textKm: '១. បូមសូន្យ (Vacuuming) យ៉ាងតិច ១៥ នាទីរហូតដល់ -30 inHg',
    specNote: 'Target: -30 inHg (-760 mmHg) · Hold test 5 min',
  },
  {
    id: 'chk-flaring',
    stepNumberKm: '២',
    textKm: '២. ពង្រីកមាត់ទុយោស្ពាន់ (Copper Pipe Flaring) ដោយប្រើក្បាល R32',
    specNote: 'R32 Torque Spec · Inspect smooth flare cone',
  },
  {
    id: 'chk-cbswitch',
    stepNumberKm: '៣',
    textKm: '៣. ប្រើប្រាស់ឌីសង់ទ័រ (CB Switch) ស្តង់ដារសមស្របតាមកម្លាំងសេះ HP',
    specNote: '1HP–1.5HP: 15A–20A CB · Proper Earth Grounding',
  },
];

export const PODCAST_EPISODES: PodcastEpisode[] = [
  {
    id: 'pod-s1-ep5',
    season: 1,
    episodeNumber: 5,
    titleKm: 'Ep. 5 — ស្តង់ដារបូមសូន្យ និង ការពង្រីកទុយោស្ពាន់ R32 សម្រាប់ Inverter',
    durationLabel: '22 Min',
    durationSeconds: 22 * 60,
    categoryLabel: 'Technical',
    summaryKm: 'បច្ចេកទេសបូមសូន្យឱ្យអស់សំណើម និងការពារការលេចធ្លាយហ្គាស R32 សម្រាប់ម៉ាស៊ីន LG Dual Inverter។',
    coverImage: racPodcastCoverImg,
  },
  {
    id: 'pod-s1-ep4',
    season: 1,
    episodeNumber: 4,
    titleKm: 'Ep. 4 — ការវិភាគកូដកំហុស LG Inverter (CH05, CH38, CH21)',
    durationLabel: '18 Min',
    durationSeconds: 18 * 60,
    categoryLabel: 'Diagnostics',
    summaryKm: 'របៀបត្រួតពិនិត្យខ្សែសញ្ញា Communication និងកម្រិតហ្គាសឱ្យបានត្រឹមត្រូវនៅទីតាំងដំឡើង។',
    coverImage: racPodcastCoverImg,
  },
  {
    id: 'pod-s1-ep3',
    season: 1,
    episodeNumber: 3,
    titleKm: 'Ep. 3 — ការជ្រើសរើសកម្រាស់ទុយោស្ពាន់ និង ប្រវែងស្តង់ដារ VM & S3 Series',
    durationLabel: '16 Min',
    durationSeconds: 16 * 60,
    categoryLabel: 'Installation',
    summaryKm: 'ស្តង់ដារកម្រាស់ទុយោស្ពាន់ 0.8mm និងការបន្ថែមហ្គាស R32 នៅពេលប្រវែងលើស 7.5 ម៉ែត្រ។',
    coverImage: racPodcastCoverImg,
  },
];
