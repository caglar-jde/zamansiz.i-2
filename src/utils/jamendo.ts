import type {OnlineMusicTrack} from './onlineMusicCatalog';
import type {ThemeCategory} from './sketchRenderer';

/**
 * Jamendo (jamendo.com) integration helpers shared by server and client.
 * Docs: https://developer.jamendo.com/v3.0/tracks
 *
 * Licensing rules applied here:
 * - Putting music under a video is an adaptation in Creative Commons terms, so
 *   "No Derivatives" (ND) tracks are never offered.
 * - Tracks whose artist disabled downloads (audiodownload_allowed=false) are skipped,
 *   because the chosen clip is saved into the exported video.
 * - "Non Commercial" (NC) tracks are hidden unless the user turns that filter off.
 * - Cover versions are skipped: the underlying song belongs to someone else.
 */

export interface JamendoMood {
  id: string;
  label: string;
  /** Jamendo tags searched with OR (fuzzytags) */
  tags: string[];
}

export const JAMENDO_MOODS: JamendoMood[] = [
  {id: 'darkwave', label: 'Darkwave & Coldwave', tags: ['darkwave', 'coldwave', 'minimalwave']},
  {id: 'postpunk', label: 'Post-Punk', tags: ['postpunk', 'newwave']},
  {id: 'synthwave', label: 'Synthwave & Retro', tags: ['synthwave', 'retrowave', '80s']},
  {id: 'dark_ambient', label: 'Karanlık Ambient', tags: ['darkambient', 'dark', 'ambient']},
  {id: 'piano', label: 'Melankolik Piyano', tags: ['piano', 'melancholic', 'sad']},
  {id: 'cinematic', label: 'Sinematik', tags: ['cinematic', 'soundtrack', 'epic']},
  {id: 'lofi', label: 'Lo-fi & Chill', tags: ['lofi', 'chillhop', 'chill']},
  {id: 'triphop', label: 'Trip-hop & Noir', tags: ['triphop', 'downtempo', 'noir']},
];

/** "Önerilen": tags picked from the video's colour theme instead of a fixed genre */
export const RECOMMENDED_JAMENDO_MOOD = 'onerilen';
export const DEFAULT_JAMENDO_MOOD = RECOMMENDED_JAMENDO_MOOD;

/** Music that suits each colour theme (Jamendo tags, searched with OR) */
export const JAMENDO_THEME_TAGS: Record<ThemeCategory, string[]> = {
  filozof: ['cinematic', 'darkambient', 'piano', 'melancholic'],
  stoacilik: ['cinematic', 'strings', 'epic', 'ambient'],
  varolus: ['darkwave', 'darkambient', 'melancholic', 'experimental'],
  psikoloji: ['darkwave', 'triphop', 'ambient', 'dark'],
  sosyal_deneyler: ['dark', 'suspense', 'electronic', 'triphop'],
  iliskiler: ['melancholic', 'piano', 'lofi', 'sad'],
  yalnizlik: ['melancholic', 'ambient', 'piano', 'lofi'],
  aile: ['piano', 'acoustic', 'emotional', 'melancholic'],
  hayat_dersi: ['cinematic', 'piano', 'emotional', 'inspiring'],
  japon: ['japanese', 'zen', 'ambient', 'piano'],
  dogu: ['meditation', 'zen', 'world', 'ambient'],
  tarih: ['cinematic', 'orchestral', 'epic', 'soundtrack'],
};

export function getJamendoMood(id: string | undefined): JamendoMood {
  return JAMENDO_MOODS.find((m) => m.id === id) ?? JAMENDO_MOODS[0];
}

/** Tags to search for a chip: the video's theme for "Önerilen", the genre otherwise. */
export function resolveJamendoTags(moodId: string | undefined, theme: unknown): string[] {
  if (moodId === RECOMMENDED_JAMENDO_MOOD) {
    const key = typeof theme === 'string' && theme in JAMENDO_THEME_TAGS ? theme : 'hayat_dersi';
    return JAMENDO_THEME_TAGS[key as ThemeCategory];
  }
  return getJamendoMood(moodId).tags;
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

/** Turns one Jamendo API result into an app track, or null when it may not be used in a video. */
export function normalizeJamendoTrack(
  raw: Record<string, unknown>,
  options: {allowNonCommercial: boolean},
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
  const artist = String(raw.artist_name ?? '').replace(/\s+/g, ' ').trim() || 'Bilinmeyen Sanatçı';
  const duration = Number(raw.duration ?? 0);
  const musicinfo = (raw.musicinfo ?? {}) as {
    speed?: string;
    tags?: {genres?: string[]; instruments?: string[]; vartags?: string[]};
  };
  const genres = (musicinfo.tags?.genres ?? []).slice(0, 3);
  const instruments = (musicinfo.tags?.instruments ?? []).slice(0, 3);
  const vartags = (musicinfo.tags?.vartags ?? []).slice(0, 3);
  const shareUrl = String(raw.shareurl ?? `https://www.jamendo.com/track/${id}`);

  return {
    id: `jamendo-${id}`,
    source: 'jamendo',
    jamendoId: id,
    title,
    subtitle: [genres.join(', '), vartags.join(', ')].filter(Boolean).join(' · ') || 'Jamendo',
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
  };
}
