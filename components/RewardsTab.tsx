'use client';

import { useState } from 'react';
import Image from 'next/image';
import {
  CheckCircle2,
  Clock,
  Gift,
  Star,
  Ticket,
  X,
  XCircle,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { formatPointsValue } from '@/lib/pointsUtils';
import { scrollMainViewToTop } from '@/lib/scrollUtils';
import type { RedemptionRecord, RewardItem } from '@/types/club';

interface RewardsTabProps {
  currentPoints: number;
  rewards: RewardItem[];
  redemptions: RedemptionRecord[];
  onRedeemReward: (payload: {
    rewardId: string;
    fulfillmentNote?: string;
  }) => Promise<{
    success: boolean;
    error?: string;
    redemption?: RedemptionRecord;
  }>;
  onHapticImpact: (style?: 'light' | 'medium' | 'heavy') => void;
}

const SHIRT_SIZES = ['M', 'L', 'XL', 'XXL'];

export default function RewardsTab({
  currentPoints,
  rewards,
  redemptions,
  onRedeemReward,
  onHapticImpact,
}: RewardsTabProps) {
  const [selectedReward, setSelectedReward] = useState<RewardItem | null>(null);
  const [shirtSize, setShirtSize] = useState<string>('L');
  const [accountInput, setAccountInput] = useState<string>('');
  const [isRedeeming, setIsRedeeming] = useState<boolean>(false);
  const [modalError, setModalError] = useState<string | null>(null);
  const [failedImageIds, setFailedImageIds] = useState<Record<string, boolean>>({});

  const openConfirmModal = (reward: RewardItem) => {
    onHapticImpact('light');
    setModalError(null);
    setAccountInput('');
    setShirtSize('L');
    setSelectedReward(reward);
  };

  const handleConfirmRedeem = async () => {
    if (!selectedReward) return;
    setModalError(null);

    if (currentPoints < selectedReward.pointsCost) {
      setModalError('ពិន្ទុរបស់អ្នកមិនគ្រប់គ្រាន់ទេ (Insufficient points).');
      return;
    }

    let fulfillmentNote: string | undefined;
    if (selectedReward.requiresDetail === 'size') {
      fulfillmentNote = `Size ${shirtSize}`;
    } else if (selectedReward.requiresDetail === 'phone') {
      fulfillmentNote = accountInput.trim()
        ? `Account: ${accountInput.trim()}`
        : 'ABA / Wing Instant Transfer';
    }

    setIsRedeeming(true);
    const result = await onRedeemReward({
      rewardId: selectedReward.id,
      fulfillmentNote,
    });
    setIsRedeeming(false);

    if (!result.success) {
      setModalError(result.error ?? 'មិនអាចដោះដូររង្វាន់បានទេ។');
      return;
    }

    setSelectedReward(null);
  };

  return (
    <div className="space-y-5">
      {/* Header Row with Current User Points */}
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-[16px] font-bold text-slate-900 leading-snug">
            រង្វាន់ (Rewards Catalog)
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            ដោះដូរពិន្ទុរបស់អ្នកជាមួយរង្វាន់ផ្លូវការ LG &amp; GGear
          </p>
        </div>

        <div className="shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-[#8da4bc] shadow-2xs">
          <Star className="w-3.5 h-3.5 text-[#2b5278] fill-[#2b5278]" />
          <span className="text-xs font-bold text-[#1e293b] font-mono tabular-nums whitespace-nowrap">
            {formatPointsValue(currentPoints)} Pts
          </span>
        </div>
      </div>

      {/* Dynamic Reward Cards List */}
      <section aria-label="Available rewards" className="space-y-3">
        {rewards.length === 0 ? (
          <div className="rounded-2xl bg-white border border-[#8da4bc]/50 shadow-sm p-6 text-center text-xs text-slate-500">
            មិនទាន់មានរង្វាន់នៅក្នុងបញ្ជីនៅឡើយទេ
          </div>
        ) : (
          rewards.map((reward) => {
            const inStock = reward.stock > 0;
            const canAfford = currentPoints >= reward.pointsCost && inStock;

            return (
              <article
                key={reward.id}
                className="rounded-2xl bg-white border border-[#8da4bc]/50 shadow-sm p-3.5 flex gap-3.5 items-stretch"
              >
                {/* Product Thumbnail or Styled Fallback */}
                <div className="relative w-24 h-24 rounded-xl overflow-hidden bg-[#e8eff5] border border-[#b8c7d9] shrink-0 flex items-center justify-center">
                  {reward.image && !failedImageIds[reward.id] ? (
                    <Image
                      src={reward.image}
                      alt={reward.titleEn || reward.titleKm}
                      fill
                      sizes="96px"
                      unoptimized
                      referrerPolicy="no-referrer"
                      onError={() =>
                        setFailedImageIds((prev) => ({ ...prev, [reward.id]: true }))
                      }
                      className="object-cover"
                    />
                  ) : (
                    <div className="flex flex-col items-center justify-center text-[#2b5278]">
                      <Gift className="w-7 h-7" strokeWidth={1.8} />
                    </div>
                  )}
                </div>

                {/* Details & Action */}
                <div className="flex-1 min-w-0 flex flex-col justify-between">
                  <div>
                    <h3 className="text-[13.5px] font-bold text-slate-900 leading-snug">
                      {reward.titleKm}
                    </h3>
                    <p className="mt-1 text-[11.5px] text-slate-600 leading-relaxed line-clamp-2">
                      {reward.descriptionKm}
                    </p>
                  </div>

                  <div className="mt-3 flex items-center justify-between gap-2">
                    <div>
                      <div className="inline-flex items-center gap-1">
                        <Star className="w-3.5 h-3.5 text-[#2b5278] fill-[#2b5278]" />
                        <span className="text-sm font-bold text-[#2b5278] font-mono tabular-nums">
                          {formatPointsValue(reward.pointsCost)} Pts
                        </span>
                      </div>
                      <p className="text-[10.5px] text-slate-500 font-mono tabular-nums">
                        {inStock ? `ស្តុកនៅសល់: ${reward.stock}` : 'អស់ស្តុក (Out of Stock)'}
                      </p>
                    </div>

                    <button
                      type="button"
                      disabled={!canAfford}
                      onClick={() => openConfirmModal(reward)}
                      onDoubleClick={() => scrollMainViewToTop()}
                      className={`touch-manipulation min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition-all active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2b5278] ${
                        canAfford
                          ? 'bg-[#2b5278] hover:bg-[#1e3a5f] text-white shadow-sm shadow-[#2b5278]/20'
                          : 'bg-slate-100 border border-slate-200 text-slate-400 cursor-not-allowed'
                      }`}
                    >
                      {!inStock
                        ? 'អស់ស្តុក'
                        : canAfford
                          ? 'ដោះដូរ (Redeem)'
                          : 'ពិន្ទុមិនគ្រប់'}
                    </button>
                  </div>
                </div>
              </article>
            );
          })
        )}
      </section>

      {/* Technician Redemption Requests History */}
      {redemptions.length > 0 && (
        <section aria-label="Recent redemptions" className="space-y-2.5 pt-1">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900">
              ប្រវត្តិដោះដូរថ្មីៗ (Redemption Requests)
            </h3>
            <span className="text-xs text-slate-500 tabular-nums">
              {redemptions.length} ប្រតិបត្តិការ
            </span>
          </div>

          <div className="space-y-2">
            {redemptions.slice(0, 6).map((item) => (
              <div
                key={item.id}
                className="rounded-xl bg-white border border-[#8da4bc]/50 shadow-sm px-3.5 py-3 flex items-center justify-between gap-3"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-8 h-8 rounded-lg bg-[#ebf0f4] border border-[#8da4bc] flex items-center justify-center shrink-0">
                    <Ticket className="w-4 h-4 text-[#2b5278]" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-slate-900 truncate">
                      {item.rewardTitle}
                    </p>
                    <p className="text-[11px] text-slate-500 font-mono truncate mt-0.5">
                      {item.referenceCode} • {item.redeemedAt}
                    </p>
                  </div>
                </div>

                <div className="text-right shrink-0">
                  <span className="text-xs font-mono font-bold text-slate-800 tabular-nums block">
                    -{formatPointsValue(item.pointsCost)} Pts
                  </span>
                  {item.status === 'approved' ? (
                    <span className="inline-flex items-center gap-1 text-[10.5px] font-semibold text-emerald-700 mt-0.5">
                      <CheckCircle2 className="w-3 h-3" />
                      <span>Approved / Paid</span>
                    </span>
                  ) : item.status === 'rejected' ? (
                    <span className="inline-flex items-center gap-1 text-[10.5px] font-semibold text-rose-700 mt-0.5">
                      <XCircle className="w-3 h-3" />
                      <span>Rejected</span>
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-[10.5px] font-semibold text-[#2b5278] mt-0.5">
                      <Clock className="w-3 h-3" />
                      <span>Pending</span>
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Confirmation Modal */}
      <AnimatePresence>
        {selectedReward && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-sm flex items-end sm:items-center justify-center p-4"
            onClick={() => !isRedeeming && setSelectedReward(null)}
          >
            <motion.div
              initial={{ opacity: 0, y: 24, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 16, scale: 0.96 }}
              transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
              onClick={(e) => e.stopPropagation()}
              role="dialog"
              aria-modal="true"
              aria-labelledby="redeem-modal-title"
              className="w-full max-w-sm rounded-3xl bg-white border border-[#8da4bc]/60 p-5 shadow-2xl space-y-4"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-2">
                  <div className="w-9 h-9 rounded-xl bg-[#e8eff5] border border-[#b8c7d9] flex items-center justify-center">
                    <Gift className="w-4 h-4 text-[#2b5278]" />
                  </div>
                  <div>
                    <h3
                      id="redeem-modal-title"
                      className="text-sm font-bold text-slate-900"
                    >
                      បញ្ជាក់ការដោះដូររង្វាន់
                    </h3>
                    <p className="text-[11px] text-slate-500">
                      Confirm Reward Redemption
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedReward(null)}
                  onDoubleClick={() => scrollMainViewToTop()}
                  aria-label="Close modal"
                  className="touch-manipulation min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg text-slate-400 hover:text-[#2b5278] hover:bg-[#dfe6ed]/50 transition-colors"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="flex items-center gap-3 rounded-2xl bg-[#e8eff5] border border-[#b8c7d9] p-3">
                <div className="relative w-14 h-14 rounded-xl overflow-hidden shrink-0 border border-[#b8c7d9] flex items-center justify-center bg-white">
                  {selectedReward.image && !failedImageIds[selectedReward.id] ? (
                    <Image
                      src={selectedReward.image}
                      alt={selectedReward.titleEn || selectedReward.titleKm}
                      fill
                      sizes="56px"
                      unoptimized
                      referrerPolicy="no-referrer"
                      onError={() =>
                        setFailedImageIds((prev) => ({
                          ...prev,
                          [selectedReward.id]: true,
                        }))
                      }
                      className="object-cover"
                    />
                  ) : (
                    <Gift className="w-6 h-6 text-[#2b5278]" />
                  )}
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-bold text-slate-900 leading-snug">
                    {selectedReward.titleKm}
                  </p>
                  <p className="text-xs font-mono font-bold text-[#2b5278] mt-1 tabular-nums">
                    {formatPointsValue(selectedReward.pointsCost)} Pts
                  </p>
                </div>
              </div>

              {selectedReward.requiresDetail === 'size' && (
                <div className="space-y-1.5">
                  <p className="text-xs font-semibold text-slate-700">
                    {selectedReward.detailLabelKm}
                  </p>
                  <div className="grid grid-cols-4 gap-2">
                    {SHIRT_SIZES.map((size) => (
                      <button
                        key={size}
                        type="button"
                        onClick={() => setShirtSize(size)}
                        onDoubleClick={() => scrollMainViewToTop()}
                        className={`touch-manipulation min-h-[40px] rounded-xl text-xs font-bold border transition-all ${
                          shirtSize === size
                            ? 'bg-[#2b5278] border-[#2b5278] text-white shadow-xs'
                            : 'bg-slate-50 border-slate-300 text-slate-700 hover:border-[#b8c7d9]'
                        }`}
                      >
                        {size}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {selectedReward.requiresDetail === 'phone' && (
                <div className="space-y-1.5">
                  <label
                    htmlFor="voucher-account-input"
                    className="block text-xs font-semibold text-slate-700"
                  >
                    {selectedReward.detailLabelKm}
                  </label>
                  <input
                    id="voucher-account-input"
                    type="text"
                    value={accountInput}
                    onChange={(e) => setAccountInput(e.target.value)}
                    placeholder={selectedReward.detailPlaceholder}
                    className="w-full min-h-[44px] rounded-xl bg-slate-50 border border-slate-300 text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-[#2b5278] focus:outline-none focus:ring-1 focus:ring-[#2b5278] px-3 text-xs transition-colors"
                  />
                </div>
              )}

              <div className="rounded-xl bg-[#e8eff5] border border-[#b8c7d9] p-3 space-y-1.5 text-xs">
                <div className="flex justify-between text-slate-600">
                  <span>ពិន្ទុបច្ចុប្បន្ន</span>
                  <span className="font-mono tabular-nums text-slate-900 font-medium">
                    {formatPointsValue(currentPoints)} Pts
                  </span>
                </div>
                <div className="flex justify-between text-slate-600">
                  <span>ត្រូវកាត់ពិន្ទុ</span>
                  <span className="font-mono tabular-nums text-[#2b5278] font-bold">
                    -{formatPointsValue(selectedReward.pointsCost)} Pts
                  </span>
                </div>
                <div className="border-t border-[#b8c7d9] pt-1.5 flex justify-between font-semibold">
                  <span className="text-slate-900">ពិន្ទុនៅសល់</span>
                  <span className="font-mono tabular-nums text-emerald-700 font-bold">
                    {formatPointsValue(currentPoints - selectedReward.pointsCost)} Pts
                  </span>
                </div>
              </div>

              {modalError && (
                <p className="text-xs text-rose-700 font-medium">{modalError}</p>
              )}

              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  disabled={isRedeeming}
                  onClick={() => setSelectedReward(null)}
                  onDoubleClick={() => scrollMainViewToTop()}
                  className="touch-manipulation min-h-[44px] px-3 py-2.5 rounded-xl bg-[#e8eff5] hover:bg-[#dce6f0] border border-[#b8c7d9] text-[#1e293b] text-xs font-bold transition-all"
                >
                  បោះបង់ (Cancel)
                </button>
                <button
                  type="button"
                  disabled={isRedeeming}
                  onClick={handleConfirmRedeem}
                  onDoubleClick={() => scrollMainViewToTop()}
                  className="touch-manipulation min-h-[44px] px-3 py-2.5 rounded-xl bg-[#2b5278] hover:bg-[#1e3a5f] text-white text-xs font-bold shadow-sm transition-all inline-flex items-center justify-center gap-1.5 disabled:opacity-60"
                >
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>{isRedeeming ? 'កំពុងដំណើរការ...' : 'បញ្ជាក់ដោះដូរ'}</span>
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
