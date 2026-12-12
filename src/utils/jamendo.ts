import type {OnlineMusicTrack} from './onlineMusicCatalog';
import type {ThemeCategory} from './sketchRenderer';

/**
 * Jamendo (jamendo.com) integration helpers shared by server and client.
 * Docs: https://developer.jamendo.com/v3.0/tracks
 *
 * Licensing & editorial concept rules applied here:
 * - Putting music under a video is an adaptation in Creative Commons terms, so
 *   "No Derivatives" (ND) tracks are never offered.
 * - Tracks whose artist disabled downloads (audiodownload_allowed=false) are skipped,
 *   because the chosen clip is saved into the exported video.
 * - "Non Commercial" (NC) tracks are hidden unless the user turns that filter off.
 * - Cover versions are skipped: the underlying song belongs to someone else.
 * - Off-concept genres/moods (metal, rock, EDM, party, comedy, corporate upbeat, high speed)
 *   are filtered out and remaining tracks are ranked by fit for Zamansız'ı's calm,
 *   contemplative philosophical storytelling aesthetic.
 */

export interface JamendoMood {
  id: string;
  label: string;
  /** Jamendo tags searched with OR (fuzzytags) */
  tags: string[];
  /** Jamendo speed parameter values suitable for this mood */
  speeds: Array<'verylow' | 'low' | 'medium'>;
}

export const JAMENDO_MOODS: JamendoMood[] = [
  {
    id: 'piano',
    label: 'Melankolik Piyano',
    tags: ['piano', 'melancholic', 'neoclassical', 'sad'],
    speeds: ['verylow', 'low', 'medium'],
  },
  {
    id: 'strings',
    label: 'Çello & Yaylılar',
    tags: ['cello', 'strings', 'classical', 'emotional'],
    speeds: ['verylow', 'low', 'medium'],
  },
  {
    id: 'dark_ambient',
    label: 'Minimal & Derin Ambient',
    tags: ['darkambient', 'ambient', 'atmospheric', 'minimal'],
    speeds: ['verylow', 'low'],
  },
  {
    id: 'cinematic',
    label: 'Karanlık Sinematik',
    tags: ['soundtrack', 'cinematic', 'dramatic', 'melancholic'],
    speeds: ['verylow', 'low', 'medium'],
  },
  {
    id: 'zen',
    label: 'Zen & Doğu Esintisi',
    tags: ['meditation', 'zen', 'flute', 'relaxation'],
    speeds: ['verylow', 'low'],
  },
  {
    id: 'lofi',
    label: 'Gece Lo-Fi & Nostalji',
    tags: ['lofi', 'downtempo', 'chillout', 'nostalgic'],
    speeds: ['verylow', 'low', 'medium'],
  },
  {
    id: 'darkwave',
    label: 'Darkwave & Noir',
    tags: ['darkwave', 'coldwave', 'noir', 'triphop'],
    speeds: ['low', 'medium'],
  },
];

/** "Önerilen": tags picked from the video's topic/theme instead of a fixed genre */
export const RECOMMENDED_JAMENDO_MOOD = 'onerilen';
export const DEFAULT_JAMENDO_MOOD = RECOMMENDED_JAMENDO_MOOD;

/** Contemplative, voiceover-friendly Jamendo tags tailored to each of the 12 Zamansız'ı themes */
export const JAMENDO_THEME_TAGS: Record<ThemeCategory, string[]> = {
  filozof: ['neoclassical', 'piano', 'melancholic', 'strings'],
  stoacilik: ['cello', 'strings', 'classical', 'minimal'],
  varolus: ['darkambient', 'minimal', 'melancholic', 'piano'],
  psikoloji: ['atmospheric', 'piano', 'downtempo', 'melancholic'],
  sosyal_deneyler: ['noir', 'triphop', 'darkambient', 'minimal'],
  iliskiler: ['piano', 'sad', 'emotional', 'cello'],
  yalnizlik: ['melancholic', 'piano', 'ambient', 'lofi'],
  aile: ['piano', 'acousticguitar', 'nostalgic', 'emotional'],
  hayat_dersi: ['piano', 'cello', 'melancholic', 'soundtrack'],
  japon: ['zen', 'meditation', 'piano', 'flute'],
  dogu: ['meditation', 'zen', 'flute', 'ambient'],
  tarih: ['classical', 'cello', 'orchestral', 'soundtrack'],
};

const BLOCKED_CONCEPT_TAGS = new Set<string>([
  'metal',
  'heavymetal',
  'deathmetal',
  'blackmetal',
  'thrashmetal',
  'hardrock',
  'punk',
  'punkrock',
  'pop',
  'poprock',
  'dance',
  'edm',
  'house',
  'deephouse',
  'techhouse',
  'techno',
  'trance',
  'psytrance',
  'dubstep',
  'drumandbass',
  'dnb',
  'hardcore',
  'rave',
  'club',
  'disco',
  'funk',
  'hiphop',
  'rap',
  'trap',
  'reggae',
  'reggaeton',
  'ska',
  'country',
  'bluegrass',
  'rockabilly',
  'salsa',
  'samba',
  'latin',
  'happy',
  'funny',
  'comedy',
  'party',
  'upbeat',
  'cheerful',
  'energetic',
  'aggressive',
  'corporate',
  'advertising',
  'christmas',
  'xmas',
  'holiday',
  'kids',
  'children',
  'workout',
  'fitness',
  'sport',
  'motivational',
  'ukulele',
  'banjo',
  'kazoo',
  'accordion',
  'karaoke',
  '8bit',
  'chiptune',
  'dub',
  'swing',
  'blues',
  'heavy',
  'energetic',
  'epic',
]);

const BLOCKED_TITLE_REGEX =
  /\b(cover|remix|karaoke|metal|dubstep|techno|trance|party|christmas|xmas|happy|funny|comedy|corporate|workout|fitness|trap|hip[\s-]?hop|rap|reggae|club|dance|8[\s-]?bit)\b/i;

const CONTEMPLATIVE_SIGNATURE_TAGS = new Set<string>([
  'piano',
  'cello',
  'violin',
  'strings',
  'neoclassical',
  'classical',
  'melancholic',
  'sad',
  'calm',
  'peaceful',
  'minimal',
  'atmospheric',
  'darkambient',
  'ambient',
  'meditation',
  'zen',
  'nostalgic',
  'emotional',
  'reflective',
  'dreamy',
  'soundtrack',
  'cinematic',
  'flute',
  'harp',
  'acousticguitar',
  'classicalguitar',
  'lofi',
  'downtempo',
  'noir',
  'darkwave',
  'coldwave',
  'triphop',
  'orchestral',
  'relaxation',
  'deep',
  'dramatic',
  'mysterious',
  'intimate',
  'solo',
]);

const SPEED_LABELS_TR: Record<string, string> = {
  verylow: 'Çok Yavaş',
  low: 'Yavaş',
  medium: 'Orta Tempo',
  high: 'Hızlı',
  veryhigh: 'Çok Hızlı',
};

export function getJamendoMood(id: string | undefined): JamendoMood {
  return JAMENDO_MOODS.find((m) => m.id === id) ?? JAMENDO_MOODS[0];
}

/** Tags to search for a chip: the video's theme for "Önerilen", the mood preset otherwise. */
export function resolveJamendoTags(moodId: string | undefined, theme: unknown): string[] {
  if (moodId === RECOMMENDED_JAMENDO_MOOD) {
    const key = typeof theme === 'string' && theme in JAMENDO_THEME_TAGS ? theme : 'hayat_dersi';
    return JAMENDO_THEME_TAGS[key as ThemeCategory];
  }
  return getJamendoMood(moodId).tags;
}

/** Recommended Jamendo speed query param for calm voiceover narration */
export function resolveJamendoSpeedParam(moodId: string | undefined): string {
  if (moodId === RECOMMENDED_JAMENDO_MOOD) {
    return 'verylow+low+medium';
  }
  return getJamendoMood(moodId).speeds.join('+');
}

export interface CcLicenseInfo {
  /** e.g. "CC BY 4.0", "CC BY-NC-SA 3.0" */
  label: string;
  url: string;
  commercialOk: boolean;
  derivativesOk: boolean;
  shareAlike: boolean;
}

export function parseCcLicense(rawUrl: unknown): CcLicenseInfo | null {
  const url = typeof rawUrl === 'string' ? rawUrl.trim() : '';
  const m = /creativecommons\.org\/licenses\/([a-z-]+)\/(\d+(?:\.\d+)?)/i.exec(url);
  if (!m) return null;
  const parts = m[1].toLowerCase().split('-');
  if (parts[0] !== 'by') return null;
  return {
    label: `CC ${parts.map((p) => p.toUpperCase()).join('-')} ${m[2]}`,
    url: url.replace(/^http:/, 'https:'),
    commercialOk: !parts.includes('nc'),
    derivativesOk: !parts.includes('nd'),
    shareAlike: parts.includes('sa'),
  };
}

export interface JamendoTrack extends OnlineMusicTrack {
  source: 'jamendo';
  jamendoId: string;
  licenseInfo: CcLicenseInfo;
  shareUrl: string;
  imageUrl: string;
  /** Ready-to-paste credit line for the post caption */
  attribution: string;
  /** Tempo label in Turkish (e.g. "Yavaş", "Orta Tempo") */
  speedLabel?: string;
  /** Concept relevance score computed for the active topic/mood */
  conceptScore?: number;
}

function formatDuration(totalSec: number): string {
  const s = Math.max(0, Math.round(totalSec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

export function jamendoProxyUrl(jamendoId: string): string {
  return `/api/audio-proxy?jamendo=${encodeURIComponent(jamendoId)}`;
}

export function isValidJamendoId(value: unknown): value is string {
  return typeof value === 'string' && /^\d{1,12}$/.test(value);
}

interface RawMusicInfo {
  vocalinstrumental?: string;
  speed?: string;
  tags?: {genres?: string[]; instruments?: string[]; vartags?: string[]};
}

function normalizeTagToken(tag: string): string {
  return tag.toLowerCase().replace(/[^a-z0-9]/g, '');
}

/**
 * Computes how well a raw Jamendo track matches Zamansız'ı's calm, philosophical
 * voiceover aesthetic and the active topic/mood tags.
 * Returns null if the track is off-concept (party/metal/EDM/corporate/vocal/fast).
 */
export function scoreJamendoTrackForConcept(
  raw: Record<string, unknown>,
  options: {
    targetTags?: string[];
    instrumentalOnly?: boolean;
    isCustomQuery?: boolean;
  } = {},
): number | null {
  const title = String(raw.name ?? '').trim();
  const musicinfo = (raw.musicinfo ?? {}) as RawMusicInfo;
  const speed = String(musicinfo.speed ?? '').toLowerCase().trim();
  const vocalMode = String(musicinfo.vocalinstrumental ?? '').toLowerCase().trim();

  if (options.instrumentalOnly && vocalMode === 'vocal') {
    return null;
  }

  const rawGenres = Array.isArray(musicinfo.tags?.genres) ? musicinfo.tags.genres : [];
  const rawInstruments = Array.isArray(musicinfo.tags?.instruments) ? musicinfo.tags.instruments : [];
  const rawVartags = Array.isArray(musicinfo.tags?.vartags) ? musicinfo.tags.vartags : [];
  const allNormalized = [...rawGenres, ...rawInstruments, ...rawVartags].map(normalizeTagToken);

  if (!options.isCustomQuery) {
    if (BLOCKED_TITLE_REGEX.test(title)) return null;
    if (speed === 'veryhigh' || speed === 'high') return null;
    if (allNormalized.some((t) => BLOCKED_CONCEPT_TAGS.has(t))) return null;
  } else {
    // Even for custom text search, still skip obvious covers
    if (/\bcover\b/i.test(title)) return null;
  }

  const targetSet = new Set((options.targetTags ?? []).map(normalizeTagToken));
  let targetMatches = 0;
  let contemplativeMatches = 0;

  for (const tag of new Set(allNormalized)) {
    if (targetSet.has(tag)) targetMatches += 1;
    if (CONTEMPLATIVE_SIGNATURE_TAGS.has(tag)) contemplativeMatches += 1;
  }

  let score = targetMatches * 4 + contemplativeMatches * 2;
  if (speed === 'verylow' || speed === 'low') score += 3;
  else if (speed === 'medium') score += 1;

  // Penalize generic rock/electronic unless anchored by contemplative instruments or moods
  const hasBroadNoisyGenre = allNormalized.some(
    (t) => t === 'rock' || t === 'electronic' || t === 'electropop' || t === 'indierock',
  );
  if (hasBroadNoisyGenre && contemplativeMatches === 0 && !options.isCustomQuery) {
    return null;
  }
  if (hasBroadNoisyGenre) {
    score -= 3;
  }

  // When browsing by topic/mood (no custom query), require genuine concept fit
  if (!options.isCustomQuery && targetMatches === 0 && contemplativeMatches < 2) {
    return null;
  }

  return score;
}

/** Turns one Jamendo API result into an app track, or null when it may not be used in a video. */
export function normalizeJamendoTrack(
  raw: Record<string, unknown>,
  options: {
    allowNonCommercial: boolean;
    instrumentalOnly?: boolean;
    targetTags?: string[];
    isCustomQuery?: boolean;
    enforceConceptFilter?: boolean;
  },
): JamendoTrack | null {
  const id = String(raw.id ?? '');
  if (!isValidJamendoId(id)) return null;
  if (raw.audiodownload_allowed === false) return null;
  const licenseInfo = parseCcLicense(raw.license_ccurl);
  if (!licenseInfo || !licenseInfo.derivativesOk) return null;
  if (!licenseInfo.commercialOk && !options.allowNonCommercial) return null;

  const title = String(raw.name ?? '').replace(/\s+/g, ' ').trim() || 'İsimsiz Parça';
  // Covers re-use someone else's song: its composition is not covered by the CC licence
  if (/\bcover\b/i.test(title)) return null;

  let conceptScore: number | undefined;
  if (options.enforceConceptFilter) {
    const scored = scoreJamendoTrackForConcept(raw, {
      targetTags: options.targetTags,
      instrumentalOnly: options.instrumentalOnly,
      isCustomQuery: options.isCustomQuery,
    });
    if (scored === null) return null;
    conceptScore = scored;
  }

  const artist = String(raw.artist_name ?? '').replace(/\s+/g, ' ').trim() || 'Bilinmeyen Sanatçı';
  const duration = Number(raw.duration ?? 0);
  const musicinfo = (raw.musicinfo ?? {}) as RawMusicInfo;
  const speedKey = String(musicinfo.speed ?? '').toLowerCase().trim();
  const speedLabel = SPEED_LABELS_TR[speedKey];
  const genres = (musicinfo.tags?.genres ?? []).slice(0, 3);
  const instruments = (musicinfo.tags?.instruments ?? []).slice(0, 3);
  const vartags = (musicinfo.tags?.vartags ?? []).slice(0, 3);
  const shareUrl = String(raw.shareurl ?? `https://www.jamendo.com/track/${id}`);

  return {
    id: `jamendo-${id}`,
    source: 'jamendo',
    jamendoId: id,
    title,
    subtitle: [speedLabel, genres.join(', '), vartags.join(', ')].filter(Boolean).join(' · ') || 'Jamendo',
    artist,
    filename: `jamendo-${id}.mp3`,
    proxyUrl: jamendoProxyUrl(id),
    durationLabel: formatDuration(duration),
    category: 'synth',
    moodTags: vartags.join(', '),
    instruments: instruments.join(', ') || 'Jamendo',
    license: licenseInfo.label,
    licenseInfo,
    shareUrl,
    imageUrl: String(raw.image ?? ''),
    attribution: `Müzik: "${title}" — ${artist} (${licenseInfo.label}) · ${shareUrl}`,
    speedLabel,
    conceptScore,
  };
}

/**
 * Filters and ranks raw Jamendo tracks by Zamansız'ı concept fit & topic relevance,
 * preserving Jamendo popularity order as tie-breaker.
 */
export function filterAndRankJamendoTracks(
  rawTracks: Array<Record<string, unknown>>,
  options: {
    allowNonCommercial: boolean;
    instrumentalOnly: boolean;
    targetTags: string[];
    isCustomQuery: boolean;
    limit?: number;
  },
): JamendoTrack[] {
  const limit = options.limit ?? 18;
  const ranked: Array<{track: JamendoTrack; score: number; originalIndex: number}> = [];

  rawTracks.forEach((raw, idx) => {
    const track = normalizeJamendoTrack(raw, {
      allowNonCommercial: options.allowNonCommercial,
      instrumentalOnly: options.instrumentalOnly,
      targetTags: options.targetTags,
      isCustomQuery: options.isCustomQuery,
      enforceConceptFilter: true,
    });
    if (track) {
      ranked.push({
        track,
        score: track.conceptScore ?? 0,
        originalIndex: idx,
      });
    }
  });

  ranked.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return a.originalIndex - b.originalIndex;
  });

  return ranked.slice(0, limit).map((item) => item.track);
}
