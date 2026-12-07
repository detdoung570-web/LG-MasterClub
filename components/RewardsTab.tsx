'use client';

import { useState } from 'react';
import Image from 'next/image';
import { CheckCircle2, Gift, Star, Ticket, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { REWARDS_CATALOG } from '@/lib/clubData';
import type { RedemptionRecord, RewardItem } from '@/types/club';

interface RewardsTabProps {
  currentPoints: number;
  redemptions: RedemptionRecord[];
  onRedeemReward: (payload: {
    rewardId: string;
    rewardTitle: string;
    pointsCost: number;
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
  redemptions,
  onRedeemReward,
  onHapticImpact,
}: RewardsTabProps) {
  const [selectedReward, setSelectedReward] = useState<RewardItem | null>(null);
  const [shirtSize, setShirtSize] = useState<string>('L');
  const [accountInput, setAccountInput] = useState<string>('');
  const [isRedeeming, setIsRedeeming] = useState<boolean>(false);
  const [modalError, setModalError] = useState<string | null>(null);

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
      rewardTitle: selectedReward.titleKm,
      pointsCost: selectedReward.pointsCost,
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
          <h2 className="text-[16px] font-bold text-white leading-snug">
            ហាងដោះដូររង្វាន់ (Rewards Catalog)
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            ដោះដូរពិន្ទុរបស់អ្នកជាមួយរង្វាន់ផ្លូវការ LG &amp; GGear
          </p>
        </div>

        <div className="shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#F59E0B]/15 border border-[#F59E0B]/40">
          <Star className="w-3.5 h-3.5 text-[#FBBF24] fill-[#FBBF24]" />
          <span className="text-xs font-bold text-[#FBBF24] font-mono tabular-nums whitespace-nowrap">
            {currentPoints.toLocaleString('en-US')} Pts
          </span>
        </div>
      </div>

      {/* Reward Cards List */}
      <section aria-label="Available rewards" className="space-y-3">
        {REWARDS_CATALOG.map((reward) => {
          const canAfford = currentPoints >= reward.pointsCost;

          return (
            <article
              key={reward.id}
              className="rounded-2xl bg-[#151E32] border border-[#1E293B] p-3.5 flex gap-3.5 items-stretch"
            >
              {/* Product Thumbnail */}
              <div className="relative w-24 h-24 rounded-xl overflow-hidden bg-[#0B1120] border border-[#1E293B] shrink-0">
                <Image
                  src={reward.image}
                  alt={reward.titleEn}
                  fill
                  sizes="96px"
                  referrerPolicy="no-referrer"
                  className="object-cover"
                />
              </div>

              {/* Details & Action */}
              <div className="flex-1 min-w-0 flex flex-col justify-between">
                <div>
                  <h3 className="text-[13.5px] font-bold text-white leading-snug">
                    {reward.titleKm}
                  </h3>
                  <p className="mt-1 text-[11.5px] text-slate-400 leading-relaxed line-clamp-2">
                    {reward.descriptionKm}
                  </p>
                </div>

                <div className="mt-3 flex items-center justify-between gap-2">
                  <div className="inline-flex items-center gap-1">
                    <Star className="w-3.5 h-3.5 text-[#FBBF24] fill-[#FBBF24]" />
                    <span className="text-sm font-bold text-[#FBBF24] font-mono tabular-nums">
                      {reward.pointsCost.toLocaleString('en-US')} Pts
                    </span>
                  </div>

                  <button
                    type="button"
                    disabled={!canAfford}
                    onClick={() => openConfirmModal(reward)}
                    className={`min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition-all active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E11D48] ${
                      canAfford
                        ? 'bg-gradient-to-r from-[#A50034] to-[#E11D48] text-white shadow-md shadow-[#A50034]/25 hover:brightness-110'
                        : 'bg-[#0B1120] border border-[#1E293B] text-slate-500 cursor-not-allowed'
                    }`}
                  >
                    {canAfford ? 'ដោះដូរ (Redeem)' : 'ពិន្ទុមិនគ្រប់'}
                  </button>
                </div>
              </div>
            </article>
          );
        })}
      </section>

      {/* Recent Redemptions Section */}
      {redemptions.length > 0 && (
        <section aria-label="Recent redemptions" className="space-y-2.5 pt-1">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-white">
              ប្រវត្តិដោះដូរថ្មីៗ (Redemption History)
            </h3>
            <span className="text-xs text-slate-400 tabular-nums">
              {redemptions.length} ប្រតិបត្តិការ
            </span>
          </div>

          <div className="space-y-2">
            {redemptions.slice(0, 5).map((item) => (
              <div
                key={item.id}
                className="rounded-xl bg-[#151E32]/80 border border-[#1E293B] px-3.5 py-3 flex items-center justify-between gap-3"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-8 h-8 rounded-lg bg-emerald-500/10 border border-emerald-500/25 flex items-center justify-center shrink-0">
                    <Ticket className="w-4 h-4 text-[#10B981]" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-white truncate">
                      {item.rewardTitle}
                    </p>
                    <p className="text-[11px] text-slate-400 font-mono truncate mt-0.5">
                      {item.referenceCode} • {item.redeemedAt}
                      {item.fulfillmentNote ? ` • ${item.fulfillmentNote}` : ''}
                    </p>
                  </div>
                </div>

                <span className="text-xs font-mono font-bold text-slate-300 tabular-nums shrink-0">
                  -{item.pointsCost} Pts
                </span>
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
            className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-end sm:items-center justify-center p-4"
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
              className="w-full max-w-sm rounded-3xl bg-[#151E32] border border-[#1E293B] p-5 shadow-2xl space-y-4"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-2">
                  <div className="w-9 h-9 rounded-xl bg-[#A50034]/20 border border-[#E11D48]/35 flex items-center justify-center">
                    <Gift className="w-4 h-4 text-[#E11D48]" />
                  </div>
                  <div>
                    <h3
                      id="redeem-modal-title"
                      className="text-sm font-bold text-white"
                    >
                      បញ្ជាក់ការដោះដូររង្វាន់
                    </h3>
                    <p className="text-[11px] text-slate-400">
                      Confirm Reward Redemption
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedReward(null)}
                  aria-label="Close modal"
                  className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Selected Reward Preview */}
              <div className="flex items-center gap-3 rounded-2xl bg-[#0B1120] border border-[#1E293B] p-3">
                <div className="relative w-14 h-14 rounded-xl overflow-hidden shrink-0 border border-[#1E293B]">
                  <Image
                    src={selectedReward.image}
                    alt={selectedReward.titleEn}
                    fill
                    sizes="56px"
                    referrerPolicy="no-referrer"
                    className="object-cover"
                  />
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-bold text-white leading-snug">
                    {selectedReward.titleKm}
                  </p>
                  <p className="text-xs font-mono font-bold text-[#FBBF24] mt-1 tabular-nums">
                    {selectedReward.pointsCost.toLocaleString('en-US')} Pts
                  </p>
                </div>
              </div>

              {/* Optional Fulfillment Detail */}
              {selectedReward.requiresDetail === 'size' && (
                <div className="space-y-1.5">
                  <p className="text-xs font-medium text-slate-300">
                    {selectedReward.detailLabelKm}
                  </p>
                  <div className="grid grid-cols-4 gap-2">
                    {SHIRT_SIZES.map((size) => (
                      <button
                        key={size}
                        type="button"
                        onClick={() => setShirtSize(size)}
                        className={`min-h-[40px] rounded-xl text-xs font-bold border transition-colors ${
                          shirtSize === size
                            ? 'bg-[#E11D48] border-[#E11D48] text-white'
                            : 'bg-[#0B1120] border-[#1E293B] text-slate-300 hover:border-slate-600'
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
                    className="block text-xs font-medium text-slate-300"
                  >
                    {selectedReward.detailLabelKm}
                  </label>
                  <input
                    id="voucher-account-input"
                    type="text"
                    value={accountInput}
                    onChange={(e) => setAccountInput(e.target.value)}
                    placeholder={selectedReward.detailPlaceholder}
                    className="w-full min-h-[44px] rounded-xl bg-[#0B1120] border border-[#1E293B] focus:border-[#E11D48] focus:outline-none px-3 text-xs text-white placeholder:text-slate-500"
                  />
                </div>
              )}

              {/* Points Math Breakdown */}
              <div className="rounded-xl bg-[#0B1120]/70 border border-[#1E293B] p-3 space-y-1.5 text-xs">
                <div className="flex justify-between text-slate-400">
                  <span>ពិន្ទុបច្ចុប្បន្ន</span>
                  <span className="font-mono tabular-nums text-slate-200">
                    {currentPoints.toLocaleString('en-US')} Pts
                  </span>
                </div>
                <div className="flex justify-between text-slate-400">
                  <span>ត្រូវកាត់ពិន្ទុ</span>
                  <span className="font-mono tabular-nums text-rose-400">
                    -{selectedReward.pointsCost.toLocaleString('en-US')} Pts
                  </span>
                </div>
                <div className="border-t border-[#1E293B] pt-1.5 flex justify-between font-semibold">
                  <span className="text-slate-200">ពិន្ទុនៅសល់</span>
                  <span className="font-mono tabular-nums text-[#10B981]">
                    {(currentPoints - selectedReward.pointsCost).toLocaleString('en-US')} Pts
                  </span>
                </div>
              </div>

              {modalError && (
                <p className="text-xs text-rose-400 font-medium">{modalError}</p>
              )}

              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  disabled={isRedeeming}
                  onClick={() => setSelectedReward(null)}
                  className="min-h-[44px] px-3 py-2.5 rounded-xl bg-[#0B1120] border border-[#1E293B] text-slate-300 text-xs font-semibold hover:bg-slate-800 transition-colors"
                >
                  បោះបង់ (Cancel)
                </button>
                <button
                  type="button"
                  disabled={isRedeeming}
                  onClick={handleConfirmRedeem}
                  className="min-h-[44px] px-3 py-2.5 rounded-xl bg-gradient-to-r from-[#A50034] to-[#E11D48] text-white text-xs font-bold hover:brightness-110 transition-all inline-flex items-center justify-center gap-1.5 disabled:opacity-60"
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
