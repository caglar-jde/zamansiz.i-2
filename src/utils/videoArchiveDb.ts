import type {MusicGenre} from './darkwaveSynth';
import type {OutputLanguageMode} from './carouselRenderer';
import {toEnglishAsciiSlug} from './filenameUtils';
import type {SceneMood, SceneSetting} from './sceneVisuals';
import type {ThemeCategory, VisualDensity} from './sketchRenderer';

export interface ArchivedSceneSnapshot {
  id: number;
  code: string;
  title: string;
  timecode: string;
  durationSec: number;
  caption: string;
  captionSecondary?: string;
  voiceover: string;
  carouselHeadline?: string;
  carouselSummary?: string;
  motionNote: string;
  moodColor: string;
  setting?: SceneSetting;
  pose?: string;
  prop?: string;
  companion?: boolean;
  mood?: SceneMood;
}

export interface ArchivedVideoSnapshot {
  topic: string;
  videoTitle: string;
  videoSubtitle: string;
  category: ThemeCategory;
  visualDensity: VisualDensity;
  languageMode: OutputLanguageMode;
  includeIntroOutro: boolean;
  includeIntro?: boolean;
  includeOutro?: boolean;
  outroDurationSec: 6 | 8.5 | 11;
  musicGenre: MusicGenre;
  musicEnabled: boolean;
  musicVolume: number;
  scenePauseSec?: number;
  synthBpm: number;
  synthCutoff: number;
  includeDrums: boolean;
  selectedPresetId: string;
  voiceEnabled: boolean;
  voiceVolume: number;
  whisperFinalScene?: boolean;
  customReelsCaption: string;
  customCarouselCaption: string;
  customHashtagsText: string;
  customReflectionQuestion: string;
  /** Carousel cover written from a different angle than the Reels title */
  carouselCoverTitle?: string;
  carouselCoverSubtitle?: string;
  scenes: ArchivedSceneSnapshot[];
  sceneAudios?: Record<number, string>;
}

export interface ArchivedVideoRecord {
  id: string;
  savedAt: string;
  videoBlob?: Blob;
  carouselZipBlob?: Blob;
  snapshot?: ArchivedVideoSnapshot;
}

export interface ArchivedTopicEntry {
  id: string;
  topic: string;
  videoTitle?: string;
  category: ThemeCategory;
  visualDensity: VisualDensity;
  exportedAt: string;
  published?: boolean;
  publishedAt?: string;
  hasVideoBlob?: boolean;
  hasCarouselZip?: boolean;
  carouselSlideCount?: number;
  hasSnapshot?: boolean;
  videoSizeBytes?: number;
  syncedToCloud?: boolean;
  syncedToDrive?: boolean;
  driveFolderId?: string;
  driveFolderName?: string;
  driveSnapshotFileId?: string;
  driveVideoFileId?: string;
  driveVideoWebViewLink?: string;
  driveCarouselZipFileId?: string;
  driveCarouselZipWebViewLink?: string;
}

/**
 * Normalizes a scene audio map and strips ephemeral browser-session `blob:`
 * URLs while keeping portable `data:` or static asset URLs intact.
 */
export function sanitizeSceneAudiosMap(
  sceneAudios?: Record<number, string> | Record<string, string> | null,
): Record<number, string> {
  if (!sceneAudios || typeof sceneAudios !== 'object') {
    return {};
  }
  const cleanAudios: Record<number, string> = {};
  for (const [key, value] of Object.entries(sceneAudios)) {
    const id = Number(key);
    if (!Number.isFinite(id) || typeof value !== 'string') continue;
    const trimmed = value.trim();
    if (!trimmed || trimmed.startsWith('blob:')) continue;
    cleanAudios[id] = trimmed;
  }
  return cleanAudios;
}

/**
 * Strips ephemeral browser-session `blob:` audio URLs before persisting a
 * snapshot to Google Drive, while keeping portable `data:` audio URLs intact.
 */
export function sanitizeSnapshotForCloud(
  snapshot: ArchivedVideoSnapshot,
): ArchivedVideoSnapshot {
  if (!snapshot.sceneAudios) {
    return snapshot;
  }
  const cleanAudios = sanitizeSceneAudiosMap(snapshot.sceneAudios);
  return {
    ...snapshot,
    sceneAudios: Object.keys(cleanAudios).length > 0 ? cleanAudios : undefined,
  };
}

/**
 * Returns true when a snapshot already contains usable (non-ephemeral) audio
 * for every scene that has voiceover text, or when voiceover is disabled.
 */
export function hasUsableSceneAudios(
  snapshot?: ArchivedVideoSnapshot | null,
): boolean {
  if (!snapshot || !Array.isArray(snapshot.scenes) || snapshot.scenes.length === 0) {
    return false;
  }
  if (snapshot.voiceEnabled === false) {
    return true;
  }
  const cleanAudios = sanitizeSceneAudiosMap(snapshot.sceneAudios);
  const spokenScenes = snapshot.scenes.filter(
    (sc) => typeof sc.voiceover === 'string' && sc.voiceover.trim().length > 0,
  );
  if (spokenScenes.length === 0) {
    return true;
  }
  return spokenScenes.every((sc) => Boolean(cleanAudios[sc.id]));
}

/**
 * Recovers portable scene audio clips from `audioSourceSnapshot` (e.g. Google
 * Drive `.archive.json`) into `baseSnapshot` (e.g. audio-stripped Firestore
 * snapshot) for every scene whose voiceover text matches.
 */
export function mergeRestoredSnapshotAudios(
  baseSnapshot: ArchivedVideoSnapshot,
  audioSourceSnapshot?: ArchivedVideoSnapshot | null,
): ArchivedVideoSnapshot {
  const baseAudios = sanitizeSceneAudiosMap(baseSnapshot.sceneAudios);
  if (!audioSourceSnapshot) {
    return {
      ...baseSnapshot,
      sceneAudios: Object.keys(baseAudios).length > 0 ? baseAudios : undefined,
    };
  }
  const sourceAudios = sanitizeSceneAudiosMap(audioSourceSnapshot.sceneAudios);
  if (Object.keys(sourceAudios).length === 0) {
    return {
      ...baseSnapshot,
      sceneAudios: Object.keys(baseAudios).length > 0 ? baseAudios : undefined,
    };
  }

  const merged: Record<number, string> = {...baseAudios};
  const sourceScenes = Array.isArray(audioSourceSnapshot.scenes)
    ? audioSourceSnapshot.scenes
    : [];

  for (const scene of baseSnapshot.scenes) {
    if (merged[scene.id]) continue;
    const targetText = (scene.voiceover ?? '').trim();
    if (!targetText) continue;

    // 1. Exact ID match with matching voiceover text
    const sameIdScene = sourceScenes.find((s) => s.id === scene.id);
    if (
      sameIdScene &&
      (sameIdScene.voiceover ?? '').trim() === targetText &&
      sourceAudios[sameIdScene.id]
    ) {
      merged[scene.id] = sourceAudios[sameIdScene.id];
      continue;
    }

    // 2. Fallback: same voiceover text in another scene slot
    const sameTextScene = sourceScenes.find(
      (s) =>
        (s.voiceover ?? '').trim() === targetText && Boolean(sourceAudios[s.id]),
    );
    if (sameTextScene) {
      merged[scene.id] = sourceAudios[sameTextScene.id];
    }
  }

  return {
    ...baseSnapshot,
    sceneAudios: Object.keys(merged).length > 0 ? merged : undefined,
  };
}

const SHARED_ROOT_DRIVE_FOLDER_ID = '1APSnx_-qHKh_2BgVuQCqy2ZiLBLt21Bg';

function normalizeArchiveMatchText(value?: string): string {
  return (value ?? '')
    .trim()
    .toLocaleLowerCase('tr-TR')
    .replace(/\s+/g, ' ');
}

function getArchiveCalendarDay(iso?: string): string {
  if (!iso) return '';
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return '';
  const d = new Date(ts);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function isDedicatedProjectFolderId(folderId?: string): folderId is string {
  const trimmed = folderId?.trim();
  return Boolean(trimmed && trimmed !== SHARED_ROOT_DRIVE_FOLDER_ID);
}

/**
 * Fingerprint for exact same-day identical-size duplicate backups of the same project
 * (e.g., when an export and a Drive update both saved the same 12.8 MB video on the same day).
 */
function buildSameDayExactFingerprint(entry: ArchivedTopicEntry): string | null {
  const size = entry.videoSizeBytes;
  if (!size || !Number.isFinite(size) || size <= 0) return null;
  const day = getArchiveCalendarDay(entry.exportedAt);
  if (!day) return null;
  const titleKey = normalizeArchiveMatchText(entry.videoTitle || entry.topic);
  const topicKey = normalizeArchiveMatchText(entry.topic);
  if (!titleKey && !topicKey) return null;
  // Round to nearest 100 KB (~0.1 MB) so identical 12.8 MB renders match reliably
  const sizeBucket = Math.round(size / 102400);
  return `${titleKey}|${topicKey}|${day}|${sizeBucket}`;
}

function scoreArchiveEntryCompleteness(entry: ArchivedTopicEntry): number {
  let score = 0;
  if (entry.syncedToCloud) score += 8;
  if (entry.syncedToDrive) score += 8;
  if (entry.published) score += 4;
  if (entry.driveSnapshotFileId) score += 3;
  if (entry.driveVideoFileId) score += 3;
  if (isDedicatedProjectFolderId(entry.driveFolderId)) score += 2;
  if (entry.hasVideoBlob) score += 2;
  if (entry.hasSnapshot) score += 1;
  return score;
}

function mergeArchiveEntryPair(
  existing: ArchivedTopicEntry,
  incoming: ArchivedTopicEntry,
  canonicalId: string,
): ArchivedTopicEntry {
  const existingTime = Date.parse(existing.exportedAt) || 0;
  const incomingTime = Date.parse(incoming.exportedAt) || 0;
  const incomingIsNewer = incomingTime >= existingTime;
  const latestExportedAt = incomingIsNewer
    ? incoming.exportedAt || existing.exportedAt
    : existing.exportedAt || incoming.exportedAt;

  // When merging two entries with the same ID, respect explicit published updates from incoming;
  // when collapsing two distinct duplicate IDs, preserve `published: true` if either copy was published.
  const sameId = existing.id === incoming.id;
  const resolvedPublished = sameId
    ? incoming.published !== undefined
      ? incoming.published
      : existing.published
    : Boolean(existing.published || incoming.published);

  const primary = incomingIsNewer ? incoming : existing;
  const secondary = incomingIsNewer ? existing : incoming;

  const resolvedFolderId = isDedicatedProjectFolderId(primary.driveFolderId)
    ? primary.driveFolderId
    : isDedicatedProjectFolderId(secondary.driveFolderId)
      ? secondary.driveFolderId
      : primary.driveFolderId || secondary.driveFolderId;

  return {
    ...secondary,
    ...primary,
    id: canonicalId,
    topic: primary.topic || secondary.topic,
    videoTitle: primary.videoTitle || secondary.videoTitle,
    exportedAt: latestExportedAt,
    published: resolvedPublished,
    publishedAt: primary.publishedAt || secondary.publishedAt,
    hasVideoBlob: Boolean(existing.hasVideoBlob || incoming.hasVideoBlob),
    hasCarouselZip: Boolean(
      existing.hasCarouselZip ||
        incoming.hasCarouselZip ||
        existing.driveCarouselZipFileId ||
        incoming.driveCarouselZipFileId,
    ),
    carouselSlideCount:
      primary.carouselSlideCount || secondary.carouselSlideCount,
    hasSnapshot: Boolean(existing.hasSnapshot || incoming.hasSnapshot),
    videoSizeBytes: primary.videoSizeBytes || secondary.videoSizeBytes,
    syncedToCloud: Boolean(existing.syncedToCloud || incoming.syncedToCloud),
    syncedToDrive: Boolean(existing.syncedToDrive || incoming.syncedToDrive),
    driveFolderId: resolvedFolderId,
    driveFolderName: primary.driveFolderName || secondary.driveFolderName,
    driveSnapshotFileId:
      primary.driveSnapshotFileId || secondary.driveSnapshotFileId,
    driveVideoFileId: primary.driveVideoFileId || secondary.driveVideoFileId,
    driveVideoWebViewLink:
      primary.driveVideoWebViewLink || secondary.driveVideoWebViewLink,
    driveCarouselZipFileId:
      primary.driveCarouselZipFileId || secondary.driveCarouselZipFileId,
    driveCarouselZipWebViewLink:
      primary.driveCarouselZipWebViewLink ||
      secondary.driveCarouselZipWebViewLink,
  };
}

/**
 * Finds an existing entry in `entries` that represents the same backed-up project
 * as `candidate` (by ID, Drive snapshot/video/folder ID, or exact same-day size+title match).
 */
export function findMatchingArchiveEntry(
  entries: ArchivedTopicEntry[],
  candidate: ArchivedTopicEntry,
): ArchivedTopicEntry | undefined {
  const candidateFolderId = isDedicatedProjectFolderId(candidate.driveFolderId)
    ? candidate.driveFolderId
    : undefined;
  const candidateFp = buildSameDayExactFingerprint(candidate);

  return entries.find((item) => {
    if (item.id === candidate.id) return true;
    if (
      candidate.driveSnapshotFileId &&
      item.driveSnapshotFileId === candidate.driveSnapshotFileId
    ) {
      return true;
    }
    if (
      candidate.driveVideoFileId &&
      item.driveVideoFileId === candidate.driveVideoFileId
    ) {
      return true;
    }
    if (
      candidateFolderId &&
      isDedicatedProjectFolderId(item.driveFolderId) &&
      item.driveFolderId === candidateFolderId
    ) {
      return true;
    }
    if (candidateFp) {
      const itemFp = buildSameDayExactFingerprint(item);
      if (itemFp && itemFp === candidateFp) {
        return true;
      }
    }
    return false;
  });
}

/**
 * Merges browser-local archive entries with entries loaded from Firestore or
 * Google Drive, deduplicating by entry id, Drive snapshot/video/folder ID, and
 * exact same-day duplicate backups, then sorting newest-first.
 */
export function mergeLocalAndDriveArchiveEntries(
  localEntries: ArchivedTopicEntry[],
  remoteEntries: ArchivedTopicEntry[],
): ArchivedTopicEntry[] {
  const byId = new Map<string, ArchivedTopicEntry>();
  const snapshotIdToEntryId = new Map<string, string>();
  const videoIdToEntryId = new Map<string, string>();
  const folderIdToEntryId = new Map<string, string>();
  const exactFpToEntryId = new Map<string, string>();

  const indexEntry = (entry: ArchivedTopicEntry) => {
    if (entry.driveSnapshotFileId) {
      snapshotIdToEntryId.set(entry.driveSnapshotFileId, entry.id);
    }
    if (entry.driveVideoFileId) {
      videoIdToEntryId.set(entry.driveVideoFileId, entry.id);
    }
    if (isDedicatedProjectFolderId(entry.driveFolderId)) {
      folderIdToEntryId.set(entry.driveFolderId, entry.id);
    }
    const fp = buildSameDayExactFingerprint(entry);
    if (fp) {
      exactFpToEntryId.set(fp, entry.id);
    }
  };

  const findMatchedId = (entry: ArchivedTopicEntry): string | undefined => {
    if (byId.has(entry.id)) return entry.id;
    if (entry.driveSnapshotFileId) {
      const hit = snapshotIdToEntryId.get(entry.driveSnapshotFileId);
      if (hit && byId.has(hit)) return hit;
    }
    if (entry.driveVideoFileId) {
      const hit = videoIdToEntryId.get(entry.driveVideoFileId);
      if (hit && byId.has(hit)) return hit;
    }
    if (isDedicatedProjectFolderId(entry.driveFolderId)) {
      const hit = folderIdToEntryId.get(entry.driveFolderId);
      if (hit && byId.has(hit)) return hit;
    }
    const fp = buildSameDayExactFingerprint(entry);
    if (fp) {
      const hit = exactFpToEntryId.get(fp);
      if (hit && byId.has(hit)) return hit;
    }
    return undefined;
  };

  const ingest = (entry: ArchivedTopicEntry, preferIncomingIdOnTie: boolean) => {
    const matchedId = findMatchedId(entry);
    if (!matchedId) {
      const copy = {...entry};
      byId.set(copy.id, copy);
      indexEntry(copy);
      return;
    }

    const existing = byId.get(matchedId)!;
    // Keep the more authoritative canonical ID when collapsing two distinct IDs
    let canonicalId = matchedId;
    if (existing.id !== entry.id) {
      const existingScore = scoreArchiveEntryCompleteness(existing);
      const incomingScore = scoreArchiveEntryCompleteness(entry);
      if (
        incomingScore > existingScore ||
        (incomingScore === existingScore && preferIncomingIdOnTie)
      ) {
        canonicalId = entry.id;
      }
    }

    const merged = mergeArchiveEntryPair(existing, entry, canonicalId);
    if (canonicalId !== matchedId) {
      byId.delete(matchedId);
    }
    byId.set(canonicalId, merged);
    indexEntry(merged);
  };

  for (const local of localEntries) {
    ingest(local, false);
  }
  for (const remote of remoteEntries) {
    ingest(remote, false);
  }

  return Array.from(byId.values()).sort((a, b) => {
    const timeA = Date.parse(a.exportedAt) || 0;
    const timeB = Date.parse(b.exportedAt) || 0;
    return timeB - timeA;
  });
}

export function deduplicateArchiveEntries(
  entries: ArchivedTopicEntry[],
): ArchivedTopicEntry[] {
  return mergeLocalAndDriveArchiveEntries(entries, []);
}

/**
 * Identifies redundant duplicate Firestore document IDs among cloud archive entries
 * that point to the exact same project (same Drive folder/snapshot/video or exact
 * same-day identical backup), always keeping the richest/newest canonical entry.
 */
export function findRedundantCloudArchiveIds(
  cloudEntries: ArchivedTopicEntry[],
): string[] {
  if (cloudEntries.length <= 1) return [];
  const sorted = [...cloudEntries].sort((a, b) => {
    const scoreDiff =
      scoreArchiveEntryCompleteness(b) - scoreArchiveEntryCompleteness(a);
    if (scoreDiff !== 0) return scoreDiff;
    return (Date.parse(b.exportedAt) || 0) - (Date.parse(a.exportedAt) || 0);
  });

  const kept: ArchivedTopicEntry[] = [];
  const redundantIds: string[] = [];

  for (const entry of sorted) {
    const match = findMatchingArchiveEntry(kept, entry);
    if (match && match.id !== entry.id) {
      redundantIds.push(entry.id);
    } else if (!match) {
      kept.push(entry);
    }
  }

  return redundantIds;
}

const ARCHIVE_DB_NAME = 'zamansizi_video_archive_v1';
const ARCHIVE_STORE_NAME = 'videos';
const ARCHIVE_DB_VERSION = 1;

export function formatArchiveVideoSize(bytes?: number): string {
  if (!bytes || !Number.isFinite(bytes) || bytes <= 0) return '';
  if (bytes < 1024 * 1024) {
    return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function slugifyArchiveFilename(title: string): string {
  return toEnglishAsciiSlug(title, 'zamansiz-video', 64);
}

function openArchiveDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(ARCHIVE_DB_NAME, ARCHIVE_DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(ARCHIVE_STORE_NAME)) {
          db.createObjectStore(ARCHIVE_STORE_NAME, {keyPath: 'id'});
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function saveArchivedVideoRecord(
  record: ArchivedVideoRecord,
): Promise<boolean> {
  const db = await openArchiveDb();
  if (!db) return false;

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(ARCHIVE_STORE_NAME, 'readwrite');
      const store = tx.objectStore(ARCHIVE_STORE_NAME);
      store.put(record);
      tx.oncomplete = () => {
        db.close();
        resolve(true);
      };
      tx.onerror = () => {
        db.close();
        resolve(false);
      };
    } catch {
      db.close();
      resolve(false);
    }
  });
}

export async function getArchivedVideoRecord(
  id: string,
): Promise<ArchivedVideoRecord | null> {
  const db = await openArchiveDb();
  if (!db) return null;

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(ARCHIVE_STORE_NAME, 'readonly');
      const store = tx.objectStore(ARCHIVE_STORE_NAME);
      const req = store.get(id);
      req.onsuccess = () => {
        db.close();
        resolve((req.result as ArchivedVideoRecord | undefined) ?? null);
      };
      req.onerror = () => {
        db.close();
        resolve(null);
      };
    } catch {
      db.close();
      resolve(null);
    }
  });
}

export async function deleteArchivedVideoRecord(id: string): Promise<void> {
  const db = await openArchiveDb();
  if (!db) return;

  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(ARCHIVE_STORE_NAME, 'readwrite');
      tx.objectStore(ARCHIVE_STORE_NAME).delete(id);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    } catch {
      db.close();
      resolve();
    }
  });
}

export function triggerArchiveBlobDownload(
  blob: Blob,
  filenameBase: string,
  forcedExt?: 'mp4' | 'webm' | 'zip',
): void {
  const ext =
    forcedExt ??
    (blob.type.toLowerCase().includes('zip')
      ? 'zip'
      : blob.type.toLowerCase().includes('webm')
        ? 'webm'
        : 'mp4');
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${slugifyArchiveFilename(filenameBase)}.${ext}`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 5000);
}
