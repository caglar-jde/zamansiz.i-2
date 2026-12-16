export type VoiceLibraryEngine = 'elevenlabs' | 'gemini' | 'neural_free' | 'auto';
export type VoiceLibraryLanguage = 'tr' | 'en' | 'bilingual';

function normalizeVoiceSpeechLang(lang: VoiceLibraryLanguage): 'tr' | 'en' {
  return lang === 'en' ? 'en' : 'tr';
}

export interface SavedVoiceSampleRecord {
  /** Deterministic cache key for engine + language + preset + voice + text */
  key: string;
  presetId: string;
  presetLabel: string;
  voiceName: string;
  engine: VoiceLibraryEngine;
  language: VoiceLibraryLanguage;
  sampleText: string;
  audioDataUrl: string;
  mimeType: string;
  savedAt: string;
}

export interface SavedVoiceClipRecord {
  /** Deterministic key for engine + preset + language + whisper + normalized text */
  key: string;
  presetId: string;
  engine: VoiceLibraryEngine;
  language: VoiceLibraryLanguage;
  isFinalPunch: boolean;
  text: string;
  audioDataUrl: string;
  mimeType: string;
  savedAt: string;
}

const VOICE_LIBRARY_DB_NAME = 'zamansizi_voice_library_v1';
const VOICE_LIBRARY_DB_VERSION = 1;
const SAMPLES_STORE = 'samples';
const CLIPS_STORE = 'clips';

const memorySamples = new Map<string, SavedVoiceSampleRecord>();
const memoryClips = new Map<string, SavedVoiceClipRecord>();

export function normalizeVoiceCacheText(text: string): string {
  return text.trim().replace(/\s+/g, ' ');
}

export function buildVoiceSampleKey(params: {
  engine: VoiceLibraryEngine;
  language: VoiceLibraryLanguage;
  presetId: string;
  voiceName: string;
  sampleText: string;
}): string {
  const normEngine = params.engine || 'auto';
  const normLang = normalizeVoiceSpeechLang(params.language);
  const normText = normalizeVoiceCacheText(params.sampleText).slice(0, 180);
  return `sample|${normEngine}|${normLang}|${params.presetId}|${params.voiceName}|${normText}`;
}

export function buildVoiceClipKey(params: {
  engine: VoiceLibraryEngine;
  language: VoiceLibraryLanguage;
  presetId: string;
  voiceName: string;
  isFinalPunch: boolean;
  text: string;
}): string {
  const normEngine = params.engine || 'auto';
  const normLang = normalizeVoiceSpeechLang(params.language);
  const normText = normalizeVoiceCacheText(params.text);
  return `clip|${normEngine}|${normLang}|${params.presetId}|${params.voiceName}|${params.isFinalPunch ? 'whisper' : 'normal'}|${normText}`;
}

function openVoiceLibraryDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(VOICE_LIBRARY_DB_NAME, VOICE_LIBRARY_DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(SAMPLES_STORE)) {
          db.createObjectStore(SAMPLES_STORE, {keyPath: 'key'});
        }
        if (!db.objectStoreNames.contains(CLIPS_STORE)) {
          db.createObjectStore(CLIPS_STORE, {keyPath: 'key'});
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function saveVoiceSampleRecord(
  record: SavedVoiceSampleRecord,
): Promise<boolean> {
  if (!record.key || !record.audioDataUrl) return false;
  memorySamples.set(record.key, record);
  const db = await openVoiceLibraryDb();
  if (!db) return true;

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(SAMPLES_STORE, 'readwrite');
      tx.objectStore(SAMPLES_STORE).put(record);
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

export async function getVoiceSampleRecord(
  key: string,
): Promise<SavedVoiceSampleRecord | null> {
  const memHit = memorySamples.get(key);
  if (memHit) return memHit;
  const db = await openVoiceLibraryDb();
  if (!db) return null;

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(SAMPLES_STORE, 'readonly');
      const req = tx.objectStore(SAMPLES_STORE).get(key);
      req.onsuccess = () => {
        db.close();
        const found = (req.result as SavedVoiceSampleRecord | undefined) ?? null;
        if (found) {
          memorySamples.set(found.key, found);
        }
        resolve(found);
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

export async function listVoiceSampleRecords(): Promise<SavedVoiceSampleRecord[]> {
  const db = await openVoiceLibraryDb();
  if (!db) {
    return Array.from(memorySamples.values()).sort(
      (a, b) => Date.parse(b.savedAt) - Date.parse(a.savedAt),
    );
  }

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(SAMPLES_STORE, 'readonly');
      const req = tx.objectStore(SAMPLES_STORE).getAll();
      req.onsuccess = () => {
        db.close();
        const rows = Array.isArray(req.result)
          ? (req.result as SavedVoiceSampleRecord[])
          : [];
        for (const row of rows) {
          if (row?.key) memorySamples.set(row.key, row);
        }
        resolve(
          rows.sort((a, b) => (Date.parse(b.savedAt) || 0) - (Date.parse(a.savedAt) || 0)),
        );
      };
      req.onerror = () => {
        db.close();
        resolve(Array.from(memorySamples.values()));
      };
    } catch {
      db.close();
      resolve(Array.from(memorySamples.values()));
    }
  });
}

export async function deleteVoiceSampleRecord(key: string): Promise<void> {
  memorySamples.delete(key);
  const db = await openVoiceLibraryDb();
  if (!db) return;

  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(SAMPLES_STORE, 'readwrite');
      tx.objectStore(SAMPLES_STORE).delete(key);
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

export async function saveVoiceClipRecord(
  record: SavedVoiceClipRecord,
): Promise<boolean> {
  if (!record.key || !record.audioDataUrl || record.audioDataUrl.startsWith('blob:')) {
    return false;
  }
  memoryClips.set(record.key, record);
  const db = await openVoiceLibraryDb();
  if (!db) return true;

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(CLIPS_STORE, 'readwrite');
      tx.objectStore(CLIPS_STORE).put(record);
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

export async function saveVoiceClipsBatch(
  records: SavedVoiceClipRecord[],
): Promise<number> {
  const valid = records.filter(
    (r) => r.key && r.audioDataUrl && !r.audioDataUrl.startsWith('blob:'),
  );
  if (valid.length === 0) return 0;
  for (const r of valid) {
    memoryClips.set(r.key, r);
  }
  const db = await openVoiceLibraryDb();
  if (!db) return valid.length;

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(CLIPS_STORE, 'readwrite');
      const store = tx.objectStore(CLIPS_STORE);
      for (const r of valid) {
        store.put(r);
      }
      tx.oncomplete = () => {
        db.close();
        resolve(valid.length);
      };
      tx.onerror = () => {
        db.close();
        resolve(0);
      };
    } catch {
      db.close();
      resolve(0);
    }
  });
}

export async function getVoiceClipRecord(
  key: string,
): Promise<SavedVoiceClipRecord | null> {
  const memHit = memoryClips.get(key);
  if (memHit) return memHit;
  const db = await openVoiceLibraryDb();
  if (!db) return null;

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(CLIPS_STORE, 'readonly');
      const req = tx.objectStore(CLIPS_STORE).get(key);
      req.onsuccess = () => {
        db.close();
        const found = (req.result as SavedVoiceClipRecord | undefined) ?? null;
        if (found) {
          memoryClips.set(found.key, found);
        }
        resolve(found);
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

export interface SceneClipLookupItem {
  id: number;
  text: string;
  isFinalPunch: boolean;
}

export async function lookupSavedVoiceClipsForScenes(params: {
  scenes: SceneClipLookupItem[];
  engine: VoiceLibraryEngine;
  language: VoiceLibraryLanguage;
  presetId: string;
  voiceName: string;
}): Promise<{
  cachedAudioById: Record<number, string>;
  cachedTextById: Record<number, string>;
  missingSceneIds: number[];
}> {
  const cachedAudioById: Record<number, string> = {};
  const cachedTextById: Record<number, string> = {};
  const missingSceneIds: number[] = [];

  for (const scene of params.scenes) {
    const trimmed = scene.text.trim();
    if (!trimmed) continue;
    const key = buildVoiceClipKey({
      engine: params.engine,
      language: params.language,
      presetId: params.presetId,
      voiceName: params.voiceName,
      isFinalPunch: scene.isFinalPunch,
      text: trimmed,
    });
    const hit = await getVoiceClipRecord(key);
    if (hit?.audioDataUrl) {
      cachedAudioById[scene.id] = hit.audioDataUrl;
      cachedTextById[scene.id] = trimmed;
    } else {
      missingSceneIds.push(scene.id);
    }
  }

  return {cachedAudioById, cachedTextById, missingSceneIds};
}

export function clearMemoryVoiceLibraryForTests(): void {
  memorySamples.clear();
  memoryClips.clear();
}
