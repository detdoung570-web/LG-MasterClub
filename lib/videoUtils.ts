export type SafeVideoSource =
  | {
      kind: 'youtube';
      embedUrl: string;
      videoId: string;
    }
  | {
      kind: 'vimeo';
      embedUrl: string;
      videoId: string;
    }
  | {
      kind: 'html5';
      srcUrl: string;
    }
  | {
      kind: 'invalid';
      reason: string;
    };

const YOUTUBE_ID_REGEX = /^[a-zA-Z0-9_-]{11}$/;
const VIMEO_ID_REGEX = /^\d{4,12}$/;
const HTML5_VIDEO_EXT_REGEX = /\.(mp4|webm|ogg|m4v)(\?.*)?$/i;

/**
 * Extracts a validated 11-character YouTube video ID from standard watch,
 * youtu.be short links, embed, shorts, or live HTTPS URLs and converts it into
 * https://www.youtube.com/embed/VIDEO_ID.
 */
export function toYouTubeEmbedUrl(rawUrl: string): {
  videoId: string;
  embedUrl: string;
} | null {
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }

  if (parsed.protocol !== 'https:') {
    return null;
  }

  const host = parsed.hostname.toLowerCase();
  const isYouTubeHost =
    host === 'youtu.be' ||
    host === 'youtube.com' ||
    host === 'www.youtube.com' ||
    host === 'm.youtube.com' ||
    host === 'www.youtube-nocookie.com' ||
    host === 'youtube-nocookie.com';

  if (!isYouTubeHost) {
    return null;
  }

  let videoId = '';
  if (host === 'youtu.be') {
    videoId = parsed.pathname.replace(/^\/+/, '').split('/')[0] ?? '';
  } else if (parsed.pathname.startsWith('/embed/')) {
    videoId = parsed.pathname.replace('/embed/', '').split('/')[0] ?? '';
  } else if (parsed.pathname.startsWith('/shorts/')) {
    videoId = parsed.pathname.replace('/shorts/', '').split('/')[0] ?? '';
  } else if (parsed.pathname.startsWith('/live/')) {
    videoId = parsed.pathname.replace('/live/', '').split('/')[0] ?? '';
  } else {
    videoId = parsed.searchParams.get('v') ?? '';
  }

  if (!YOUTUBE_ID_REGEX.test(videoId)) {
    return null;
  }

  return {
    videoId,
    embedUrl: `https://www.youtube.com/embed/${videoId}`,
  };
}

/**
 * Strictly parses and sanitizes a training video URL.
 * Allows only https:// YouTube, Vimeo, or direct HTML5 video URLs.
 */
export function parseSafeVideoUrl(rawUrl: string): SafeVideoSource {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return {
      kind: 'invalid',
      reason: 'សូមបញ្ចូលតំណភ្ជាប់វីដេអូ (Video URL is required).',
    };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return {
      kind: 'invalid',
      reason: 'តំណភ្ជាប់វីដេអូមិនត្រឹមត្រូវទេ (Invalid URL format).',
    };
  }

  if (parsed.protocol !== 'https:') {
    return {
      kind: 'invalid',
      reason:
        'អនុញ្ញាតតែតំណភ្ជាប់ https:// ប៉ុណ្ណោះ (Only HTTPS video URLs are supported).',
    };
  }

  const host = parsed.hostname.toLowerCase();

  // YouTube (youtube.com/watch?v=..., youtu.be/..., shorts, embed, live)
  if (
    host === 'youtu.be' ||
    host === 'youtube.com' ||
    host === 'www.youtube.com' ||
    host === 'm.youtube.com' ||
    host === 'www.youtube-nocookie.com' ||
    host === 'youtube-nocookie.com'
  ) {
    const yt = toYouTubeEmbedUrl(trimmed);
    if (yt) {
      return {
        kind: 'youtube',
        videoId: yt.videoId,
        embedUrl: yt.embedUrl,
      };
    }

    return {
      kind: 'invalid',
      reason: 'លេខកូដវីដេអូ YouTube មិនត្រឹមត្រូវទេ (Invalid YouTube video ID).',
    };
  }

  // Vimeo
  if (
    host === 'vimeo.com' ||
    host === 'www.vimeo.com' ||
    host === 'player.vimeo.com'
  ) {
    const segments = parsed.pathname.split('/').filter(Boolean);
    const candidateId = segments[segments.length - 1] ?? '';
    if (VIMEO_ID_REGEX.test(candidateId)) {
      return {
        kind: 'vimeo',
        videoId: candidateId,
        embedUrl: `https://player.vimeo.com/video/${candidateId}`,
      };
    }
    return {
      kind: 'invalid',
      reason: 'លេខកូដវីដេអូ Vimeo មិនត្រឹមត្រូវទេ (Invalid Vimeo video ID).',
    };
  }

  // Direct HTML5 Video (.mp4 / .webm / .ogg / .m4v)
  if (HTML5_VIDEO_EXT_REGEX.test(parsed.pathname)) {
    return {
      kind: 'html5',
      srcUrl: parsed.toString(),
    };
  }

  return {
    kind: 'invalid',
    reason:
      'សូមប្រើតំណភ្ជាប់ YouTube, Vimeo ឬ ឯកសារ .mp4/.webm តាម HTTPS (Use YouTube, Vimeo, or HTTPS MP4/WebM URL).',
  };
}
