'use client';

import { useState } from 'react';
import Image from 'next/image';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Film,
  Play,
  Video,
  X,
} from 'lucide-react';
import { scrollMainViewToTop } from '@/lib/scrollUtils';
import { parseSafeVideoUrl, toYouTubeEmbedUrl } from '@/lib/videoUtils';
import type { ChecklistItem, TrainingVideo } from '@/types/club';

interface TechHubTabProps {
  checklistItems: ChecklistItem[];
  checkedChecklistIds: string[];
  onToggleChecklist: (itemId: string) => void;
  onResetChecklist: () => void;
  trainingVideos: TrainingVideo[];
  isSyncing?: boolean;
  onHapticSelection: () => void;
}

// Helper to extract YouTube thumbnail automatically from any YouTube URL
function getYouTubeThumbnailUrl(url: string): string | null {
  const youtubeEmbed = toYouTubeEmbedUrl(url);
  if (!youtubeEmbed) return null;

  // Extract video ID from embedUrl (e.g. https://www.youtube.com/embed/VIDEO_ID?...)
  const match = youtubeEmbed.embedUrl.match(/\/embed\/([a-zA-Z0-9_-]{11})/);
  if (match && match[1]) {
    return `https://img.youtube.com/vi/${match[1]}/hqdefault.jpg`;
  }
  return null;
}

export default function TechHubTab({
  checklistItems,
  checkedChecklistIds,
  onToggleChecklist,
  onResetChecklist,
  trainingVideos,
  isSyncing = false,
  onHapticSelection,
}: TechHubTabProps) {
  const [playingVideoId, setPlayingVideoId] = useState<string | null>(null);

  const completedCount = checklistItems.filter((item) =>
    checkedChecklistIds.includes(item.id)
  ).length;
  const totalCount = checklistItems.length;
  const allCompleted = totalCount > 0 && completedCount === totalCount;
  const checklistPercent =
    totalCount > 0 ? Math.round((completedCount / totalCount) * 100) : 0;

  return (
    <div className="space-y-5">
      {/* Screen Header */}
      <div>
        <h2 className="text-[17px] font-bold text-slate-900 leading-snug">
          មជ្ឈមណ្ឌលបច្ចេកទេស &amp; វីដេអូបង្រៀន
        </h2>
        <p className="mt-1 text-xs text-slate-600">
          ស្តង់ដារដំឡើងហ្គាស R32 និង វីដេអូបណ្តុះបណ្តាលបច្ចេកទេស LG RAC
        </p>
      </div>

      {/* Dynamic Interactive Installation Standard Checklist */}
      <section
        aria-label="R32 installation standard checklist"
        className="rounded-2xl bg-white border border-[#d5e0ec] shadow-sm p-4 space-y-3.5"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-center shrink-0">
              <ClipboardCheck className="w-5 h-5 text-emerald-600" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-slate-900 leading-snug">
                បញ្ជីត្រួតពិនិត្យស្តង់ដារដំឡើង R32
              </h3>
              <p className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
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
              onDoubleClick={() => scrollMainViewToTop()}
              className="touch-manipulation text-[11px] font-medium text-slate-500 hover:text-[#2b5278] px-2 py-1 rounded-lg hover:bg-[#dfe6ed]/60 transition-colors whitespace-nowrap shrink-0"
            >
              កំណត់ឡើងវិញ
            </button>
          )}
        </div>

        {/* Progress Bar */}
        <div className="h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
          <div
            className="h-full rounded-full bg-emerald-600 transition-all duration-200"
            style={{ width: `${checklistPercent}%` }}
          />
        </div>

        {/* Checkable Rows */}
        {checklistItems.length === 0 ? (
          <p className="text-xs text-slate-500 text-center py-3">
            មិនទាន់មានធាតុត្រួតពិនិត្យនៅឡើយទេ
          </p>
        ) : (
          <div className="space-y-2.5">
            {checklistItems.map((item) => {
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
                  onDoubleClick={() => scrollMainViewToTop()}
                  className={`touch-manipulation w-full text-left min-h-[60px] rounded-xl border p-3.5 flex items-start gap-3 transition-all active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 ${
                    isChecked
                      ? 'bg-emerald-50 border-emerald-300'
                      : 'bg-slate-50 border-slate-200 hover:border-[#8da4bc]'
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className={`mt-0.5 w-5 h-5 rounded-md border flex items-center justify-center shrink-0 transition-colors ${
                      isChecked
                        ? 'bg-emerald-600 border-emerald-600 text-white'
                        : 'border-slate-300 bg-white'
                    }`}
                  >
                    {isChecked && <Check className="w-3.5 h-3.5" strokeWidth={3} />}
                  </span>

                  <div className="flex-1 min-w-0">
                    <p
                      className={`text-[13px] font-medium leading-snug transition-colors ${
                        isChecked
                          ? 'text-emerald-900 line-through decoration-emerald-500/60'
                          : 'text-slate-900'
                      }`}
                    >
                      {item.textKm}
                    </p>
                    {item.specNote && (
                      <p
                        className={`mt-1 text-[11px] font-mono ${
                          isChecked ? 'text-emerald-700/80' : 'text-slate-500'
                        }`}
                      >
                        {item.specNote}
                      </p>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        )}

        {allCompleted && (
          <div className="flex items-center gap-2 rounded-xl bg-emerald-50 border border-emerald-200 px-3 py-2 text-xs font-medium text-emerald-800">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>ស្តង់ដារដំឡើង R32 ពេញលេញ ១០០% សម្រាប់ការធានាគុណភាព LG!</span>
          </div>
        )}
      </section>

      {/* LG RAC Video Training Season 1 Section */}
      <section
        aria-label="LG RAC Video Training Season 1"
        className="space-y-3"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Video className="w-4 h-4 text-[#2b5278]" />
            <h3 className="text-[15px] font-bold text-slate-900">
              LG RAC Video Training Season 1
            </h3>
          </div>
          <span className="text-xs text-slate-500 tabular-nums">
            {trainingVideos.length} វីដេអូ
          </span>
        </div>

        {isSyncing && trainingVideos.length === 0 ? (
          <div className="rounded-2xl bg-white border border-[#d5e0ec] shadow-sm p-6 text-center text-xs text-slate-500">
            កំពុងទាញយកវីដេអូបង្រៀនពី Supabase... (Loading videos...)
          </div>
        ) : trainingVideos.length === 0 ? (
          <div className="rounded-2xl bg-white border border-[#d5e0ec] shadow-sm p-6 text-center text-xs text-slate-500">
            មិនទាន់មានវីដេអូបង្រៀននៅឡើយទេ
          </div>
        ) : (
          <div className="space-y-3">
            {trainingVideos.map((video) => {
              const isOpen = playingVideoId === video.id;
              const youtubeEmbed = toYouTubeEmbedUrl(video.videoUrl);
              const parsedSource = parseSafeVideoUrl(video.videoUrl);
              const youtubeThumbnail = getYouTubeThumbnailUrl(video.videoUrl);
              const thumbnailSrc = youtubeThumbnail || video.coverImage;

              return (
                <article
                  key={video.id}
                  className={`rounded-2xl bg-white border shadow-sm overflow-hidden transition-colors ${
                    isOpen ? 'border-[#2b5278]' : 'border-[#d5e0ec]'
                  }`}
                >
                  {/* Embedded Responsive Player inside Active Card */}
                  {isOpen && (
                    <div className="bg-slate-950 border-b border-slate-200">
                      {youtubeEmbed ? (
                        <div className="relative w-full aspect-video">
                          <iframe
                            src={youtubeEmbed.embedUrl}
                            title={video.titleKm}
                            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                            allowFullScreen
                            referrerPolicy="strict-origin-when-cross-origin"
                            className="absolute inset-0 w-full h-full border-0"
                          />
                        </div>
                      ) : parsedSource.kind === 'vimeo' ? (
                        <div className="relative w-full aspect-video">
                          <iframe
                            src={parsedSource.embedUrl}
                            title={video.titleKm}
                            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                            allowFullScreen
                            referrerPolicy="strict-origin-when-cross-origin"
                            className="absolute inset-0 w-full h-full border-0"
                          />
                        </div>
                      ) : parsedSource.kind === 'html5' ? (
                        <video
                          key={parsedSource.srcUrl}
                          src={parsedSource.srcUrl}
                          controls
                          playsInline
                          preload="metadata"
                          className="w-full aspect-video bg-black"
                        />
                      ) : (
                        <div className="aspect-video flex flex-col items-center justify-center p-4 text-center bg-slate-50 text-slate-700">
                          <AlertCircle className="w-6 h-6 text-rose-600 mb-2" />
                          <p className="text-xs font-semibold text-slate-900">
                            មិនអាចបើកតំណភ្ជាប់វីដេអូនេះបានទេ
                          </p>
                          <p className="text-[11px] text-slate-500 mt-1">
                            {parsedSource.kind === 'invalid'
                              ? parsedSource.reason
                              : 'តំណភ្ជាប់វីដេអូមិនត្រឹមត្រូវទេ'}
                          </p>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Episode Card Body */}
                  <div className="p-3.5 space-y-2.5">
                    <div className="flex items-start gap-3">
                      {!isOpen && (
                        <button
                          type="button"
                          onClick={() => {
                            onHapticSelection();
                            setPlayingVideoId(video.id);
                          }}
                          onDoubleClick={() => scrollMainViewToTop()}
                          aria-label={`Play ${video.titleKm}`}
                          className="touch-manipulation relative w-24 h-16 rounded-xl overflow-hidden border border-[#8da4bc]/60 bg-slate-900 shrink-0 group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2b5278]"
                        >
                          {thumbnailSrc ? (
                            <Image
                              src={thumbnailSrc}
                              alt={video.titleKm}
                              fill
                              sizes="96px"
                              unoptimized
                              referrerPolicy="no-referrer"
                              className="object-cover group-hover:scale-105 transition-transform"
                            />
                          ) : (
                            <div className="w-full h-full flex items-center justify-center text-slate-400">
                              <Film className="w-6 h-6" />
                            </div>
                          )}
                          <div className="absolute inset-0 bg-slate-900/30 flex items-center justify-center">
                            <span className="w-8 h-8 rounded-full bg-[#2b5278] text-white flex items-center justify-center shadow-md">
                              <Play className="w-3.5 h-3.5 fill-white ml-0.5" />
                            </span>
                          </div>
                        </button>
                      )}

                      <div className="flex-1 min-w-0">
                        <div className="flex items-start justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              onHapticSelection();
                              setPlayingVideoId(isOpen ? null : video.id);
                            }}
                            onDoubleClick={() => scrollMainViewToTop()}
                            className="touch-manipulation text-left text-[13.5px] font-bold text-slate-900 hover:text-[#2b5278] leading-snug transition-colors"
                          >
                            {video.titleKm}
                          </button>

                          {isOpen && (
                            <button
                              type="button"
                              onClick={() => setPlayingVideoId(null)}
                              onDoubleClick={() => scrollMainViewToTop()}
                              aria-label="Close video player"
                              className="touch-manipulation min-w-[32px] min-h-[32px] rounded-lg bg-[#e8eff5] border border-[#b8c7d9] text-[#1e293b] hover:bg-[#dfe6ed] flex items-center justify-center shrink-0 transition-colors"
                            >
                              <X className="w-4 h-4" />
                            </button>
                          )}
                        </div>

                        <div className="mt-1 flex items-center gap-2 text-[11.5px] text-slate-500">
                          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#e8eff5] border border-[#b8c7d9] text-[#1e293b] font-semibold text-[10.5px]">
                            <Clock className="w-3 h-3 text-[#2b5278]" />
                            <span>{video.durationLabel}</span>
                          </span>
                          <span aria-hidden="true">•</span>
                          <span>{video.categoryLabel}</span>
                        </div>
                      </div>
                    </div>

                    {video.summaryKm && (
                      <p className="text-xs text-slate-600 leading-relaxed">
                        {video.summaryKm}
                      </p>
                    )}

                    {!isOpen && (
                      <button
                        type="button"
                        onClick={() => {
                          onHapticSelection();
                          setPlayingVideoId(video.id);
                        }}
                        onDoubleClick={() => scrollMainViewToTop()}
                        className="touch-manipulation w-full min-h-[40px] rounded-xl bg-[#e8eff5] hover:bg-[#dfe6ed] border border-[#b8c7d9] text-xs font-bold text-[#1e293b] flex items-center justify-center gap-1.5 shadow-2xs transition-all"
                      >
                        <Play className="w-3.5 h-3.5 fill-[#2b5278] text-[#2b5278]" />
                        <span>ទស្សនាវីដេអូបង្រៀន (Watch Video)</span>
                      </button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
