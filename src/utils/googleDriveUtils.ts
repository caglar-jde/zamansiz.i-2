import {
  sanitizeSceneAudiosMap,
  type ArchivedTopicEntry,
  type ArchivedVideoSnapshot,
} from './videoArchiveDb';
import {isThemeCategory, type ThemeCategory, type VisualDensity} from './sketchRenderer';

export const ZAMANSIZ_DRIVE_TARGET_FOLDER_ID =
  '1APSnx_-qHKh_2BgVuQCqy2ZiLBLt21Bg';
export const ZAMANSIZ_DRIVE_TARGET_FOLDER_URL = `https://drive.google.com/drive/folders/${ZAMANSIZ_DRIVE_TARGET_FOLDER_ID}`;
export const ZAMANSIZ_DRIVE_ROOT_FOLDER = "Zamansız'ı";
export const ZAMANSIZ_DRIVE_SCENES_SUBFOLDER = 'Sahneler';
export const ZAMANSIZ_DRIVE_CAROUSEL_SUBFOLDER = '4x5 Post';
export const ZAMANSIZ_DRIVE_ARCHIVE_FOLDER = 'Arşiv';
export const ZAMANSIZ_ARCHIVE_JSON_SUFFIX = '.archive.json';

export interface SavedDriveProjectScene {
  id: number;
  title?: string;
  caption: string;
  captionSecondary?: string;
  voiceover: string;
  durationSec?: number;
  carouselHeadline?: string;
  carouselSummary?: string;
}

export interface SavedDriveProjectPayload {
  version: 1;
  savedAt: string;
  videoTitle: string;
  videoSubtitle?: string;
  topicInput: string;
  category?: string;
  selectedPresetId?: string;
  scenes: SavedDriveProjectScene[];
  sceneAudios?: Record<number, string>;
  reelsCaption: string;
  carouselCaption: string;
  hashtagsLine: string;
  reflectionQuestion?: string;
}

export interface DriveArchiveRecordPayload {
  version: 1;
  entry: ArchivedTopicEntry;
  snapshot?: ArchivedVideoSnapshot;
}

export interface ActiveDriveProjectContext {
  /** Existing Google Drive project subfolder ID (never the root folder) */
  folderId: string;
  /** Human-readable name of the Drive folder (e.g. "Kintsugi - 2026-12-10") */
  folderName: string;
  folderLink: string;
  /** Existing `.zamansiz.json` file ID when loaded from GoogleDrivePanel */
  projectJsonFileId?: string;
  /** Linked archive entry ID when opened from VideoArchiveSection */
  archiveEntryId?: string;
  originalTitle: string;
  loadedAt: string;
}

const VALID_VISUAL_DENSITIES = new Set<VisualDensity>([
  'dynamic',
  'single',
  'lino_woodcut',
  'cinematic_horizon',
]);

export function sanitizeDriveEntryName(rawName: string, fallback = 'Proje'): string {
  const cleaned = rawName
    .replace(/[\\/:*?"<>|]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return fallback;
  return cleaned.slice(0, 90);
}

/**
 * Builds a clean, readable per-project subfolder name inside the dedicated
 * Zamansız'ı Drive folder, e.g. `Kintsugi Sanatı - 2026-12-12`.
 */
export function buildDriveProjectFolderName(
  projectTitle: string,
  dateIso?: string,
): string {
  const parsedDate = dateIso ? new Date(dateIso) : new Date();
  const safeDate = Number.isNaN(parsedDate.getTime()) ? new Date() : parsedDate;
  const dateStamp = safeDate.toISOString().slice(0, 10);
  const cleanTitle = sanitizeDriveEntryName(projectTitle, 'Reel').slice(0, 74).trim();
  return `${cleanTitle || 'Reel'} - ${dateStamp}`;
}

/**
 * Generates a brand-new folder name stamped with the current date, adding a
 * numeric suffix (`(2)`, `(3)`, ...) if a folder with the exact same title and
 * date already exists so "Save Fresh" never overwrites or merges into an older copy.
 */
export function buildUniqueFreshDriveFolderName(
  projectTitle: string,
  existingFolderNames: string[],
  dateIso?: string,
): string {
  const baseName = buildDriveProjectFolderName(projectTitle, dateIso);
  const normalizedExisting = new Set(
    existingFolderNames.map((n) => n.trim().toLocaleLowerCase('tr-TR')),
  );
  if (!normalizedExisting.has(baseName.toLocaleLowerCase('tr-TR'))) {
    return baseName;
  }
  for (let n = 2; n <= 99; n += 1) {
    const candidate = `${baseName} (${n})`;
    if (!normalizedExisting.has(candidate.toLocaleLowerCase('tr-TR'))) {
      return candidate;
    }
  }
  return `${baseName} (${Date.now().toString().slice(-4)})`;
}

/**
 * Computes the updated folder name when saving changes back into an existing
 * Google Drive project folder (`Drive'da Güncelle`), excluding `currentFolderId`
 * from collision detection so updating the same folder on the same day keeps
 * a clean `<Title> - YYYY-MM-DD` name without an unnecessary `(2)` suffix.
 */
export function buildUpdatedDriveFolderName(
  projectTitle: string,
  existingSiblingFolders: Array<{id: string; name: string}>,
  currentFolderId: string,
  dateIso?: string,
): string {
  const otherFolderNames = existingSiblingFolders
    .filter((f) => f.id !== currentFolderId)
    .map((f) => f.name);
  return buildUniqueFreshDriveFolderName(
    projectTitle,
    otherFolderNames,
    dateIso ?? new Date().toISOString(),
  );
}

/**
 * Locates an existing Drive file inside a folder to overwrite in-place when
 * updating a previously loaded project (matching by explicit ID, exact name,
 * filename suffix, or numbered slot pattern).
 */
export function findMatchingDriveFileForUpdate(
  files: Array<{id: string; name: string; mimeType?: string}>,
  criteria: {
    preferredFileId?: string;
    exactName?: string;
    suffix?: string;
    slotRegex?: RegExp;
  },
): string | undefined {
  const nonFolders = files.filter(
    (f) => f.mimeType !== 'application/vnd.google-apps.folder',
  );
  if (criteria.preferredFileId) {
    const byId = nonFolders.find((f) => f.id === criteria.preferredFileId);
    if (byId) return byId.id;
  }
  if (criteria.exactName) {
    const targetLower = criteria.exactName.toLowerCase();
    const byName = nonFolders.find((f) => f.name.toLowerCase() === targetLower);
    if (byName) return byName.id;
  }
  if (criteria.suffix) {
    const suffixLower = criteria.suffix.toLowerCase();
    const bySuffix = nonFolders.find((f) =>
      f.name.toLowerCase().endsWith(suffixLower),
    );
    if (bySuffix) return bySuffix.id;
  }
  if (criteria.slotRegex) {
    const bySlot = nonFolders.find((f) => criteria.slotRegex!.test(f.name));
    if (bySlot) return bySlot.id;
  }
  return undefined;
}

export function escapeDriveQueryValue(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

export function formatDriveFileSize(bytesRaw?: string | number): string {
  const bytes = Number(bytesRaw ?? 0);
  if (!Number.isFinite(bytes) || bytes <= 0) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/**
 * Truncates a string so its UTF-8 byte length stays within `maxBytes`.
 * Required because Google Drive `appProperties` enforces a 124-byte limit
 * per key+value pair.
 */
export function truncateUtf8Bytes(input: string, maxBytes: number): string {
  const encoder = new TextEncoder();
  if (encoder.encode(input).length <= maxBytes) return input;
  let result = '';
  let byteCount = 0;
  for (const ch of input) {
    const chBytes = encoder.encode(ch).length;
    if (byteCount + chBytes > maxBytes) break;
    result += ch;
    byteCount += chBytes;
  }
  return result.trimEnd();
}

export function buildDriveArchiveAppProperties(
  entry: ArchivedTopicEntry,
): Record<string, string> {
  const props: Record<string, string> = {
    kind: 'zamansiz_archive_v1',
    archiveId: truncateUtf8Bytes(entry.id, 90),
    topic: truncateUtf8Bytes(entry.topic, 96),
    category: entry.category,
    visualDensity: entry.visualDensity,
    exportedAt: truncateUtf8Bytes(entry.exportedAt, 48),
  };
  if (entry.videoTitle) {
    props.videoTitle = truncateUtf8Bytes(entry.videoTitle, 96);
  }
  if (entry.videoSizeBytes && Number.isFinite(entry.videoSizeBytes)) {
    props.videoSizeBytes = String(Math.round(entry.videoSizeBytes));
  }
  if (entry.driveVideoFileId) {
    props.videoFileId = truncateUtf8Bytes(entry.driveVideoFileId, 96);
  }
  if (entry.driveCarouselZipFileId) {
    props.carouselFileId = truncateUtf8Bytes(entry.driveCarouselZipFileId, 96);
  }
  if (entry.carouselSlideCount && Number.isFinite(entry.carouselSlideCount)) {
    props.carouselSlides = String(Math.round(entry.carouselSlideCount));
  }
  if (entry.published) {
    props.published = '1';
  }
  return props;
}

export function parseDriveArchiveAppProperties(
  file: {
    id: string;
    name: string;
    modifiedTime?: string;
    appProperties?: Record<string, string>;
  },
  archiveFolderId?: string,
): ArchivedTopicEntry | null {
  const props = file.appProperties;
  if (!props || props.kind !== 'zamansiz_archive_v1' || !props.archiveId) {
    return null;
  }
  const rawCategory = props.category as ThemeCategory;
  const category: ThemeCategory = isThemeCategory(rawCategory)
    ? rawCategory
    : 'hayat_dersi';
  const rawDensity = props.visualDensity as VisualDensity;
  const visualDensity: VisualDensity = VALID_VISUAL_DENSITIES.has(rawDensity)
    ? rawDensity
    : 'dynamic';
  const videoSizeBytes = props.videoSizeBytes
    ? Number(props.videoSizeBytes)
    : undefined;
  const videoFileId = props.videoFileId?.trim() || undefined;
  const carouselFileId = props.carouselFileId?.trim() || undefined;
  const carouselSlides = props.carouselSlides
    ? Number(props.carouselSlides)
    : undefined;
  const topic = props.topic?.trim() || props.videoTitle?.trim() || file.name;

  const propTime = props.exportedAt ? Date.parse(props.exportedAt) || 0 : 0;
  const modTime = file.modifiedTime ? Date.parse(file.modifiedTime) || 0 : 0;
  const resolvedExportedAt =
    modTime > propTime
      ? file.modifiedTime!
      : props.exportedAt || file.modifiedTime || new Date().toISOString();

  return {
    id: props.archiveId,
    topic,
    videoTitle: props.videoTitle?.trim() || topic,
    category,
    visualDensity,
    exportedAt: resolvedExportedAt,
    published: props.published === '1' ? true : undefined,
    hasVideoBlob: false,
    hasCarouselZip: Boolean(carouselFileId),
    carouselSlideCount:
      carouselSlides && Number.isFinite(carouselSlides) && carouselSlides > 0
        ? carouselSlides
        : undefined,
    hasSnapshot: true,
    videoSizeBytes:
      videoSizeBytes && Number.isFinite(videoSizeBytes) && videoSizeBytes > 0
        ? videoSizeBytes
        : undefined,
    syncedToDrive: true,
    driveFolderId: archiveFolderId,
    driveSnapshotFileId: file.id,
    driveVideoFileId: videoFileId,
    driveVideoWebViewLink: videoFileId
      ? `https://drive.google.com/file/d/${videoFileId}/view`
      : undefined,
    driveCarouselZipFileId: carouselFileId,
    driveCarouselZipWebViewLink: carouselFileId
      ? `https://drive.google.com/file/d/${carouselFileId}/view`
      : undefined,
  };
}

export function parseDriveArchiveRecord(
  raw: unknown,
): DriveArchiveRecordPayload | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const rawEntry = obj.entry;
  if (!rawEntry || typeof rawEntry !== 'object') return null;
  const e = rawEntry as Record<string, unknown>;
  if (typeof e.id !== 'string' || !e.id.trim()) return null;

  const rawCategory = e.category as ThemeCategory;
  const category: ThemeCategory = isThemeCategory(rawCategory)
    ? rawCategory
    : 'hayat_dersi';
  const rawDensity = e.visualDensity as VisualDensity;
  const visualDensity: VisualDensity = VALID_VISUAL_DENSITIES.has(rawDensity)
    ? rawDensity
    : 'dynamic';

  const topic =
    typeof e.topic === 'string' && e.topic.trim()
      ? e.topic.trim()
      : typeof e.videoTitle === 'string' && e.videoTitle.trim()
        ? e.videoTitle.trim()
        : 'Arşiv Videosu';

  const entry: ArchivedTopicEntry = {
    id: e.id.trim(),
    topic,
    videoTitle:
      typeof e.videoTitle === 'string' && e.videoTitle.trim()
        ? e.videoTitle.trim()
        : topic,
    category,
    visualDensity,
    exportedAt:
      typeof e.exportedAt === 'string' && e.exportedAt.trim()
        ? e.exportedAt.trim()
        : new Date().toISOString(),
    published: typeof e.published === 'boolean' ? e.published : undefined,
    publishedAt:
      typeof e.publishedAt === 'string' && e.publishedAt.trim()
        ? e.publishedAt.trim()
        : undefined,
    hasVideoBlob: false,
    hasCarouselZip: Boolean(e.driveCarouselZipFileId || e.hasCarouselZip),
    carouselSlideCount:
      typeof e.carouselSlideCount === 'number' &&
      Number.isFinite(e.carouselSlideCount) &&
      e.carouselSlideCount > 0
        ? e.carouselSlideCount
        : undefined,
    hasSnapshot: Boolean(obj.snapshot && typeof obj.snapshot === 'object'),
    videoSizeBytes:
      typeof e.videoSizeBytes === 'number' &&
      Number.isFinite(e.videoSizeBytes) &&
      e.videoSizeBytes > 0
        ? e.videoSizeBytes
        : undefined,
    syncedToDrive: true,
    driveFolderId:
      typeof e.driveFolderId === 'string' ? e.driveFolderId : undefined,
    driveSnapshotFileId:
      typeof e.driveSnapshotFileId === 'string'
        ? e.driveSnapshotFileId
        : undefined,
    driveVideoFileId:
      typeof e.driveVideoFileId === 'string' ? e.driveVideoFileId : undefined,
    driveVideoWebViewLink:
      typeof e.driveVideoWebViewLink === 'string'
        ? e.driveVideoWebViewLink
        : undefined,
    driveCarouselZipFileId:
      typeof e.driveCarouselZipFileId === 'string'
        ? e.driveCarouselZipFileId
        : undefined,
    driveCarouselZipWebViewLink:
      typeof e.driveCarouselZipWebViewLink === 'string'
        ? e.driveCarouselZipWebViewLink
        : undefined,
  };

  let snapshot: ArchivedVideoSnapshot | undefined;
  if (obj.snapshot && typeof obj.snapshot === 'object') {
    const snap = obj.snapshot as ArchivedVideoSnapshot;
    if (Array.isArray(snap.scenes) && snap.scenes.length > 0) {
      snapshot = snap;
    }
  }

  return {
    version: 1,
    entry,
    snapshot,
  };
}

export function parseSavedDriveProject(raw: unknown): SavedDriveProjectPayload | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  if (!Array.isArray(obj.scenes) || obj.scenes.length === 0) return null;

  const scenes: SavedDriveProjectScene[] = [];
  for (let i = 0; i < obj.scenes.length; i += 1) {
    const item = obj.scenes[i];
    if (!item || typeof item !== 'object') continue;
    const s = item as Record<string, unknown>;
    const caption = typeof s.caption === 'string' ? s.caption.trim() : '';
    const voiceover = typeof s.voiceover === 'string' ? s.voiceover.trim() : '';
    if (!caption && !voiceover) continue;
    scenes.push({
      id: typeof s.id === 'number' && Number.isFinite(s.id) ? s.id : i + 1,
      title: typeof s.title === 'string' ? s.title : undefined,
      caption,
      captionSecondary:
        typeof s.captionSecondary === 'string' ? s.captionSecondary : undefined,
      voiceover,
      durationSec:
        typeof s.durationSec === 'number' && Number.isFinite(s.durationSec)
          ? s.durationSec
          : undefined,
      carouselHeadline:
        typeof s.carouselHeadline === 'string' ? s.carouselHeadline : undefined,
      carouselSummary:
        typeof s.carouselSummary === 'string' ? s.carouselSummary : undefined,
    });
  }

  if (scenes.length === 0) return null;

  const videoTitle =
    typeof obj.videoTitle === 'string' && obj.videoTitle.trim()
      ? obj.videoTitle.trim()
      : 'Kaydedilen Proje';

  const cleanSceneAudios = sanitizeSceneAudiosMap(
    obj.sceneAudios && typeof obj.sceneAudios === 'object'
      ? (obj.sceneAudios as Record<string, string>)
      : undefined,
  );

  return {
    version: 1,
    savedAt:
      typeof obj.savedAt === 'string' ? obj.savedAt : new Date().toISOString(),
    videoTitle,
    videoSubtitle:
      typeof obj.videoSubtitle === 'string' ? obj.videoSubtitle : undefined,
    topicInput:
      typeof obj.topicInput === 'string' && obj.topicInput.trim()
        ? obj.topicInput.trim()
        : videoTitle,
    category: typeof obj.category === 'string' ? obj.category : undefined,
    selectedPresetId:
      typeof obj.selectedPresetId === 'string' && obj.selectedPresetId.trim()
        ? obj.selectedPresetId.trim()
        : undefined,
    scenes,
    sceneAudios:
      Object.keys(cleanSceneAudios).length > 0 ? cleanSceneAudios : undefined,
    reelsCaption: typeof obj.reelsCaption === 'string' ? obj.reelsCaption : '',
    carouselCaption:
      typeof obj.carouselCaption === 'string' ? obj.carouselCaption : '',
    hashtagsLine: typeof obj.hashtagsLine === 'string' ? obj.hashtagsLine : '',
    reflectionQuestion:
      typeof obj.reflectionQuestion === 'string'
        ? obj.reflectionQuestion
        : undefined,
  };
}
