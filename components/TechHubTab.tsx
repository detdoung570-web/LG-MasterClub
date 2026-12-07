'use client';

import { useEffect, useRef, useState } from 'react';
import Image from 'next/image';
import {
  Check,
  CheckCircle2,
  ClipboardCheck,
  Headphones,
  Pause,
  Play,
  RotateCcw,
  RotateCw,
  Volume2,
} from 'lucide-react';
import { R32_CHECKLIST_ITEMS } from '@/lib/clubData';
import type { PodcastEpisode } from '@/types/club';

interface TechHubTabProps {
  checkedChecklistIds: string[];
  onToggleChecklist: (itemId: string) => void;
  onResetChecklist: () => void;
  podcasts: PodcastEpisode[];
  onHapticSelection: () => void;
}

function formatDuration(seconds: number): string {
  const clamped = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export default function TechHubTab({
  checkedChecklistIds,
  onToggleChecklist,
  onResetChecklist,
  podcasts,
  onHapticSelection,
}: TechHubTabProps) {
  const [activeEpisodeId, setActiveEpisodeId] = useState<string>(
    podcasts[0]?.id ?? 'pod-s1-ep5'
  );
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [currentTime, setCurrentTime] = useState<number>(185);
  const [playbackRate, setPlaybackRate] = useState<number>(1);
  const audioCtxRef = useRef<AudioContext | null>(null);

  const activeEpisode =
    podcasts.find((ep) => ep.id === activeEpisodeId) ?? podcasts[0];

  const completedCount = R32_CHECKLIST_ITEMS.filter((item) =>
    checkedChecklistIds.includes(item.id)
  ).length;
  const totalCount = R32_CHECKLIST_ITEMS.length;
  const allCompleted = completedCount === totalCount;
  const checklistPercent = Math.round((completedCount / totalCount) * 100);

  // Subtle Web Audio confirmation tone on play/pause interaction
  const playSoftChime = (starting: boolean) => {
    try {
      const AudioContextClass =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      if (!AudioContextClass) return;

      if (!audioCtxRef.current) {
        audioCtxRef.current = new AudioContextClass();
      }
      const ctx = audioCtxRef.current;
      if (ctx.state === 'suspended') {
        void ctx.resume();
      }

      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(starting ? 520 : 390, ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(
        starting ? 660 : 310,
        ctx.currentTime + 0.08
      );
      gain.gain.setValueAtTime(0.035, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.11);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.12);
    } catch {
      // Ignore Web Audio restrictions
    }
  };

  useEffect(() => {
    if (!isPlaying || !activeEpisode) return;

    const intervalMs = Math.round(1000 / playbackRate);
    const timer = window.setInterval(() => {
      setCurrentTime((prev) => {
        if (prev + 1 >= activeEpisode.durationSeconds) {
          setIsPlaying(false);
          return activeEpisode.durationSeconds;
        }
        return prev + 1;
      });
    }, intervalMs);

    return () => window.clearInterval(timer);
  }, [isPlaying, playbackRate, activeEpisode]);

  const handleTogglePlay = () => {
    onHapticSelection();
    if (!isPlaying && activeEpisode && currentTime >= activeEpisode.durationSeconds) {
      setCurrentTime(0);
    }
    const nextState = !isPlaying;
    playSoftChime(nextState);
    setIsPlaying(nextState);
  };

  const handleSeek = (deltaSeconds: number) => {
    if (!activeEpisode) return;
    onHapticSelection();
    setCurrentTime((prev) =>
      Math.min(activeEpisode.durationSeconds, Math.max(0, prev + deltaSeconds))
    );
  };

  const handleSelectEpisode = (episode: PodcastEpisode) => {
    onHapticSelection();
    if (episode.id === activeEpisodeId) {
      handleTogglePlay();
      return;
    }
    setActiveEpisodeId(episode.id);
    setCurrentTime(0);
    playSoftChime(true);
    setIsPlaying(true);
  };

  const cyclePlaybackRate = () => {
    onHapticSelection();
    setPlaybackRate((prev) => (prev === 1 ? 1.25 : prev === 1.25 ? 1.5 : 1));
  };

  const progressPercent = activeEpisode
    ? Math.min(100, (currentTime / activeEpisode.durationSeconds) * 100)
    : 0;

  return (
    <div className="space-y-5">
      {/* Screen Header */}
      <div>
        <h2 className="text-[17px] font-bold text-white leading-snug">
          មជ្ឈមណ្ឌលបច្ចេកទេស &amp; Podcast
        </h2>
        <p className="mt-1 text-xs text-slate-400">
          ស្តង់ដារដំឡើងហ្គាស R32 និង កម្មវិធីសំឡេងបច្ចេកទេសសម្រាប់ជាងជំនាញ
        </p>
      </div>

      {/* Interactive Installation Standard Checklist */}
      <section
        aria-label="R32 installation standard checklist"
        className="rounded-2xl bg-[#151E32] border border-[#1E293B] p-4 space-y-3.5"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center shrink-0">
              <ClipboardCheck className="w-5 h-5 text-[#10B981]" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-white leading-snug">
                បញ្ជីត្រួតពិនិត្យស្តង់ដារដំឡើង R32
              </h3>
              <p className="text-[11px] text-slate-400 mt-0.5 tabular-nums">
                {allCompleted
                  ? 'ត្រួតពិនិត្យគ្រប់ស្តង់ដាររួចរាល់ (Ready for Handover)'
                  : `បានបញ្ចប់ ${completedCount}/${totalCount} ជំហាន`}
              </p>
            </div>
          </div>

          {completedCount > 0 && (
            <button
              type="button"
              onClick={() => {
                onHapticSelection();
                onResetChecklist();
              }}
              className="text-[11px] font-medium text-slate-400 hover:text-white px-2 py-1 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
            >
              កំណត់ឡើងវិញ
            </button>
          )}
        </div>

        {/* Checklist Progress Bar */}
        <div className="h-1.5 w-full rounded-full bg-[#0B1120] overflow-hidden">
          <div
            className="h-full rounded-full bg-gradient-to-r from-[#10B981] to-emerald-400 transition-all duration-200"
            style={{ width: `${checklistPercent}%` }}
          />
        </div>

        {/* Checkable Rows */}
        <div className="space-y-2.5">
          {R32_CHECKLIST_ITEMS.map((item) => {
            const isChecked = checkedChecklistIds.includes(item.id);
            return (
              <button
                key={item.id}
                type="button"
                role="checkbox"
                aria-checked={isChecked}
                onClick={() => {
                  onHapticSelection();
                  onToggleChecklist(item.id);
                }}
                className={`w-full text-left min-h-[60px] rounded-xl border p-3.5 flex items-start gap-3 transition-all active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#10B981] ${
                  isChecked
                    ? 'bg-[#0F2622] border-[#10B981]/45'
                    : 'bg-[#0B1120] border-[#1E293B] hover:border-slate-700'
                }`}
              >
                <span
                  aria-hidden="true"
                  className={`mt-0.5 w-5 h-5 rounded-md border flex items-center justify-center shrink-0 transition-colors ${
                    isChecked
                      ? 'bg-[#10B981] border-[#10B981] text-[#061310]'
                      : 'border-slate-600 bg-transparent'
                  }`}
                >
                  {isChecked && <Check className="w-3.5 h-3.5" strokeWidth={3} />}
                </span>

                <div className="flex-1 min-w-0">
                  <p
                    className={`text-[13px] font-medium leading-snug transition-colors ${
                      isChecked ? 'text-emerald-100 line-through decoration-emerald-500/60' : 'text-slate-100'
                    }`}
                  >
                    {item.textKm}
                  </p>
                  <p className="mt-1 text-[11px] font-mono text-slate-400">
                    {item.specNote}
                  </p>
                </div>
              </button>
            );
          })}
        </div>

        {allCompleted && (
          <div className="flex items-center gap-2 rounded-xl bg-emerald-500/10 border border-emerald-500/30 px-3 py-2 text-xs font-medium text-emerald-300">
            <CheckCircle2 className="w-4 h-4 text-[#10B981] shrink-0" />
            <span>ស្តង់ដារដំឡើង R32 ពេញលេញ ១០០% សម្រាប់ការធានាគុណភាព LG!</span>
          </div>
        )}
      </section>

      {/* Technical Podcast Player */}
      {activeEpisode && (
        <section
          aria-label="LG RAC Podcast Season 1 player"
          className="rounded-2xl bg-[#151E32] border border-[#1E293B] p-4 space-y-4"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Headphones className="w-4 h-4 text-[#E11D48]" />
              <h3 className="text-sm font-bold text-white">
                LG RAC Podcast Season 1
              </h3>
            </div>
            <button
              type="button"
              onClick={cyclePlaybackRate}
              className="px-2 py-0.5 rounded-md bg-[#0B1120] border border-[#1E293B] text-[11px] font-mono font-semibold text-slate-300 hover:text-white transition-colors"
            >
              {playbackRate}x
            </button>
          </div>

          {/* Featured Episode Card */}
          <div className="flex items-start gap-3.5">
            <div className="relative w-20 h-20 rounded-xl overflow-hidden border border-[#1E293B] shrink-0 bg-[#0B1120]">
              <Image
                src={activeEpisode.coverImage}
                alt={activeEpisode.titleKm}
                fill
                sizes="80px"
                referrerPolicy="no-referrer"
                className="object-cover"
              />
              {isPlaying && (
                <div
                  aria-hidden="true"
                  className="absolute inset-0 bg-black/45 flex items-center justify-center"
                >
                  <Volume2 className="w-5 h-5 text-[#E11D48]" />
                </div>
              )}
            </div>

            <div className="flex-1 min-w-0">
              <p className="text-[13.5px] font-bold text-white leading-snug">
                {activeEpisode.titleKm}
              </p>
              <p className="mt-1 text-xs text-slate-400">
                {activeEpisode.durationLabel} • {activeEpisode.categoryLabel}
              </p>
              <p className="mt-1.5 text-[11.5px] text-slate-300/90 leading-relaxed line-clamp-2">
                {activeEpisode.summaryKm}
              </p>
            </div>
          </div>

          {/* Scrubbable Progress Bar */}
          <div className="space-y-1.5">
            <div className="relative flex items-center">
              <div className="w-full h-1.5 rounded-full bg-[#0B1120] overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-[#A50034] to-[#E11D48] rounded-full"
                  style={{ width: `${progressPercent}%` }}
                />
              </div>
              <input
                type="range"
                aria-label="Podcast playback position"
                min={0}
                max={activeEpisode.durationSeconds}
                value={currentTime}
                onChange={(e) => setCurrentTime(Number(e.target.value))}
                className="absolute inset-0 w-full h-6 -top-2 opacity-0 cursor-pointer"
              />
            </div>

            <div className="flex items-center justify-between text-[11px] font-mono text-slate-400 tabular-nums">
              <span>{formatDuration(currentTime)}</span>
              <span>{formatDuration(activeEpisode.durationSeconds)}</span>
            </div>
          </div>

          {/* Audio Controls */}
          <div className="flex items-center justify-center gap-5 pt-0.5">
            <button
              type="button"
              onClick={() => handleSeek(-15)}
              aria-label="Rewind 15 seconds"
              className="min-w-[44px] min-h-[44px] rounded-full bg-[#0B1120] border border-[#1E293B] text-slate-300 hover:text-white flex items-center justify-center active:scale-95 transition-all"
            >
              <RotateCcw className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={handleTogglePlay}
              aria-label={isPlaying ? 'Pause podcast' : 'Play podcast'}
              className="w-14 h-14 rounded-full bg-gradient-to-br from-[#A50034] to-[#E11D48] text-white shadow-lg shadow-[#A50034]/35 flex items-center justify-center hover:brightness-110 active:scale-95 transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-offset-[#151E32] focus-visible:ring-[#E11D48]"
            >
              {isPlaying ? (
                <Pause className="w-6 h-6 fill-white" />
              ) : (
                <Play className="w-6 h-6 fill-white ml-0.5" />
              )}
            </button>

            <button
              type="button"
              onClick={() => handleSeek(15)}
              aria-label="Forward 15 seconds"
              className="min-w-[44px] min-h-[44px] rounded-full bg-[#0B1120] border border-[#1E293B] text-slate-300 hover:text-white flex items-center justify-center active:scale-95 transition-all"
            >
              <RotateCw className="w-4 h-4" />
            </button>
          </div>

          {/* Season 1 Playlist */}
          {podcasts.length > 1 && (
            <div className="pt-3 border-t border-[#1E293B] space-y-2">
              <p className="text-[11px] font-semibold text-slate-400">
                ភាគផ្សេងទៀតក្នុង Season 1
              </p>
              <div className="space-y-1.5">
                {podcasts.map((ep) => {
                  const selected = ep.id === activeEpisode.id;
                  return (
                    <button
                      key={ep.id}
                      type="button"
                      onClick={() => handleSelectEpisode(ep)}
                      className={`w-full text-left px-3 py-2.5 rounded-xl border flex items-center justify-between gap-2.5 transition-colors ${
                        selected
                          ? 'bg-[#0B1120] border-[#E11D48]/45 text-white'
                          : 'bg-[#0B1120]/50 border-transparent hover:border-[#1E293B] text-slate-300'
                      }`}
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-semibold truncate">{ep.titleKm}</p>
                        <p className="text-[11px] text-slate-400 mt-0.5">
                          {ep.durationLabel} • {ep.categoryLabel}
                        </p>
                      </div>
                      <span
                        className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 ${
                          selected
                            ? 'bg-[#E11D48] text-white'
                            : 'bg-[#151E32] text-slate-400'
                        }`}
                      >
                        {selected && isPlaying ? (
                          <Pause className="w-3.5 h-3.5 fill-current" />
                        ) : (
                          <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
                        )}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
