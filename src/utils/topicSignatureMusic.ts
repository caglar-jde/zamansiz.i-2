import type {MusicGenre} from './darkwaveSynth';
import type {JamendoTrack} from './jamendo';
import type {OnlineMusicTrack} from './onlineMusicCatalog';
import {isThemeCategory, type ThemeCategory} from './sketchRenderer';

export const TOPIC_SIGNATURE_MUSIC_STORAGE_KEY = 'zamansizi_topic_signature_music_v1';

export type TopicSignatureMusicSource = 'jamendo' | 'online' | 'synth';

export interface TopicSignatureMusicEntry {
  topic: ThemeCategory;
  source: TopicSignatureMusicSource;
  savedAt: string;
  label: string;
  artistOrStyle: string;
  /** Full track metadata when source is 'jamendo' or 'online' */
  track?: OnlineMusicTrack | JamendoTrack;
  /** Optional saved 75s clip start offset in seconds */
  clipStartSec?: number | null;
  /** Built-in synth preset id when source is 'synth' */
  genre?: MusicGenre;
}

export interface TopicSignatureMusicStore {
  version: 1;
  autoApplyOnTopicChange: boolean;
  byTopic: Partial<Record<ThemeCategory, TopicSignatureMusicEntry>>;
}

export function createEmptyTopicSignatureMusicStore(): TopicSignatureMusicStore {
  return {
    version: 1,
    autoApplyOnTopicChange: true,
    byTopic: {},
  };
}

function isValidTrackObject(raw: unknown): raw is OnlineMusicTrack | JamendoTrack {
  if (!raw || typeof raw !== 'object') return false;
  const obj = raw as Record<string, unknown>;
  return (
    typeof obj.id === 'string' &&
    obj.id.length > 0 &&
    typeof obj.title === 'string' &&
    obj.title.length > 0 &&
    typeof obj.proxyUrl === 'string' &&
    obj.proxyUrl.startsWith('/api/audio-proxy?')
  );
}

export function parseTopicSignatureMusicStore(raw: unknown): TopicSignatureMusicStore {
  const empty = createEmptyTopicSignatureMusicStore();
  if (!raw || typeof raw !== 'object') return empty;
  const obj = raw as Record<string, unknown>;
  const autoApplyOnTopicChange =
    typeof obj.autoApplyOnTopicChange === 'boolean' ? obj.autoApplyOnTopicChange : true;

  const byTopic: Partial<Record<ThemeCategory, TopicSignatureMusicEntry>> = {};
  const rawMap = obj.byTopic;
  if (rawMap && typeof rawMap === 'object') {
    for (const [key, value] of Object.entries(rawMap as Record<string, unknown>)) {
      if (!isThemeCategory(key) || !value || typeof value !== 'object') continue;
      const item = value as Record<string, unknown>;
      const source = item.source;
      if (source !== 'jamendo' && source !== 'online' && source !== 'synth') continue;
      if (typeof item.label !== 'string' || !item.label.trim()) continue;

      if ((source === 'jamendo' || source === 'online') && !isValidTrackObject(item.track)) {
        continue;
      }
      if (source === 'synth' && (typeof item.genre !== 'string' || !item.genre.trim())) {
        continue;
      }

      byTopic[key] = {
        topic: key,
        source,
        savedAt: typeof item.savedAt === 'string' && item.savedAt ? item.savedAt : new Date().toISOString(),
        label: item.label.trim(),
        artistOrStyle: typeof item.artistOrStyle === 'string' ? item.artistOrStyle.trim() : '',
        track: source === 'synth' ? undefined : (item.track as OnlineMusicTrack | JamendoTrack),
        clipStartSec:
          typeof item.clipStartSec === 'number' && Number.isFinite(item.clipStartSec) && item.clipStartSec >= 0
            ? item.clipStartSec
            : null,
        genre: source === 'synth' ? (item.genre as MusicGenre) : undefined,
      };
    }
  }

  return {
    version: 1,
    autoApplyOnTopicChange,
    byTopic,
  };
}

export function loadTopicSignatureMusicStore(): TopicSignatureMusicStore {
  if (typeof window === 'undefined') return createEmptyTopicSignatureMusicStore();
  try {
    const raw = window.localStorage.getItem(TOPIC_SIGNATURE_MUSIC_STORAGE_KEY);
    if (!raw) return createEmptyTopicSignatureMusicStore();
    return parseTopicSignatureMusicStore(JSON.parse(raw));
  } catch {
    return createEmptyTopicSignatureMusicStore();
  }
}

export function saveTopicSignatureMusicStore(store: TopicSignatureMusicStore): boolean {
  if (typeof window === 'undefined') return false;
  try {
    window.localStorage.setItem(TOPIC_SIGNATURE_MUSIC_STORAGE_KEY, JSON.stringify(store));
    return true;
  } catch {
    return false;
  }
}

export function buildSignatureEntryFromTrack(params: {
  topic: ThemeCategory;
  track: OnlineMusicTrack | JamendoTrack;
  clipStartSec?: number | null;
}): TopicSignatureMusicEntry {
  const isJamendo = (params.track as Partial<JamendoTrack>).source === 'jamendo';
  return {
    topic: params.topic,
    source: isJamendo ? 'jamendo' : 'online',
    savedAt: new Date().toISOString(),
    label: params.track.title,
    artistOrStyle: params.track.artist || params.track.subtitle || (isJamendo ? 'Jamendo' : 'Stüdyo Kaydı'),
    track: params.track,
    clipStartSec: params.clipStartSec ?? null,
  };
}

export function buildSignatureEntryFromSynth(params: {
  topic: ThemeCategory;
  genre: MusicGenre;
  label: string;
  artistOrStyle: string;
}): TopicSignatureMusicEntry {
  return {
    topic: params.topic,
    source: 'synth',
    savedAt: new Date().toISOString(),
    label: params.label,
    artistOrStyle: params.artistOrStyle,
    genre: params.genre,
  };
}

export function setSignatureMusicForTopic(
  store: TopicSignatureMusicStore,
  entry: TopicSignatureMusicEntry,
): TopicSignatureMusicStore {
  return {
    ...store,
    byTopic: {
      ...store.byTopic,
      [entry.topic]: entry,
    },
  };
}

export function clearSignatureMusicForTopic(
  store: TopicSignatureMusicStore,
  topic: ThemeCategory,
): TopicSignatureMusicStore {
  const next = {...store.byTopic};
  delete next[topic];
  return {
    ...store,
    byTopic: next,
  };
}

export function isTrackPinnedForTopic(
  store: TopicSignatureMusicStore,
  topic: ThemeCategory,
  trackId: string,
): boolean {
  const pinned = store.byTopic[topic];
  return Boolean(pinned && pinned.track && pinned.track.id === trackId);
}
