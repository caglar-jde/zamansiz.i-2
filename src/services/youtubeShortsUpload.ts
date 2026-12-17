export type YouTubePrivacyStatus = 'private' | 'unlisted' | 'public';

export interface YouTubeShortsUploadMetadataInput {
  title: string;
  description: string;
  hashtags?: string[];
  privacyStatus: YouTubePrivacyStatus;
  /** Optional ISO-8601 future timestamp for scheduled publishing (forces privacyStatus='private'). */
  publishAtIso?: string;
  madeForKids?: boolean;
  language?: 'tr' | 'en' | 'bilingual';
}

export interface YouTubeShortsApiPayload {
  snippet: {
    title: string;
    description: string;
    tags: string[];
    categoryId: string;
    defaultLanguage: string;
  };
  status: {
    privacyStatus: YouTubePrivacyStatus;
    selfDeclaredMadeForKids: boolean;
    publishAt?: string;
  };
}

export interface YouTubeShortsUploadResult {
  videoId: string;
  shortsUrl: string;
  watchUrl: string;
  studioEditUrl: string;
  privacyStatus: YouTubePrivacyStatus;
  title: string;
}

export class YouTubeUnauthorizedError extends Error {
  constructor(
    message = 'Google oturumunun süresi dolmuş. Lütfen tekrar giriş yapın.',
  ) {
    super(message);
    this.name = 'YouTubeUnauthorizedError';
  }
}

export class YouTubeInsufficientScopeError extends Error {
  constructor(
    message = 'YouTube yükleme izni henüz onaylanmamış. Lütfen Google izin ekranında YouTube erişimini onaylayın.',
  ) {
    super(message);
    this.name = 'YouTubeInsufficientScopeError';
  }
}

export const YOUTUBE_MAX_TITLE_LENGTH = 100;
export const YOUTUBE_MAX_DESCRIPTION_LENGTH = 5000;

/**
 * Formats a clean default YouTube Shorts title (max 100 chars) and includes `#Shorts`
 * when space allows so YouTube immediately indexes the vertical clip as a Short.
 */
export function buildDefaultYouTubeShortsTitle(rawTitle: string): string {
  const clean = rawTitle.replace(/\s+/g, ' ').trim() || "Zamansız'ı";
  if (/#shorts\b/i.test(clean)) {
    return clean.slice(0, YOUTUBE_MAX_TITLE_LENGTH).trim();
  }
  const withTag = `${clean} #Shorts`;
  if (withTag.length <= YOUTUBE_MAX_TITLE_LENGTH) {
    return withTag;
  }
  return `${clean.slice(0, YOUTUBE_MAX_TITLE_LENGTH - 8).trim()} #Shorts`;
}

/**
 * Ensures `#Shorts` appears in the description text and extracts clean tags for YouTube API.
 */
export function buildYouTubeShortsMetadata(
  input: YouTubeShortsUploadMetadataInput,
): YouTubeShortsApiPayload {
  const cleanTitle = (input.title || "Zamansız'ı")
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, YOUTUBE_MAX_TITLE_LENGTH);

  let cleanDescription = (input.description || '').replace(/\r\n/g, '\n').trim();
  if (!/#shorts\b/i.test(cleanDescription)) {
    cleanDescription = cleanDescription
      ? `${cleanDescription}\n\n#Shorts`
      : '#Shorts';
  }
  if (cleanDescription.length > YOUTUBE_MAX_DESCRIPTION_LENGTH) {
    cleanDescription = cleanDescription
      .slice(0, YOUTUBE_MAX_DESCRIPTION_LENGTH)
      .trim();
  }

  const inlineTags = Array.from(
    cleanDescription.matchAll(/#([a-zA-Z0-9çğıöşüÇĞİÖŞÜ_]+)/g),
  ).map((m) => m[1]);
  const rawTags = [
    'Shorts',
    ...(input.hashtags ?? []).map((t) => t.replace(/^#+/, '').trim()),
    ...inlineTags,
  ];
  const tags: string[] = [];
  const seen = new Set<string>();
  for (const tag of rawTags) {
    if (!tag) continue;
    const norm = tag.toLocaleLowerCase('tr-TR');
    if (seen.has(norm)) continue;
    seen.add(norm);
    tags.push(tag);
    if (tags.length >= 15) break;
  }

  const trimmedPublishAt = input.publishAtIso?.trim();
  const hasValidFutureSchedule = Boolean(
    trimmedPublishAt &&
      Number.isFinite(Date.parse(trimmedPublishAt)) &&
      Date.parse(trimmedPublishAt) > Date.now() + 60_000,
  );

  // YouTube Data API v3 requires privacyStatus='private' whenever publishAt is provided
  const resolvedPrivacy: YouTubePrivacyStatus = hasValidFutureSchedule
    ? 'private'
    : input.privacyStatus;

  const status: YouTubeShortsApiPayload['status'] = {
    privacyStatus: resolvedPrivacy,
    selfDeclaredMadeForKids: Boolean(input.madeForKids),
  };
  if (hasValidFutureSchedule && trimmedPublishAt) {
    status.publishAt = new Date(trimmedPublishAt).toISOString();
  }

  return {
    snippet: {
      title: cleanTitle,
      description: cleanDescription,
      tags,
      // Category 27 = Education (philosophy, psychology & essays)
      categoryId: '27',
      defaultLanguage: input.language === 'en' ? 'en' : 'tr',
    },
    status,
  };
}

interface GoogleApiErrorShape {
  error?: {
    code?: number;
    message?: string;
    status?: string;
    errors?: Array<{reason?: string; message?: string}>;
  };
}

export function mapYouTubeApiError(
  status: number,
  payload: GoogleApiErrorShape | null,
  rawText = '',
): Error {
  const apiMsg = payload?.error?.message || rawText || '';
  const reasons = (payload?.error?.errors ?? [])
    .map((e) => e.reason || '')
    .filter(Boolean);
  const combined = `${apiMsg} ${reasons.join(' ')}`.toLowerCase();

  if (status === 401) {
    return new YouTubeUnauthorizedError();
  }
  if (
    status === 403 &&
    (combined.includes('insufficient') ||
      combined.includes('scope') ||
      combined.includes('insufficientpermissions'))
  ) {
    return new YouTubeInsufficientScopeError();
  }
  if (status === 403 && combined.includes('quotaexceeded')) {
    return new Error(
      'YouTube günlük API yükleme kotası doldu (günde ~6 video). Yarın tekrar deneyebilirsiniz.',
    );
  }
  if (
    status === 403 &&
    (combined.includes('accessnotconfigured') ||
      combined.includes('has not been used in project') ||
      combined.includes('is disabled'))
  ) {
    return new Error(
      'Google Cloud projesinde "YouTube Data API v3" henüz etkinleştirilmemiş. Google Cloud Console > APIs & Services > Library üzerinden "YouTube Data API v3" servisini etkinleştirip tekrar deneyin.',
    );
  }
  if (combined.includes('youtubesignuprequired') || combined.includes('channelnotfound')) {
    return new Error(
      'Seçili Google hesabında henüz bir YouTube kanalı oluşturulmamış. Önce youtube.com üzerinden kanal açıp tekrar deneyin.',
    );
  }
  if (combined.includes('uploadlimitexceeded')) {
    return new Error(
      'YouTube kanalının günlük video yükleme sınırına ulaşıldı. Daha sonra tekrar deneyin.',
    );
  }
  return new Error(
    apiMsg
      ? `YouTube yükleme hatası (${status}): ${apiMsg}`
      : `YouTube Shorts yüklenemedi (HTTP ${status}).`,
  );
}

/**
 * Uploads a vertical 9:16 MP4/WebM Blob directly from the browser to YouTube
 * using YouTube Data API v3 resumable upload with live progress reporting.
 */
export async function uploadVideoToYouTubeShorts(
  accessToken: string,
  params: {
    videoBlob: Blob;
    metadata: YouTubeShortsUploadMetadataInput;
    onProgress?: (percent: number) => void;
  },
): Promise<YouTubeShortsUploadResult> {
  const {videoBlob, metadata, onProgress} = params;
  if (!videoBlob || videoBlob.size === 0) {
    throw new Error('Yüklenecek video dosyası boş.');
  }

  const apiPayload = buildYouTubeShortsMetadata(metadata);
  const contentType = videoBlob.type || 'video/mp4';

  onProgress?.(2);

  // Step 1: Start resumable upload session
  const initRes = await fetch(
    'https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json; charset=UTF-8',
        'X-Upload-Content-Length': String(videoBlob.size),
        'X-Upload-Content-Type': contentType,
      },
      body: JSON.stringify(apiPayload),
    },
  );

  if (!initRes.ok) {
    const raw = await initRes.text().catch(() => '');
    let parsed: GoogleApiErrorShape | null = null;
    try {
      parsed = JSON.parse(raw) as GoogleApiErrorShape;
    } catch {
      parsed = null;
    }
    throw mapYouTubeApiError(initRes.status, parsed, raw);
  }

  const uploadUrl = initRes.headers.get('Location');
  if (!uploadUrl) {
    throw new Error(
      'YouTube yükleme oturumu adresi (Location) alınamadı. Lütfen tekrar deneyin.',
    );
  }

  onProgress?.(6);

  // Step 2: Stream the MP4 blob directly to YouTube via XHR for accurate progress updates
  const uploaded = await new Promise<{
    id?: string;
    snippet?: {title?: string};
    status?: {privacyStatus?: YouTubePrivacyStatus};
  }>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('PUT', uploadUrl, true);
    xhr.setRequestHeader('Authorization', `Bearer ${accessToken}`);
    xhr.setRequestHeader('Content-Type', contentType);

    xhr.upload.onprogress = (evt) => {
      if (evt.lengthComputable && evt.total > 0) {
        const pct = Math.min(98, Math.max(6, Math.round(6 + (evt.loaded / evt.total) * 92)));
        onProgress?.(pct);
      }
    };

    xhr.onload = () => {
      const raw = xhr.responseText || '';
      let parsed: Record<string, unknown> | null = null;
      try {
        parsed = raw ? (JSON.parse(raw) as Record<string, unknown>) : null;
      } catch {
        parsed = null;
      }

      if (xhr.status >= 200 && xhr.status < 300 && parsed?.id) {
        onProgress?.(100);
        resolve(
          parsed as {
            id?: string;
            snippet?: {title?: string};
            status?: {privacyStatus?: YouTubePrivacyStatus};
          },
        );
        return;
      }
      reject(
        mapYouTubeApiError(
          xhr.status || 500,
          parsed as GoogleApiErrorShape | null,
          raw,
        ),
      );
    };

    xhr.onerror = () => {
      reject(
        new Error(
          'YouTube yüklemesi ağ hatası nedeniyle kesildi. İnternet bağlantınızı kontrol edip tekrar deneyin.',
        ),
      );
    };

    xhr.send(videoBlob);
  });

  const videoId = String(uploaded.id || '').trim();
  if (!videoId) {
    throw new Error('YouTube video kimliği alınamadı.');
  }

  return {
    videoId,
    shortsUrl: `https://www.youtube.com/shorts/${videoId}`,
    watchUrl: `https://www.youtube.com/watch?v=${videoId}`,
    studioEditUrl: `https://studio.youtube.com/video/${videoId}/edit`,
    privacyStatus: uploaded.status?.privacyStatus ?? apiPayload.status.privacyStatus,
    title: uploaded.snippet?.title ?? apiPayload.snippet.title,
  };
}
