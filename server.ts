import 'dotenv/config';
import crypto from 'crypto';
import cookieParser from 'cookie-parser';
import express from 'express';
import fs from 'fs';
import http from 'http';
import os from 'os';
import path from 'path';
import {fileURLToPath} from 'url';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {registerVideoExportRoutes} from './server/videoExportRoutes.ts';
import {registerPasswordGate} from './server/passwordGate.ts';
import {registerRenderDeployInfoRoute} from './server/renderDeployInfo.ts';
import {resolveFfmpegBinary} from './server/mp4Transcoder.ts';
import {
  detectPeakStartOffsetFromSamples,
  MUSIC_CLIP_DURATION_SEC,
} from './src/utils/darkwaveSynth.ts';
import {GoogleGenAI, ThinkingLevel, Type} from '@google/genai';
import {
  extractErrorMessage,
  isDailyQuotaErrorMessage,
  isRateLimitErrorMessage,
  isTransientErrorMessage,
  parseRetryDelayMs,
} from './src/utils/geminiQuota.ts';
import {MsEdgeTTS, OUTPUT_FORMAT} from 'msedge-tts';
import {
  CURATED_POPULAR_ONLINE_TRACKS,
  isValidOnlineMusicFilename,
  searchOnlineMusicCatalog,
  type OnlineMusicCategory,
  type RawIncompetechPiece,
} from './src/utils/onlineMusicCatalog.ts';
import {
  filterAndRankJamendoTracks,
  resolveJamendoSpeedParam,
  resolveJamendoTags,
  isValidJamendoId,
  normalizeJamendoTrack,
  type JamendoTrack,
} from './src/utils/jamendo.ts';
import {
  adjustRateForFinalWhisper,
  normalizeVoiceEngineMode,
  resolveNeuralVoiceProfile,
  sanitizeNeuralTtsText,
  type NeuralVoiceProfile,
  type ResolvedVoiceEngine,
} from './src/utils/neuralTtsConfig.ts';
import {
  buildFinalWhisperStylePrompt,
  buildGeminiDirectorPrompt,
  buildNaturalFlowFinalWhisperPrompt,
  buildPronunciationStyleHint,
  buildPureWhisperTailStylePrompt,
  buildTurkishPhoneticsStyleHint,
  containsForeignPronunciationTerm,
  normalizeSpeechPronunciation,
  prepareFinalWhisperSpeechText,
  resolveTtsLanguageCode,
  splitFinalWhisperClause,
  type SpeechLanguage,
} from './src/utils/pronunciationNormalizer.ts';
import {
  float32ToInt16Buffer,
  int16BufferToFloat32,
  spliceLeadAndNaturalWhisperPcm,
  synthesizeLpcWhisperPcm,
} from './src/utils/whisperDsp.ts';
import {
  CONTENT_MAIN_TOPICS,
  DEFAULT_MAIN_TOPIC,
  formatConciseTrendSummary,
  getMainTopic,
  isContentMainTopicId,
  isMainTopicId,
  type MainTopicId,
} from './src/utils/trendingTitles.ts';
import type {ThemeCategory} from './src/utils/sketchRenderer.ts';
import {
  TURKISH_LONG_VOWEL_PROMPT_RULE,
  applyTurkishLongVowelMarksDeep,
} from './src/utils/turkishLongVowels.ts';
import {
  ANTI_REPETITION_AND_DEPTH_RULES,
  DIRECT_HOOK_OPENING_RULES,
  NARRATIVE_COHERENCE_RULES,
  RETENTION_ESCALATION_RULES,
  SCRIPT_PROMPT_VERSION,
  VISUAL_STAGING_PROMPT_RULES,
  buildAllHookOptionsInstructions,
  buildHookStyleInstruction,
  buildPreviousVideosAvoidanceRule,
  buildSceneRevisionContinuityRule,
  buildSceneRoleRule,
} from './src/utils/scriptPromptRules.ts';
import {
  findSimilarPreviousVideos,
  isNearDuplicateTopic,
  pickFreshNarrativeLens,
  type PreviousVideoMemoryItem,
} from './src/utils/contentOriginality.ts';
import {
  ELEVENLABS_MODEL_ID,
  ELEVENLABS_OUTPUT_FORMAT,
  ELEVENLABS_VOICE_SETTINGS,
  buildElevenLabsSceneText,
  describeElevenLabsError,
  normalizeElevenLabsApiKey,
  resolveElevenLabsLanguageCode,
  resolveElevenLabsVoice,
} from './src/utils/elevenLabsTts.ts';
import {
  getCarouselAngle,
  normalizeCarouselAngleResult,
} from './src/utils/carouselAngles.ts';
import {
  buildBatchedTtsScript,
  ensureWavBuffer,
  splitWavIntoScenes,
} from './src/utils/wavSplitter.ts';
import {
  applyGeminiTtsExhaustedToState,
  applyGeminiTtsSuccessToState,
  computeTtsQuotaSnapshot,
  createEmptyQuotaState,
  normalizeQuotaStateForNow,
  type PersistedTtsQuotaState,
  type TtsQuotaSnapshot,
} from './src/utils/ttsQuotaTracker.ts';

const execFileAsync = promisify(execFile);

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const DISK_CACHE_DIR = path.join(os.tmpdir(), 'kasvet-tts-cache');
// One quota counter per API key (only a short fingerprint is used, never the key),
// so switching to a different Gemini key starts with its own fresh daily count
const GEMINI_KEY_FINGERPRINT = crypto
  .createHash('sha256')
  .update(String(process.env.GEMINI_API_KEY ?? ''))
  .digest('hex')
  .slice(0, 12);
const TTS_QUOTA_STATE_PATH = path.join(
  DISK_CACHE_DIR,
  `tts-quota-state-v2-${GEMINI_KEY_FINGERPRINT}.json`,
);
const SCRIPT_CACHE_DIR = path.join(os.tmpdir(), 'kasvet-script-cache');
const TRENDING_CACHE_DIR = path.join(os.tmpdir(), 'kasvet-trends-cache');
const MUSIC_CACHE_DIR = path.join(os.tmpdir(), 'kasvet-music-cache');
// Voice preview samples & voiced clips live in the project folder (not temp) so
// previously voiced ElevenLabs & Gemini clips don't get wiped across restarts.
const VOICE_SAMPLE_DIR = path.join(__dirname, '.cache', 'voice-samples');
const TTS_LIBRARY_DIR = path.join(__dirname, '.cache', 'tts-library');
try {
  fs.mkdirSync(VOICE_SAMPLE_DIR, {recursive: true});
  fs.mkdirSync(TTS_LIBRARY_DIR, {recursive: true});
  fs.mkdirSync(DISK_CACHE_DIR, {recursive: true});
  fs.mkdirSync(SCRIPT_CACHE_DIR, {recursive: true});
  fs.mkdirSync(TRENDING_CACHE_DIR, {recursive: true});
  fs.mkdirSync(MUSIC_CACHE_DIR, {recursive: true});
} catch {
  // ignore tmp mkdir errors
}

const LEGACY_TTS_QUOTA_STATE_PATH = path.join(DISK_CACHE_DIR, 'tts-quota-state-v1.json');

function loadPersistedTtsQuotaState(): PersistedTtsQuotaState {
  try {
    // One-time move: the old shared counter belonged to the key in use at that time
    if (!fs.existsSync(TTS_QUOTA_STATE_PATH) && fs.existsSync(LEGACY_TTS_QUOTA_STATE_PATH)) {
      fs.renameSync(LEGACY_TTS_QUOTA_STATE_PATH, TTS_QUOTA_STATE_PATH);
    }
    if (fs.existsSync(TTS_QUOTA_STATE_PATH)) {
      const parsed = JSON.parse(
        fs.readFileSync(TTS_QUOTA_STATE_PATH, 'utf-8'),
      ) as PersistedTtsQuotaState;
      return normalizeQuotaStateForNow(parsed);
    }
  } catch {
    // ignore corrupt quota file
  }
  return createEmptyQuotaState();
}

let ttsQuotaState: PersistedTtsQuotaState = loadPersistedTtsQuotaState();

function persistTtsQuotaState(nextState: PersistedTtsQuotaState): void {
  ttsQuotaState = normalizeQuotaStateForNow(nextState);
  try {
    fs.writeFileSync(
      TTS_QUOTA_STATE_PATH,
      JSON.stringify(ttsQuotaState),
      'utf-8',
    );
  } catch {
    // ignore tmp write errors
  }
}

function getTtsQuotaSnapshot(): TtsQuotaSnapshot {
  const normalized = normalizeQuotaStateForNow(ttsQuotaState);
  if (normalized.dayKey !== ttsQuotaState.dayKey) {
    persistTtsQuotaState(normalized);
  } else {
    ttsQuotaState = normalized;
  }
  return {...computeTtsQuotaSnapshot(ttsQuotaState), keyId: GEMINI_KEY_FINGERPRINT};
}

const INCOMPETECH_CATALOG_URL =
  'https://incompetech.com/music/royalty-free/pieces.json';
const INCOMPETECH_MP3_BASE_URL =
  'https://incompetech.com/music/royalty-free/mp3-royaltyfree/';
const ONLINE_CATALOG_TTL_MS = 60 * 60 * 1000;
const MAX_PROXY_AUDIO_BYTES = 15 * 1024 * 1024;

// Jamendo (modern independent CC music). Needs JAMENDO_CLIENT_ID from devportal.jamendo.com.
const JAMENDO_TRACKS_API = 'https://api.jamendo.com/v3.0/tracks/';
const JAMENDO_SEARCH_TTL_MS = 60 * 60 * 1000;
const jamendoSearchCache = new Map<string, {expiresAt: number; tracks: JamendoTrack[]}>();
/** Jamendo track id -> mp3 stream URL, filled by searches so the proxy rarely calls the API */
const jamendoAudioUrlCache = new Map<string, string>();

function getJamendoClientId(): string {
  return String(process.env.JAMENDO_CLIENT_ID ?? '').trim();
}

function isJamendoAudioUrl(raw: unknown): raw is string {
  if (typeof raw !== 'string' || !raw) return false;
  try {
    const u = new URL(raw);
    return u.protocol === 'https:' && (u.hostname === 'jamendo.com' || u.hostname.endsWith('.jamendo.com'));
  } catch {
    return false;
  }
}

async function fetchJamendoTracks(
  params: Record<string, string>,
): Promise<Array<Record<string, unknown>>> {
  const clientId = getJamendoClientId();
  if (!clientId) throw new Error('JAMENDO_CLIENT_ID tanımlı değil.');
  const url = new URL(JAMENDO_TRACKS_API);
  url.searchParams.set('client_id', clientId);
  url.searchParams.set('format', 'json');
  url.searchParams.set('audioformat', 'mp32');
  url.searchParams.set('include', 'licenses musicinfo');
  url.searchParams.set('type', 'single albumtrack');
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  const resp = await fetch(url, {
    headers: {'User-Agent': 'ZamansizStudio/1.0'},
    signal: AbortSignal.timeout(12000),
  });
  if (!resp.ok) throw new Error(`Jamendo yanıt vermedi (HTTP ${resp.status}).`);
  const json = (await resp.json()) as {
    headers?: {status?: string; error_message?: string};
    results?: Array<Record<string, unknown>>;
  };
  if (json.headers?.status !== 'success') {
    throw new Error(`Jamendo hatası: ${json.headers?.error_message || 'bilinmeyen hata'}`);
  }
  const results = Array.isArray(json.results) ? json.results : [];
  for (const r of results) {
    if (isValidJamendoId(String(r.id ?? '')) && isJamendoAudioUrl(r.audio)) {
      jamendoAudioUrlCache.set(String(r.id), r.audio);
    }
  }
  return results;
}

/** mp3 URL for a Jamendo track that may legally be used under a video, or null. */
async function resolveJamendoAudioUrl(jamendoId: string): Promise<string | null> {
  const cached = jamendoAudioUrlCache.get(jamendoId);
  if (cached) return cached;
  const [raw] = await fetchJamendoTracks({id: jamendoId, limit: '1'});
  if (!raw || !normalizeJamendoTrack(raw, {allowNonCommercial: true})) return null;
  return isJamendoAudioUrl(raw.audio) ? raw.audio : null;
}

let onlineCatalogCache: {
  expiresAt: number;
  pieces: RawIncompetechPiece[];
  validFilenames: Set<string>;
} | null = null;

async function getOnlineMusicCatalog(): Promise<{
  pieces: RawIncompetechPiece[];
  validFilenames: Set<string>;
}> {
  if (onlineCatalogCache && onlineCatalogCache.expiresAt > Date.now()) {
    return {
      pieces: onlineCatalogCache.pieces,
      validFilenames: onlineCatalogCache.validFilenames,
    };
  }

  const validFilenames = new Set<string>(
    CURATED_POPULAR_ONLINE_TRACKS.map((t) => t.filename),
  );
  let pieces: RawIncompetechPiece[] = [];
  try {
    const resp = await fetch(INCOMPETECH_CATALOG_URL, {
      headers: {'User-Agent': 'ZamansizStudio/1.0'},
      signal: AbortSignal.timeout(8000),
    });
    if (resp.ok) {
      const json = (await resp.json()) as unknown;
      if (Array.isArray(json)) {
        pieces = json as RawIncompetechPiece[];
        for (const p of pieces) {
          const fn = String(p?.filename ?? '').trim();
          if (isValidOnlineMusicFilename(fn)) {
            validFilenames.add(fn);
          }
        }
      }
    }
  } catch (err) {
    console.warn('Online music catalog fetch fallback to curated tracks:', getErrorMessage(err));
  }

  onlineCatalogCache = {
    expiresAt: Date.now() + ONLINE_CATALOG_TTL_MS,
    pieces,
    validFilenames,
  };
  return {pieces, validFilenames};
}

interface VoiceoverClip {
  id: number;
  audioBase64: string;
  mimeType: string;
}

interface TrendingTopicItem {
  id: string;
  mainTopic: MainTopicId;
  topic: string;
  shortLabel: string;
  category: ThemeCategory;
  trendReason: string;
  trendTag: string;
}

interface TrendingSourceItem {
  title: string;
  uri: string;
}

interface TrendingTopicsPayload {
  pulseSummary: string;
  topics: TrendingTopicItem[];
  sources: TrendingSourceItem[];
  updatedAt: string;
  grounded: boolean;
}

const TRENDING_TTL_MS = 60 * 60 * 1000;
const voiceoverCache = new Map<string, VoiceoverClip[]>();
const scriptCache = new Map<string, Record<string, unknown>>();
const trendingCache = new Map<string, {expiresAt: number; payload: TrendingTopicsPayload}>();

function extractJsonObject(rawText: string): Record<string, unknown> | null {
  const cleaned = rawText
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  try {
    return JSON.parse(cleaned) as Record<string, unknown>;
  } catch {
    const startIdx = cleaned.indexOf('{');
    const endIdx = cleaned.lastIndexOf('}');
    if (startIdx >= 0 && endIdx > startIdx) {
      try {
        return JSON.parse(cleaned.slice(startIdx, endIdx + 1)) as Record<string, unknown>;
      } catch {
        return null;
      }
    }
    return null;
  }
}

let cachedClientApiKey: string | null = null;
let cachedAiClient: GoogleGenAI | null = null;
let cachedTtsAiClient: GoogleGenAI | null = null;
const TTS_DAILY_COOLDOWN_MS = 15 * 60 * 1000;
const ttsModelCooldownUntil = new Map<string, number>();
const TEXT_PRIMARY_MODEL = 'gemini-4-hydrogen';
const TEXT_FALLBACK_MODEL = 'gemini-3.5-flash-lite';
const TEXT_PRIMARY_COOLDOWN_MS = 90 * 1000;
let primaryTextModelCooldownUntil = 0;

function getClients() {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error(
      'GEMINI_API_KEY bulunamadı. Lütfen Settings > Secrets panelinden API anahtarınızı kontrol edin.',
    );
  }

  if (cachedClientApiKey !== apiKey || !cachedAiClient || !cachedTtsAiClient) {
    cachedClientApiKey = apiKey;
    ttsModelCooldownUntil.clear();
    primaryTextModelCooldownUntil = 0;
    cachedAiClient = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });

    // speechMetadata and speechConfig require v1beta on @google/genai >= 3.0.0
    cachedTtsAiClient = new GoogleGenAI({
      apiKey,
      apiVersion: 'v1beta',
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }

  return {ai: cachedAiClient, ttsAi: cachedTtsAiClient};
}

function getErrorMessage(error: unknown): string {
  return extractErrorMessage(error);
}

function isDailyQuotaError(error: unknown): boolean {
  return isDailyQuotaErrorMessage(getErrorMessage(error));
}

function isRateLimitError(error: unknown): boolean {
  return isRateLimitErrorMessage(getErrorMessage(error));
}

function isTransientError(error: unknown): boolean {
  return isTransientErrorMessage(getErrorMessage(error));
}

async function withRetry<T>(
  fn: () => Promise<T>,
  maxAttempts = 3,
  maxWaitMs = 4500,
): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (error) {
      lastError = error;
      if (!isTransientError(error) || attempt === maxAttempts - 1) {
        throw error;
      }
      const msg = getErrorMessage(error);
      const parsedDelay = parseRetryDelayMs(msg, maxWaitMs);
      const jitter = Math.floor(Math.random() * 250);
      const baseDelay = isRateLimitError(error)
        ? 1800 * Math.pow(2, attempt) + jitter
        : 750 * Math.pow(2, attempt) + jitter;
      const waitMs = Math.min(maxWaitMs, parsedDelay ?? baseDelay);
      await new Promise((resolve) => setTimeout(resolve, waitMs));
    }
  }
  throw lastError;
}

async function generateTextWithFallback(
  ai: GoogleGenAI,
  params: {
    contents: unknown;
    config: Record<string, unknown>;
    useThinkingLow?: boolean;
    thinkingLevel?: 'low' | 'medium' | 'high';
    fallbackAttempts?: number;
  },
) {
  if (Date.now() >= primaryTextModelCooldownUntil) {
    try {
      const resolvedThinking =
        params.thinkingLevel === 'high'
          ? ThinkingLevel.HIGH
          : params.thinkingLevel === 'medium'
            ? ThinkingLevel.MEDIUM
            : params.thinkingLevel === 'low' || params.useThinkingLow
              ? ThinkingLevel.LOW
              : undefined;
      const primaryConfig = resolvedThinking
        ? {...params.config, thinkingConfig: {thinkingLevel: resolvedThinking}}
        : params.config;
      return await withRetry(
        () =>
          ai.models.generateContent({
            model: TEXT_PRIMARY_MODEL,
            contents: params.contents as never,
            config: primaryConfig as never,
          }),
        1,
        2500,
      );
    } catch (primaryErr) {
      if (!isTransientError(primaryErr) && !isDailyQuotaError(primaryErr)) {
        throw primaryErr;
      }
      primaryTextModelCooldownUntil = Date.now() + TEXT_PRIMARY_COOLDOWN_MS;
    }
  }

  return await withRetry(
    () =>
      ai.models.generateContent({
        model: TEXT_FALLBACK_MODEL,
        contents: params.contents as never,
        config: params.config as never,
      }),
    params.fallbackAttempts ?? 3,
    2500,
  );
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(cookieParser());
  // Health check for the host (Render); stays outside the password gate.
  app.get('/healthz', (_req, res) => {
    res.type('text').send('ok');
  });
  // In development, replace any previously registered VitePWA dev service worker
  // with a self-unregistering cleanup worker so cached HTML never masks /login
  // or Vite module updates with a blank white screen.
  if (process.env.NODE_ENV !== 'production') {
    app.get('/dev-sw.js', (_req, res) => {
      res.setHeader('Cache-Control', 'no-store');
      res.type('application/javascript; charset=utf-8').send(
        [
          "self.addEventListener('install', () => { self.skipWaiting(); });",
          "self.addEventListener('activate', (event) => {",
          '  event.waitUntil((async () => {',
          '    try {',
          '      const keys = await caches.keys();',
          '      await Promise.all(keys.map((k) => caches.delete(k)));',
          '    } catch {}',
          '    try { await self.registration.unregister(); } catch {}',
          "    const clients = await self.clients.matchAll({type: 'window', includeUncontrolled: true});",
          '    for (const client of clients) {',
          '      try { await client.navigate(client.url); } catch {}',
          '    }',
          '  })());',
          '});',
          '',
        ].join('\n'),
      );
    });
  }
  registerPasswordGate(app);
  app.use(express.json({limit: '45mb'}));
  registerVideoExportRoutes(app);
  // "Son güncelleme" read live from the Render API (service updatedAt + live deploy)
  registerRenderDeployInfoRoute(app);

  app.post('/api/trending-topics', async (req, res) => {
    try {
      const {ai} = getClients();
      const body = (req.body ?? {}) as {
        mainTopic?: string;
        languageMode?: 'tr' | 'en' | 'bilingual';
        excludeTopics?: string[];
        forceRefresh?: boolean;
      };

      // One main topic per request: only that main topic's story topics are generated
      const mainTopicId: MainTopicId = isMainTopicId(body.mainTopic)
        ? body.mainTopic
        : DEFAULT_MAIN_TOPIC;
      const mainTopic = getMainTopic(mainTopicId);
      const isJapaneseFilter = mainTopicId === 'japon';
      const languageMode = body.languageMode ?? 'tr';
      const excludeTopics = Array.isArray(body.excludeTopics)
        ? body.excludeTopics.map((t) => String(t).trim()).filter(Boolean).slice(0, 80)
        : [];
      const forceRefresh = Boolean(body.forceRefresh);

      const cacheKey = `v6:${languageMode}:${mainTopicId}`;
      const diskCachePath = path.join(
        TRENDING_CACHE_DIR,
        `${crypto.createHash('sha256').update(cacheKey).digest('hex')}.json`,
      );

      const tryServeFilteredCache = (
        entry: {expiresAt: number; payload: TrendingTopicsPayload} | undefined,
      ): boolean => {
        if (!entry || entry.expiresAt <= Date.now() || !entry.payload?.topics?.length) {
          return false;
        }
        const freshTopics =
          excludeTopics.length > 0
            ? entry.payload.topics.filter(
                (t) => !isNearDuplicateTopic(t.topic, excludeTopics, 0.48),
              )
            : entry.payload.topics;
        // If archived/previously made videos collide with cached items and leave < 4 fresh ones,
        // bypass the cache automatically so the user gets genuinely brand-new topics.
        if (freshTopics.length < Math.min(4, entry.payload.topics.length)) {
          return false;
        }
        res.json({
          ...entry.payload,
          topics: freshTopics,
          fromCache: true,
        });
        return true;
      };

      if (!forceRefresh) {
        const memCached = trendingCache.get(cacheKey);
        if (tryServeFilteredCache(memCached)) {
          return;
        }
        try {
          if (fs.existsSync(diskCachePath)) {
            const diskEntry = JSON.parse(
              fs.readFileSync(diskCachePath, 'utf8'),
            ) as {expiresAt: number; payload: TrendingTopicsPayload};
            if (diskEntry?.expiresAt > Date.now() && diskEntry?.payload?.topics?.length) {
              trendingCache.set(cacheKey, diskEntry);
              if (tryServeFilteredCache(diskEntry)) {
                return;
              }
            }
          }
        } catch {
          // ignore disk cache read errors
        }
      }

      const todayIso = new Date().toISOString().slice(0, 10);
      const isEnglish = languageMode === 'en';
      const excludeClause =
        excludeTopics.length > 0
          ? [
              'DAHA ÖNCE ÜRETİLMİŞ / HARİÇ TUTULACAK KONULAR (KESİN TEKRAR YASAĞI):',
              'Aşağıdaki başlıkları, bunların farklı kelimelerle yeniden yazılmış hâllerini, aynı filozof/deney/ana fikri işleyen benzerlerini KESİNLİKLE önerme. Eğer aynı geniş temadan bir konu seçeceksen bile başlığı, sorusu, örneği ve bakış açısı %100 farklı, yepyeni bir açıdan olsun:',
              ...excludeTopics.slice(0, 45).map((t) => `- ${t}`),
            ].join('\n')
          : '';
      const isPopular = Boolean(mainTopic.mixed);
      const describeTopics = (list: typeof CONTENT_MAIN_TOPICS) =>
        list.map((m) => `${m.id} = ${m.labelTr} (${m.hintTr})`).join('; ');
      // Other main topics are listed separately in the app; keep stories inside this one
      const otherMainTopicsClause = describeTopics(
        CONTENT_MAIN_TOPICS.filter((m) => m.id !== mainTopicId),
      );

      const scopeLines = isPopular
        ? [
            `Ana Konu: Popüler. ${mainTopic.promptFocus}`,
            `Seçebileceğin ana konular (id = ad): ${describeTopics(CONTENT_MAIN_TOPICS)}.`,
            'Google Arama verilerini kullanarak bu ana konuların tamamı arasından, şu an izlenme, izlenme süresi, kaydetme ve paylaşım performansı EN YÜKSEK olacağını öngördüğün tam 6 hikâye konusu seç ve en yüksek beklentiden başlayarak sırala.',
            '- Her konu için mainTopic alanına ait olduğu ana konunun id\'sini yaz (yalnızca yukarıdaki id\'lerden biri). Aynı ana konudan en fazla 2 konu olsun.',
            '- trendReason: EN FAZLA 5–8 KELİME (en fazla 52 karakter), günlük ve sade dilde tek satırlık özet yaz; videonun ne anlattığını hemen anlaşılır kıl. "Modern bireylerin...", "yüksek kaydetme alıyor", "sosyal medyada çok paylaşılıyor" gibi uzun analiz/pazarlama cümleleri YASAK.',
          ]
        : [
            `Ana Konu: ${mainTopic.labelTr}. Odak: ${mainTopic.promptFocus}`,
            'Google Arama verilerini kullanarak bu ana konu içinde şu an sosyal medyada yankı uyandıran, insanların "tam beni anlatıyor" diyerek kaydedeceği ve paylaşacağı tam 6 adet hikâye konusu belirle. Hepsi YALNIZCA bu ana konuya ait olsun; başka ana konulara kayma.',
            `Şu ana konular uygulamada ayrı listeleniyor; onların kişilerini ve temalarını bu ana konuda KULLANMA: ${otherMainTopicsClause}.`,
          ];

      const promptText = [
        `Bugünün tarihi: ${todayIso}.`,
        'Sen Instagram Reels, TikTok ve YouTube Shorts üzerinde yüksek kaydetme, paylaşım ve yorum alan "Zamansız\'ı (@zamansiz.i)" kanalı için minimalist felsefe, psikoloji, ilişkiler ve hayat dersi videolarının hikâye editörüsün.',
        ...scopeLines,
        isJapaneseFilter ? '' : 'Kintsugi konusunu önerme.',
        isEnglish
          ? 'Dil: Tüm başlıkları (topic, shortLabel), pulseSummary, trendReason ve trendTag alanlarını doğal, sade ve çarpıcı İNGİLİZCE yaz.'
          : 'Dil: Tüm başlıkları (topic, shortLabel), pulseSummary, trendReason ve trendTag alanlarını doğal, sade ve çarpıcı TÜRKÇE yaz.',
        excludeClause,
        'Kurallar:',
        '- Her hikâye konusu ayrı bir videonun konusu olsun ve 6 konu birbirinin tekrarı ya da farklı ifadesi OLMASIN; her biri farklı bir kişi, olay, fikir veya duygu ele alsın.',
        '- Tarzları karıştır: bazıları gerçek bir kişi, olay veya deney anlatısı ("Kişi/Kavram: çarpıcı açılım" biçiminde), bazıları izleyicinin iç sesini yakalayan duygusal bir tespit, bazıları merak uyandıran bir soru olsun. Başlıkları bu ana konuya özgü, yepyeni cümlelerle kur.',
        '- Konular klişe olmasın; günümüz insanının gerçek ruh haline veya güncel tartışmalara dokunsun. Gerçek kişi, olay ve deneylerde uydurma ayrıntı verme.',
        '- topic: tek bakışta anlaşılacak netlikte, 4–8 kelime, en fazla 52 karakter olsun (uzun ve karmaşık cümleler YASAK).',
        '- shortLabel 2-4 kelimelik kısa etiket olsun.',
        isPopular
          ? ''
          : '- trendReason: EN FAZLA 5–8 KELİME (en fazla 52 karakter), günlük ve sade dilde tek satırlık özet olsun; sadece bu hikâyede ne anlatıldığını netçe söylesin. "Modern bireylerin...", "yüksek kaydetme alıyor", "sosyal medyada çok paylaşılıyor" gibi uzun analiz cümleleri KESİNLİKLE YASAK.',
        isEnglish
          ? '- trendTag: 1-2 word English highlight (e.g. "High Saves", "Viral Hook", "Trending", "Deep Resonance").'
          : '- trendTag: 1-2 kelimelik TÜRKÇE vurgu; İngilizce kelime kullanma (ör. "Yüksek Kaydetme", "Viral Kanca", "Gündem", "Derin Etki", "Merak Kancası").',
        isPopular
          ? '- pulseSummary: kısa video platformlarında şu an en çok izlenen tema eğilimini tek kısa ve sade cümleyle (en fazla 16 kelime) özetle.'
          : '- pulseSummary: bu ana konuda şu an öne çıkan eğilimi tek kısa ve sade cümleyle (en fazla 16 kelime) özetle.',
        '- Yanıt olarak SADECE geçerli bir JSON nesnesi döndür. Markdown kod bloğu veya açıklama yazma.',
        'JSON şeması:',
        isPopular
          ? '{"pulseSummary":"...","topics":[{"mainTopic":"<id>","topic":"...","shortLabel":"...","trendReason":"...","trendTag":"..."}]}'
          : '{"pulseSummary":"...","topics":[{"topic":"...","shortLabel":"...","trendReason":"...","trendTag":"..."}]}',
      ]
        .filter(Boolean)
        .join('\n');

      let parsed: Record<string, unknown> | null = null;
      let sources: TrendingSourceItem[] = [];
      let grounded = false;
      let searchFailedWithQuota = false;

      // Primary: Live Google Search Grounding (skip if primary model is in overload cooldown)
      if (Date.now() >= primaryTextModelCooldownUntil) {
        try {
          const searchResp = await withRetry(
            () =>
              ai.models.generateContent({
                model: TEXT_PRIMARY_MODEL,
                contents: promptText,
                config: {
                  tools: [{googleSearch: {}}],
                  thinkingConfig: {thinkingLevel: ThinkingLevel.LOW},
                },
              }),
            1,
            2500,
          );
          const raw = (searchResp.text ?? '').trim();
          parsed = extractJsonObject(raw);
          const chunks =
            searchResp.candidates?.[0]?.groundingMetadata?.groundingChunks ?? [];
          const seenUris = new Set<string>();
          sources = chunks
            .map((c) => c.web)
            .filter((w): w is {uri: string; title?: string} => Boolean(w?.uri))
            .filter((w) => {
              if (seenUris.has(w.uri)) return false;
              seenUris.add(w.uri);
              return true;
            })
            .slice(0, 4)
            .map((w) => ({
              title: (w.title || 'Kaynak').trim(),
              uri: w.uri,
            }));
          grounded = Boolean(parsed && Array.isArray(parsed.topics));
        } catch (searchErr) {
          searchFailedWithQuota = isDailyQuotaError(searchErr);
          if (searchFailedWithQuota || isTransientError(searchErr)) {
            primaryTextModelCooldownUntil = Date.now() + TEXT_PRIMARY_COOLDOWN_MS;
          } else {
            console.log('Search-grounded trends skipped, falling back to structured JSON.');
          }
        }
      }

      // Fallback: Structured JSON without googleSearch if search failed or returned non-JSON
      if (!parsed || !Array.isArray(parsed.topics) || parsed.topics.length === 0) {
        const schemaConfig = {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              pulseSummary: {type: Type.STRING},
              topics: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    ...(isPopular ? {mainTopic: {type: Type.STRING}} : {}),
                    topic: {type: Type.STRING},
                    shortLabel: {type: Type.STRING},
                    trendReason: {type: Type.STRING},
                    trendTag: {type: Type.STRING},
                  },
                  required: [
                    ...(isPopular ? ['mainTopic'] : []),
                    'topic',
                    'shortLabel',
                    'trendReason',
                    'trendTag',
                  ],
                },
              },
            },
            required: ['pulseSummary', 'topics'],
          },
        };

        const fallbackResp = await generateTextWithFallback(ai, {
          contents: promptText,
          config: schemaConfig,
          useThinkingLow: !searchFailedWithQuota,
          fallbackAttempts: 3,
        });
        parsed = extractJsonObject((fallbackResp.text ?? '').trim());
      }

      const rawTopics = Array.isArray(parsed?.topics)
        ? (parsed.topics as Array<Record<string, unknown>>)
        : [];

      const seenTopicKeys = new Set<string>();
      const acceptedTopicTitles: string[] = [];
      const normalizedTopics: TrendingTopicItem[] = rawTopics
        .map((item, idx): TrendingTopicItem | null => {
          const topic = String(item.topic ?? '').replace(/\s+/g, ' ').trim();
          if (!topic) return null;
          const key = topic.toLocaleLowerCase('tr-TR');
          if (seenTopicKeys.has(key)) return null;
          // Reject exact or near-duplicate matches against previously made/excluded topics
          if (
            excludeTopics.length > 0 &&
            isNearDuplicateTopic(topic, excludeTopics, 0.5)
          ) {
            return null;
          }
          // Reject near-duplicate variants among the 6 returned topics themselves
          if (isNearDuplicateTopic(topic, acceptedTopicTitles, 0.54)) {
            return null;
          }
          // Popular picks name their own main topic; anything else belongs to the chosen one
          const rawStoryTopic = String(item.mainTopic ?? '').trim();
          if (isPopular && !isContentMainTopicId(rawStoryTopic)) return null;
          const storyMainTopic: MainTopicId = isPopular
            ? (rawStoryTopic as MainTopicId)
            : mainTopicId;
          seenTopicKeys.add(key);
          acceptedTopicTitles.push(topic);
          return {
            id: `trend-${Date.now()}-${idx}`,
            mainTopic: storyMainTopic,
            topic,
            shortLabel: String(item.shortLabel ?? topic.split(':')[0]).trim(),
            // The visual theme follows the story's own main topic
            category: getMainTopic(storyMainTopic).theme,
            trendReason: formatConciseTrendSummary(
              String(
                item.trendReason ??
                  (isEnglish
                    ? 'A quiet story for short-form reflection.'
                    : 'Tek bakışta yakalayan kısa hikâye fikri.'),
              ),
              64,
            ),
            trendTag: String(
              item.trendTag ?? (isEnglish ? 'Trending' : 'Gündem'),
            ).trim(),
          };
        })
        .filter((item): item is TrendingTopicItem => item !== null)
        .slice(0, 6);

      if (normalizedTopics.length === 0) {
        throw new Error('Canlı gündem konuları ayrıştırılamadı.');
      }

      const payload: TrendingTopicsPayload = {
        pulseSummary: String(
          parsed?.pulseSummary ??
            (isEnglish
              ? 'Live social media themes focused on emotional clarity and modern reflection.'
              : 'Sosyal medyada içsel farkındalık, modern yalnızlık ve anlam arayışı temaları öne çıkıyor.'),
        ).trim(),
        topics: normalizedTopics,
        sources,
        updatedAt: new Date().toISOString(),
        grounded,
      };

      const entry = {expiresAt: Date.now() + TRENDING_TTL_MS, payload};
      trendingCache.set(cacheKey, entry);
      try {
        fs.writeFileSync(diskCachePath, JSON.stringify(entry), 'utf8');
      } catch {
        // ignore disk cache write errors
      }

      res.json({...payload, fromCache: false});
    } catch (error) {
      if (isDailyQuotaError(error)) {
        res.status(429).json({
          code: 'QUOTA_EXCEEDED',
          error:
            'Günlük Gemini API kotası doldu. Kendi konunuzu yazabilir, önerilen konu başlıklarıyla devam edebilir veya Settings > Secrets panelinden faturalandırması açık bir API anahtarı seçebilirsiniz.',
        });
        return;
      }
      console.error('Trending topics error:', getErrorMessage(error));
      res.status(500).json({
        error: `Canlı gündem konuları alınamadı: ${getErrorMessage(error)}`,
      });
    }
  });

  app.post('/api/analyze-voice', async (req, res) => {
    try {
      const {ai} = getClients();
      const body = (req.body ?? {}) as {
        audioBase64?: string;
        mimeType?: string;
      };

      const audioBase64 = String(body.audioBase64 ?? '').trim();
      const mimeType = String(body.mimeType ?? 'audio/webm').trim() || 'audio/webm';

      if (!audioBase64) {
        res.status(400).json({error: 'Lütfen önce ses kaydı yapın veya ses dosyası yükleyin.'});
        return;
      }

      const audioPart = {
        inlineData: {
          mimeType,
          data: audioBase64,
        },
      };

      const promptPart = {
        text: [
          'Listen carefully to the uploaded/recorded speaker voice sample.',
          'Analyze pitch register, warmth, speaking pace, cadence, breathiness, and emotional delivery.',
          'Select the single closest matching narrator voice from these MALE voices only: Charon (deep calm baritone), Fenrir (resonant weighty documentary), Puck (clear youthful brisk storyteller).',
          'Return JSON with:',
          '- matchedVoice: exact name from [Charon, Fenrir, Puck]',
          '- profileSummary: 1 concise Turkish sentence describing the detected voice tone and pace (e.g. "Kalın bariton tını, ağır tempolu ve yakın mikrofon anlatım")',
          '- stylePrompt: detailed English Voice Design instruction for Gemini TTS so it mirrors this speaker’s pace, pitch energy, pauses, and warmth when speaking Turkish.',
        ].join('\n'),
      };

      const schemaConfig = {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            matchedVoice: {type: Type.STRING},
            profileSummary: {type: Type.STRING},
            stylePrompt: {type: Type.STRING},
          },
          required: ['matchedVoice', 'profileSummary', 'stylePrompt'],
        },
      };

      const response = await generateTextWithFallback(ai, {
        contents: {parts: [audioPart, promptPart]},
        config: schemaConfig,
        useThinkingLow: true,
        fallbackAttempts: 2,
      });

      const raw = (response.text ?? '').trim();
      const parsed = (extractJsonObject(raw) ?? {}) as {
        matchedVoice?: string;
        profileSummary?: string;
        stylePrompt?: string;
      };

      const allowed = new Set(['Charon', 'Fenrir', 'Puck']);
      const matchedVoice =
        parsed.matchedVoice && allowed.has(parsed.matchedVoice)
          ? parsed.matchedVoice
          : 'Charon';

      res.json({
        matchedVoice,
        profileSummary:
          parsed.profileSummary || 'Doğal ritimli kişisel anlatım profili',
        stylePrompt:
          parsed.stylePrompt ||
          'Speak in natural Turkish mirroring the speaker’s calm, intimate close-mic cadence and thoughtful pauses.',
      });
    } catch (error) {
      if (isDailyQuotaError(error)) {
        res.status(429).json({
          code: 'QUOTA_EXCEEDED',
          error:
            'Günlük Gemini API kotası doldu. Ses profili analizi için Settings > Secrets panelinden faturalandırması açık bir API anahtarı seçebilirsiniz.',
        });
        return;
      }
      console.error('Analyze voice error:', getErrorMessage(error));
      res.status(500).json({
        error: `Ses profili analiz edilemedi: ${getErrorMessage(error)}`,
      });
    }
  });

  app.post('/api/generate-script', async (req, res) => {
    try {
      const {ai} = getClients();
      const body = (req.body ?? {}) as {
        topic?: string;
        customScript?: string;
        fileBase64?: string;
        fileMimeType?: string;
        fileName?: string;
        category?: string;
        tone?: string;
        hookStyle?: 'question' | 'philosopher_quote' | 'confrontation';
        visualDensity?:
          | 'dynamic'
          | 'single'
          | 'lino_woodcut'
          | 'cinematic_horizon';
        languageMode?: 'tr' | 'en' | 'bilingual';
        forceNewAngle?: boolean;
        previousDraftSummary?: string;
        previousVideos?: PreviousVideoMemoryItem[];
        recentLensIds?: string[];
        preferredLensId?: string;
      };

      const topic = String(body.topic ?? '').trim();
      const customScript = String(body.customScript ?? '').trim();
      const fileBase64 = String(body.fileBase64 ?? '').trim();
      const fileMimeType = String(body.fileMimeType ?? '').trim();
      const fileName = String(body.fileName ?? '').trim();
      const forceNewAngle = Boolean(body.forceNewAngle);
      const previousDraftSummary = String(body.previousDraftSummary ?? '')
        .trim()
        .slice(0, 1200);

      const previousVideos: PreviousVideoMemoryItem[] = Array.isArray(
        body.previousVideos,
      )
        ? body.previousVideos
            .map((item) => ({
              title: String(item?.title ?? '').trim().slice(0, 140),
              topic: String(item?.topic ?? '').trim().slice(0, 140) || undefined,
              category: String(item?.category ?? '').trim().slice(0, 40) || undefined,
              openingLine:
                String(item?.openingLine ?? '').trim().slice(0, 220) || undefined,
              keyLines: Array.isArray(item?.keyLines)
                ? item.keyLines
                    .map((l) => String(l ?? '').trim().slice(0, 160))
                    .filter(Boolean)
                    .slice(0, 5)
                : undefined,
              lensId: String(item?.lensId ?? '').trim().slice(0, 40) || undefined,
            }))
            .filter((item) => item.title || item.topic)
            .slice(0, 40)
        : [];

      const recentLensIds = Array.isArray(body.recentLensIds)
        ? body.recentLensIds.map((id) => String(id ?? '').trim()).filter(Boolean)
        : previousVideos.map((v) => v.lensId || '').filter(Boolean);

      if (!topic && !customScript && !fileBase64) {
        res.status(400).json({
          error: 'Lütfen bir konu yazın, senaryo metni girin veya dosya ekleyin.',
        });
        return;
      }

      const category = String(body.category ?? 'hayat_dersi');
      const tone = String(body.tone ?? 'melankolik ve düşündürücü');
      const hookStyle = body.hookStyle ?? 'question';
      const visualDensity = body.visualDensity ?? 'dynamic';
      const languageMode = body.languageMode ?? 'tr';

      const similarPreviousVideos = topic
        ? findSimilarPreviousVideos(topic, previousVideos, {
            threshold: 0.28,
            maxMatches: 6,
          })
        : [];
      const narrativeLens = pickFreshNarrativeLens(
        recentLensIds,
        typeof body.preferredLensId === 'string'
          ? body.preferredLensId
          : undefined,
      );

      const hookInstruction = buildHookStyleInstruction(hookStyle);

      const densityInstruction =
        'Görsel yönetim: Sabit tek bir arka plan kullanma. Her sahnenin ortamını (setting), sembolik objesini (prop), ikinci karakter varlığını (companion) ve ışık duygusunu (mood) o sahnenin kendi senaryosu ve video konusuyla birebir bağlantılı seç.';

      const languageInstruction =
        languageMode === 'en'
          ? 'Dil: videoTitle, subtitle, title, caption, voiceover, carouselHeadline, carouselSummary, socialCopy, motionNote ve hookOptions alanlarının tamamını akıcı, edebi İNGİLİZCE yaz. Tüm captionSecondary alanlarını boş string ("") bırak.'
          : languageMode === 'bilingual'
            ? 'Dil: videoTitle, subtitle, title, caption, voiceover, carouselHeadline, carouselSummary, socialCopy ve hookOptions içindeki metinleri doğal TÜRKÇE yaz; AYRICA her sahnenin ve hookOption öğesinin "captionSecondary" alanına "caption" cümlesinin kısa, edebi İNGİLİZCE çevirisini yaz.'
            : 'Dil: Tüm metinleri doğal, edebi TÜRKÇE yaz. Tüm captionSecondary alanlarını boş string ("") bırak.';

      const sourceInstruction = customScript
        ? [
            'KAYNAK SENARYO METNİ (KULLANICININ YAZDIĞI / YÜKLEDİĞİ SENARYO):',
            `"""\n${customScript.slice(0, 12000)}\n"""`,
            'ÖNEMLİ: Kullanıcının verdiği bu senaryonun özünü, anlamını ve ruhunu koruyarak 5 sahneye böl. Sahne 1\'i ilk 3–6 kelimede parmağı durduran en keskin açılış kancası olacak biçimde parlat; Sahne 2–5 boyunca aynı gerilim ve vuruculuğu koru (uzunsa en vurucu 5 sahnelik Reels akışına damıt).',
          ].join('\n')
        : fileBase64
          ? `Ekteki dosyadaki (${fileName || 'senaryo dosyası'}) metni/senaryoyu oku. İçeriğin özünü ve mesajını koruyarak tam olarak 5 sahnelik, ilk saniyeden son fısıltıya kadar yüksek etkili bir Reels/Shorts video kurgusuna böl.`
          : `Konu: "${topic}"`;

      const freshAngleInstruction = forceNewAngle
        ? [
            'YENİ BAKIŞ AÇISI ZORUNLULUĞU (ÇOK ÖNEMLİ):',
            'Kullanıcı bu konu için önceki yaklaşımdan tamamen farklı bir senaryo istiyor. Hem "videoTitle" ve "subtitle" başlığını hem de 5 sahnenin tamamını BAMBAŞKA bir açıdan, bambaşka bir somut imge, gerçek yaşam anı ve duygusal kırılmayla sıfırdan yaz.',
            previousDraftSummary
              ? `AŞAĞIDAKİ ÖNCEKİ TASLAKTAKİ BAŞLIKLARI, CÜMLELERİ, İMGELERİ VE ANLATIM YOLUNU ASLA TEKRARLAMA:\n${previousDraftSummary}`
              : 'Klişe ilk akla gelen anlatımdan uzak dur; şaşırtıcı ama sade bir içsel yüzleşme kur.',
          ].join('\n')
        : '';

      const priorHistoryAvoidanceInstruction = !customScript && !fileBase64
        ? buildPreviousVideosAvoidanceRule({
            similarVideos: similarPreviousVideos,
            recentVideos: previousVideos,
            narrativeLens,
            isEnglish: languageMode === 'en',
          })
        : '';

      const promptText = [
        'Sen "Zamansız\'ı (@zamansiz.i)" Instagram kanalı tarzında yüksek izlenme ve yüksek kaydetme alan kısa dikey (Reels/Shorts) felsefe, psikoloji ve hayat dersi videoları yazan usta bir senaristsin.',
        sourceInstruction,
        topic && (customScript || fileBase64) ? `Başlık / Bağlam Notu: "${topic}"` : '',
        freshAngleInstruction,
        ANTI_REPETITION_AND_DEPTH_RULES,
        priorHistoryAvoidanceInstruction,
        `Kategori: ${category}`,
        `Anlatım Tonu: ${tone}`,
        NARRATIVE_COHERENCE_RULES,
        DIRECT_HOOK_OPENING_RULES,
        hookInstruction,
        RETENTION_ESCALATION_RULES,
        densityInstruction,
        languageInstruction,
        'Bu içerik için tam olarak 5 sahnelik, KISA, KESKİN, kelime kalabalığından arınmış ve ilk kelimesinden son kelimesine kadar izleyiciyi ekrana kilitleyen bir video senaryosu üret.',
        'AYRICA "hookOptions" dizisinde bu KONUYA ve SAHNE 2-5 AKIŞINA %100 BAĞLI 3 farklı Sahne-1 giriş kancası alternatifi üret (style değerleri sırasıyla: "question", "philosopher_quote", "confrontation"):',
        buildAllHookOptionsInstructions(),
        'ÜSLUP VE SADE RİTİM KURALLARI (ÇOK ÖNEMLİ):',
        TURKISH_LONG_VOWEL_PROMPT_RULE,
        '- BİREBİR SENKRON & KELİME KALABALIĞINDAN UZAK RİTİM: Her sahnede "caption" ve "voiceover" BİREBİR AYNI METİN OLMAK ZORUNDADIR. Sahne 2–4 için 11–15 KELİME, Sahne 1 ve Sahne 5 için 10–14 KELİME olsun; EN FAZLA 2 kısa, keskin, nefes alan cümle kur (asla 3 cümle yazma, asla uzun dolambaçlı tek cümle kurma). Her kelime ağırlığını taşısın.',
        '- SIFIR DOLGU & SIFIR DERS KİTABI DİLİ: Kavramı dışarıdan anlatma; doğrudan izleyicinin ("sen") içine konuş. Zıtlık, sessizlik, beklenmedik keskinlik ve somut imgeler kullan.',
        '- SAHNE BAŞLIĞI ("title"): Her sahne için konuya özgü, 2–4 kelimelik edebi bir sahne başlığı yaz (ASLA "Giriş Kancası", "Kalp Kıran Fısıltı", "Kapanış" gibi teknik talimat ifadelerini başlık yapma).',
        '- KAYDIRMALI POST (CAROUSEL) KISA & VURUCU KARTLAR: Her sahnede "carouselHeadline" (2–4 kelimelik keskin, akılda kalıcı başlık) ve "carouselSummary" (8–15 kelimelik, tek nefeslik, ekran görüntüsü alıp saklanacak kadar etkileyici 1 kısa cümle veya iki minik cümle) üret. Reels metninin kopyası olmasın, kuru kişisel gelişim sloganı gibi durmasın.',
        '- PAYLAŞIM AÇIKLAMASI & HASHTAGLER ("socialCopy"): Konuyla %100 bağlantılı, INSTAGRAM\'DA OKUNMASI KEYİFLİ VE DOLU açıklamalar yaz (ASLA tek cümlelik kısa bir satırla geçiştirme!). Hem "reelsCaption" hem "carouselCaption" en az 45–85 kelime (yaklaşık 280–520 karakter) uzunluğunda ve satır boşluklarıyla ("\\n\\n") ayrılmış 4 net bölümden oluşsun: (1) 1 keskin açılış cümlesi, (2) videodaki cümleleri birebir tekrar etmeden konuyu derinleştiren 2–3 kısa, akıcı ve nefes alan cümlelik paragraf, (3) izleyicinin yorum yazmasını sağlayacak 1 samimi soru, (4) kısa kaydetme/paylaşma daveti + "@zamansiz.i" imzası. "carouselCaption" ayrıca kaydırmaya davet etsin. Açıklamaların içine #hashtag YAZMA. "hashtags" ise TAM OLARAK 5 ADET konuyla doğrudan ilgili, popüler ve viral keşfet odaklı #hashtag olsun (#zamansizi veya #zamansiz.i EKLEME; Türkçe karakterli ve ASCII yazımlardan hangisi daha güçlüyse onu seç, aynı kelimenin iki halini tekrarlama).',
        '- hookOptions içindeki seçili style ("' +
          hookStyle +
          '") ile Sahne 1 aynı olmalı; kullanıcı başka bir kancaya geçtiğinde Sahne 1 sorunsuzca Sahne 2 ile gerilimli bir bağ kurabilmeli. Her hookOption 10–14 kelimelik 1–2 keskin cümle olsun; ilk 3–6 kelime akışı anında durdursun.',
        VISUAL_STAGING_PROMPT_RULES,
      ]
        .filter(Boolean)
        .join('\n');

      const contentsPayload = fileBase64
        ? {
            parts: [
              {
                inlineData: {
                  mimeType: fileMimeType || 'application/pdf',
                  data: fileBase64,
                },
              },
              {text: promptText},
            ],
          }
        : promptText;

      const schemaConfig = {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            videoTitle: {
              type: Type.STRING,
              description: 'Kısa, edebi video başlığı.',
            },
            subtitle: {
              type: Type.STRING,
              description: 'Duygusal, vurucu 4-8 kelimelik kısa kapak alt başlığı.',
            },
            suggestedCategory: {
              type: Type.STRING,
              description:
                'Konu ve senaryoya en uygun otomatik renk atmosferi/tema kategorisi (filozof, stoacilik, varolus, psikoloji, sosyal_deneyler, iliskiler, yalnizlik, aile, hayat_dersi, japon, dogu, tarih).',
            },
            socialCopy: {
              type: Type.OBJECT,
              properties: {
                reelsCaption: {
                  type: Type.STRING,
                  description:
                    'Reels videosu için 45-85 kelimelik, \\n\\n ile ayrılmış 4 bölümlü Instagram açıklaması: açılış cümlesi, 2-3 kısa derinleştirici cümle, 1 yorum sorusu, kaydetme daveti ve @zamansiz.i. Asla tek cümle olmasın; hashtag içermesin.',
                },
                carouselCaption: {
                  type: Type.STRING,
                  description:
                    'Kaydırmalı post (Carousel) için 45-80 kelimelik, \\n\\n ile ayrılmış 4 bölümlü ayrı Instagram açıklaması: kaydırma açılışı, 2-3 kısa özet/derinleştirme cümlesi, 1 soru, kaydetme daveti ve @zamansiz.i. Asla tek cümle olmasın; hashtag içermesin.',
                },
                hashtags: {
                  type: Type.ARRAY,
                  items: {type: Type.STRING},
                  description: 'Konuyla ilgili popüler ve viral tam olarak 5 adet #hashtag (#zamansizi hariç).',
                },
              },
              required: ['reelsCaption', 'carouselCaption', 'hashtags'],
            },
            hookOptions: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  style: {type: Type.STRING},
                  caption: {type: Type.STRING},
                  captionSecondary: {type: Type.STRING},
                  voiceover: {type: Type.STRING},
                },
                required: ['style', 'caption', 'captionSecondary', 'voiceover'],
              },
            },
            scenes: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  id: {type: Type.INTEGER},
                  title: {type: Type.STRING},
                  caption: {type: Type.STRING},
                  captionSecondary: {type: Type.STRING},
                  voiceover: {type: Type.STRING},
                  carouselHeadline: {
                    type: Type.STRING,
                    description:
                      'Kaydırmalı post kartı için 2-4 kelimelik, keskin ve akılda kalıcı başlık.',
                  },
                  carouselSummary: {
                    type: Type.STRING,
                    description:
                      'Kaydırmalı post kartı için 8-15 kelimelik, Reels metninin kopyası olmayan, dolgusuz ve iz bırakan 1 kısa edebi cümle.',
                  },
                  motionNote: {type: Type.STRING},
                  setting: {type: Type.STRING},
                  pose: {type: Type.STRING},
                  prop: {type: Type.STRING},
                  companion: {type: Type.BOOLEAN},
                  mood: {type: Type.STRING},
                },
                required: [
                  'id',
                  'title',
                  'caption',
                  'captionSecondary',
                  'voiceover',
                  'carouselHeadline',
                  'carouselSummary',
                  'motionNote',
                  'setting',
                  'pose',
                  'prop',
                  'companion',
                  'mood',
                ],
              },
            },
          },
          required: [
            'videoTitle',
            'subtitle',
            'suggestedCategory',
            'socialCopy',
            'hookOptions',
            'scenes',
          ],
        },
      };

      const scriptCacheKey = crypto
        .createHash('sha256')
        .update(
          JSON.stringify({
            v: SCRIPT_PROMPT_VERSION,
            topic,
            customScript,
            fileHash: fileBase64
              ? crypto.createHash('sha256').update(fileBase64).digest('hex')
              : '',
            category,
            tone,
            hookStyle,
            visualDensity,
            languageMode,
          }),
        )
        .digest('hex');

      const diskScriptPath = path.join(
        SCRIPT_CACHE_DIR,
        `${scriptCacheKey}.json`,
      );
      const shouldBypassCache =
        forceNewAngle || similarPreviousVideos.length > 0;
      const previousTitlePool = previousVideos.flatMap((v) =>
        [v.title, v.topic].filter((s): s is string => Boolean(s)),
      );
      const previousOpeningPool = previousVideos
        .map((v) => v.openingLine)
        .filter((s): s is string => Boolean(s));

      if (!shouldBypassCache) {
        let cachedScript = scriptCache.get(scriptCacheKey);
        if (!cachedScript) {
          try {
            if (fs.existsSync(diskScriptPath)) {
              cachedScript = JSON.parse(
                fs.readFileSync(diskScriptPath, 'utf8'),
              ) as Record<string, unknown>;
              scriptCache.set(scriptCacheKey, cachedScript);
            }
          } catch {
            // ignore disk read errors
          }
        }
        if (cachedScript) {
          const cachedTitle = String(cachedScript.videoTitle ?? '');
          const cachedScenes = Array.isArray(cachedScript.scenes)
            ? (cachedScript.scenes as Array<Record<string, unknown>>)
            : [];
          const cachedOpening = String(
            cachedScenes[0]?.voiceover ?? cachedScenes[0]?.caption ?? '',
          );
          const collidesWithPrevious =
            (cachedTitle &&
              isNearDuplicateTopic(cachedTitle, previousTitlePool, 0.5)) ||
            (cachedOpening &&
              isNearDuplicateTopic(cachedOpening, previousOpeningPool, 0.55));
          if (!collidesWithPrevious) {
            res.json(cachedScript);
            return;
          }
        }
      }

      const response = await generateTextWithFallback(ai, {
        contents: contentsPayload,
        config: schemaConfig,
        thinkingLevel: 'medium',
        fallbackAttempts: 3,
      });

      const raw = (response.text ?? '').trim();
      if (!raw) {
        res.status(500).json({error: 'Senaryo modeli boş yanıt döndürdü.'});
        return;
      }

      const parsed = extractJsonObject(raw);
      if (!parsed) {
        res.status(500).json({
          error: 'Senaryo modeli geçersiz JSON formatında yanıt döndürdü. Lütfen tekrar deneyin.',
        });
        return;
      }
      // Enforce exact caption === voiceover sync across all scenes & hooks + 5-hashtag cap
      if (Array.isArray(parsed.scenes)) {
        parsed.scenes = (parsed.scenes as Array<Record<string, unknown>>).map((sc) => {
          const synced = String(sc.voiceover ?? sc.caption ?? '').trim();
          return {...sc, caption: synced, voiceover: synced};
        });
      }
      if (Array.isArray(parsed.hookOptions)) {
        parsed.hookOptions = (parsed.hookOptions as Array<Record<string, unknown>>).map((h) => {
          const synced = String(h.voiceover ?? h.caption ?? '').trim();
          return {...h, caption: synced, voiceover: synced};
        });
      }
      if (parsed.socialCopy && typeof parsed.socialCopy === 'object') {
        const scCopy = parsed.socialCopy as Record<string, unknown>;
        if (typeof scCopy.reelsCaption === 'string') {
          scCopy.reelsCaption = scCopy.reelsCaption.replace(/@Zamansiz\.i/gi, '@zamansiz.i');
        }
        if (typeof scCopy.carouselCaption === 'string') {
          scCopy.carouselCaption = scCopy.carouselCaption.replace(/@Zamansiz\.i/gi, '@zamansiz.i');
        }
        if (Array.isArray(scCopy.hashtags)) {
          scCopy.hashtags = (scCopy.hashtags as unknown[])
            .map((t) => String(t ?? '').trim())
            .filter((t) => {
              const lower = t.toLowerCase();
              return lower && !lower.includes('zamansiz');
            })
            .slice(0, 5);
        }
      }
      parsed.narrativeLensId = narrativeLens.id;
      parsed.narrativeLensLabel = narrativeLens.labelTr;
      parsed.divergedFromPreviousCount = similarPreviousVideos.length;
      if (!shouldBypassCache) {
        scriptCache.set(scriptCacheKey, parsed);
        try {
          fs.writeFileSync(diskScriptPath, JSON.stringify(parsed), 'utf8');
        } catch {
          // ignore disk write errors
        }
      }
      res.json(applyTurkishLongVowelMarksDeep(parsed));
    } catch (error) {
      const rawMsg = getErrorMessage(error);
      if (isDailyQuotaError(error)) {
        res.status(429).json({
          code: 'QUOTA_EXCEEDED',
          error:
            'Ücretsiz günlük Gemini API senaryo kotası doldu. "Senaryo Yaz" veya "Senaryo Dosyası Ekle" sekmesinden kendi metninizi kota harcamadan 5 sahneye bölebilir ya da Settings > Secrets panelinden faturalandırması açık bir API anahtarı seçebilirsiniz.',
        });
        return;
      }
      console.error('Generate script error:', rawMsg);
      if (isTransientError(error)) {
        res.status(429).json({
          code: 'TEMPORARY_OVERLOAD',
          error:
            'Yapay zekâ modelinde geçici bir yoğunluk yaşanıyor. Birkaç saniye bekleyip tekrar deneyin.',
        });
        return;
      }
      res.status(500).json({
        error: `Senaryo üretilemedi: ${rawMsg}`,
      });
    }
  });

  app.post('/api/regenerate-scene', async (req, res) => {
    try {
      const {ai} = getClients();
      const body = (req.body ?? {}) as {
        topic?: string;
        category?: string;
        tone?: string;
        hookStyle?: 'question' | 'philosopher_quote' | 'confrontation';
        languageMode?: 'tr' | 'en' | 'bilingual';
        sceneIndex?: number;
        scenes?: Array<{
          id?: number;
          title?: string;
          voiceover?: string;
          caption?: string;
        }>;
      };

      const topic = String(body.topic ?? '').trim();
      const scenesList = Array.isArray(body.scenes) ? body.scenes : [];
      const sceneIndex =
        typeof body.sceneIndex === 'number' &&
        Number.isInteger(body.sceneIndex) &&
        body.sceneIndex >= 0 &&
        body.sceneIndex < Math.max(1, scenesList.length)
          ? body.sceneIndex
          : -1;

      if (sceneIndex < 0 || scenesList.length === 0) {
        res.status(400).json({
          error: 'Yeniden yazılacak geçerli bir sahne bulunamadı.',
        });
        return;
      }

      const category = String(body.category ?? 'hayat_dersi');
      const tone = String(body.tone ?? 'melankolik ve düşündürücü');
      const hookStyle = body.hookStyle ?? 'question';
      const languageMode = body.languageMode ?? 'tr';
      const targetScene = scenesList[sceneIndex] ?? {};
      const previousLine = String(
        targetScene.voiceover ?? targetScene.caption ?? '',
      ).trim();

      const languageInstruction =
        languageMode === 'en'
          ? 'Dil: title, caption, voiceover, carouselHeadline ve carouselSummary alanlarının tamamını akıcı, edebi İNGİLİZCE yaz. captionSecondary alanını boş string ("") bırak.'
          : languageMode === 'bilingual'
            ? 'Dil: title, caption, voiceover, carouselHeadline ve carouselSummary alanlarını doğal, edebi TÜRKÇE yaz; AYRICA captionSecondary alanına caption cümlesinin kısa, edebi İNGİLİZCE çevirisini yaz.'
            : 'Dil: Tüm metinleri doğal, edebi TÜRKÇE yaz. captionSecondary alanını boş string ("") bırak.';

      const roleRule = buildSceneRoleRule(sceneIndex, hookStyle);
      const continuityRule = buildSceneRevisionContinuityRule(
        sceneIndex,
        scenesList,
      );

      const contextLines = scenesList
        .map((sc, idx) => {
          const line = String(sc.voiceover ?? sc.caption ?? '').trim() || '(boş)';
          const marker = idx === sceneIndex ? ' <--- YENİDEN YAZILACAK HEDEF SAHNE' : '';
          return `Sahne ${idx + 1} (${String(sc.title ?? '').trim() || `Sahne ${idx + 1}`}): ${line}${marker}`;
        })
        .join('\n');

      const promptText = [
        'Sen "Zamansız\'ı (@zamansiz.i)" Instagram kanalı tarzında yüksek izlenme ve yüksek tutuculuk alan kısa dikey felsefe, psikoloji ve hayat dersi videoları yazan usta bir senaristsin.',
        topic ? `Video Konusu: "${topic}"` : '',
        `Kategori: ${category}`,
        `Anlatım Tonu: ${tone}`,
        languageInstruction,
        '',
        'MEVCUT 5 SAHNELİK AKIŞ:',
        contextLines,
        '',
        `GÖREV: SADECE Sahne ${sceneIndex + 1} metnini yeniden yaz. Önceki ve sonraki sahnelerle %100 mantıklı, kopukluksuz ve akıcı bir köprü kur; aynı konunun içinde kalarak daha net, doğal ve vurucu bir alternatif yaz.`,
        NARRATIVE_COHERENCE_RULES,
        continuityRule,
        roleRule,
        previousLine
          ? `ÖNCEKİ BEĞENİLMEYEN SAHNE METNİ: "${previousLine}" — Aynı cümleyi kopyalamadan daha anlaşılır, akıcı ve etkili bir ifade kur; ancak videonun ana konusundan ve diğer sahnelerdeki mantık zincirinden ASLA kopma.`
          : '',
        'ÜSLUP VE TUTUCULUK KURALLARI:',
        TURKISH_LONG_VOWEL_PROMPT_RULE,
        '- "caption" ve "voiceover" BİREBİR AYNI METİN olmak zorundadır.',
        sceneIndex === 0 || sceneIndex === 4
          ? '- 10–14 KELİME olsun; EN FAZLA 2 kısa, keskin, nefes alan cümle kur (asla 3 cümle veya dolambaçlı uzun tek cümle yazma).'
          : '- 11–15 KELİME olsun; EN FAZLA 2 kısa, keskin, nefes alan cümle kur (asla 3 cümle veya dolambaçlı uzun tek cümle yazma).',
        '- SIFIR DOLGU & SIFIR KLİŞE: "Aslında", "çünkü çoğu zaman", "unutma ki", "bize hep ... öğretildi", "hiç düşündün mü", "hayatta bazen", "kendini sev", "güçlü ol", "her şey geçer", "... demektir" gibi dolgu ve kişisel gelişim klişeleri KESİNLİKLE YASAK.',
        '- SOMUT AYNA: Soyut vaaz verme; izleyicinin ("sen") gerçek hayatındaki somut bir alışkanlığına, çelişkisine veya sessiz acısına anlaşılır biçimde dokun.',
        '- "title": Konuya ve yeni sahneye özgü 2–4 kelimelik edebi başlık (teknik etiket YAZMA).',
        '- "carouselHeadline": 2–4 kelimelik keskin kart başlığı; "carouselSummary": 8–15 kelimelik, dış sesin kopyası olmayan tek nefeslik vurucu kart cümlesi.',
        VISUAL_STAGING_PROMPT_RULES,
        '- ÖNEMLİ: Bu yeni yazdığın sahne metnine birebir uyan "setting", "pose", "prop", "companion" ve "mood" görsel alanlarını da mutlaka döndür.',
      ]
        .filter(Boolean)
        .join('\n');

      const response = await generateTextWithFallback(ai, {
        contents: promptText,
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              title: {type: Type.STRING},
              caption: {type: Type.STRING},
              captionSecondary: {type: Type.STRING},
              voiceover: {type: Type.STRING},
              carouselHeadline: {type: Type.STRING},
              carouselSummary: {type: Type.STRING},
              setting: {type: Type.STRING},
              pose: {type: Type.STRING},
              prop: {type: Type.STRING},
              companion: {type: Type.BOOLEAN},
              mood: {type: Type.STRING},
            },
            required: [
              'title',
              'caption',
              'captionSecondary',
              'voiceover',
              'carouselHeadline',
              'carouselSummary',
              'setting',
              'pose',
              'prop',
              'companion',
              'mood',
            ],
          },
        },
        thinkingLevel: 'medium',
        fallbackAttempts: 3,
      });

      const raw = (response.text ?? '').trim();
      const parsed = extractJsonObject(raw);
      if (!parsed) {
        res.status(500).json({
          error: 'Sahne yeniden yazılamadı. Lütfen tekrar deneyin.',
        });
        return;
      }

      const synced = String(parsed.voiceover ?? parsed.caption ?? '').trim();
      if (!synced) {
        res.status(500).json({
          error: 'Sahne modeli boş metin döndürdü. Lütfen tekrar deneyin.',
        });
        return;
      }

      const normalized = applyTurkishLongVowelMarksDeep({
        title: String(parsed.title ?? targetScene.title ?? '').trim(),
        caption: synced,
        captionSecondary: String(parsed.captionSecondary ?? '').trim(),
        voiceover: synced,
        carouselHeadline: String(parsed.carouselHeadline ?? '').trim(),
        carouselSummary: String(parsed.carouselSummary ?? '').trim(),
        setting: typeof parsed.setting === 'string' ? parsed.setting.trim() : undefined,
        pose: typeof parsed.pose === 'string' ? parsed.pose.trim() : undefined,
        prop: typeof parsed.prop === 'string' ? parsed.prop.trim() : undefined,
        companion: typeof parsed.companion === 'boolean' ? parsed.companion : undefined,
        mood: typeof parsed.mood === 'string' ? parsed.mood.trim() : undefined,
      });

      res.json(normalized);
    } catch (error) {
      const rawMsg = getErrorMessage(error);
      if (isDailyQuotaError(error)) {
        res.status(429).json({
          code: 'QUOTA_EXCEEDED',
          error: 'Günlük Gemini metin kotası doldu. Metni kutudan doğrudan kendin düzenleyebilirsin.',
        });
        return;
      }
      if (isTransientError(error)) {
        res.status(429).json({
          code: 'TEMPORARY_OVERLOAD',
          error: 'Yapay zekâ modelinde geçici yoğunluk var. Birkaç saniye bekleyip tekrar dene.',
        });
        return;
      }
      res.status(500).json({
        error: `Sahne yeniden yazılamadı: ${rawMsg}`,
      });
    }
  });

  app.post('/api/generate-hooks', async (req, res) => {
    try {
      const {ai} = getClients();
      const body = (req.body ?? {}) as {
        topic?: string;
        scenes?: Array<{id: number; caption?: string; voiceover?: string}>;
        tone?: string;
        languageMode?: 'tr' | 'en' | 'bilingual';
        previousOpenings?: string[];
      };

      const topic = String(body.topic ?? '').trim();
      const scenes = Array.isArray(body.scenes) ? body.scenes : [];
      const tone = String(body.tone ?? 'Melankolik ve Düşündürücü').trim();
      const languageMode = body.languageMode ?? 'tr';
      const previousOpenings = Array.isArray(body.previousOpenings)
        ? body.previousOpenings
            .map((line) => String(line ?? '').trim().slice(0, 160))
            .filter(Boolean)
            .slice(0, 15)
        : [];

      if (!topic && scenes.length === 0) {
        res.status(400).json({error: 'Kanca üretmek için konu veya senaryo metni gerekli.'});
        return;
      }

      const scriptDigest = scenes
        .map(
          (s) =>
            `Sahne ${s.id}: Ekran="${String(s.caption ?? '').trim()}" | Ses="${String(s.voiceover ?? '').trim()}"`,
        )
        .join('\n');

      const languageInstruction =
        languageMode === 'en'
          ? 'Dil: Tüm caption ve voiceover alanlarını akıcı, edebi İNGİLİZCE yaz. captionSecondary alanını "" bırak.'
          : languageMode === 'bilingual'
            ? 'Dil: Tüm caption ve voiceover alanlarını doğal TÜRKÇE yaz; AYRICA captionSecondary alanına caption cümlesinin kısa İNGİLİZCE çevirisini yaz.'
            : 'Dil: Tüm caption ve voiceover alanlarını doğal, çarpıcı TÜRKÇE yaz. captionSecondary alanını "" bırak.';

      const scene2Text = String(
        scenes[1]?.voiceover || scenes[1]?.caption || '',
      ).trim();

      const previousOpeningsClause =
        previousOpenings.length > 0
          ? [
              'DAHA ÖNCE KULLANILAN AÇILIŞ CÜMLELERİ (ASLA BENZERİNİ YAZMA):',
              ...previousOpenings.map((l) => `- "${l}"`),
            ].join('\n')
          : '';

      const promptText = [
        'Sen "Zamansız\'ı (@zamansiz.i)" kanalı tarzında yüksek izlenmeli dikey (Reels/Shorts) felsefe ve psikoloji videoları için 0.0 saniye soğuk açılış kancası (Direct Hook) uzmanısın.',
        `Video Konusu: "${topic || 'Kişisel Farkındalık'}"`,
        `Anlatım Tonu: ${tone}`,
        'Mevcut Senaryo Sahneleri:',
        scriptDigest,
        previousOpeningsClause,
        languageInstruction,
        NARRATIVE_COHERENCE_RULES,
        DIRECT_HOOK_OPENING_RULES,
        'Görev: Yukarıdaki konu ve özellikle Sahne 2-5 akışıyla %100 mantıklı ve doğrudan bağlantılı, parmağı ilk saniyede ekranda donduran 3 adet Sahne-1 giriş kancası (hook) üret:',
        buildAllHookOptionsInstructions(scene2Text),
        'Kurallar:',
        '- Her hookOption doğrudan Sahne 2 metnine yüksek gerilim ve kusursuz mantıkla akmalı; Sahne 1 + Sahne 2 birlikte sesli okunduğunda tek bir doğal akış gibi duyulmalı. Konuyla ilgisiz genel klişeler veya "aslında / bize hep / hiç düşündün mü / hayatta bazen" gibi yavaş dolgu girişleri KESİNLİKLE YASAK.',
        TURKISH_LONG_VOWEL_PROMPT_RULE,
        '- ÇOK ÖNEMLİ: "caption" ve "voiceover" BİREBİR AYNI METİN OLMAK ZORUNDADIR. Uzunluk 10–14 kelime (1–2 kısa, keskin cümle) olsun; ilk 3–6 kelime akışı anında durdursun, gereksiz tek kelime bile içermesin.',
      ]
        .filter(Boolean)
        .join('\n');

      const schemaConfig = {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            hookOptions: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  style: {type: Type.STRING},
                  caption: {type: Type.STRING},
                  captionSecondary: {type: Type.STRING},
                  voiceover: {type: Type.STRING},
                },
                required: ['style', 'caption', 'captionSecondary', 'voiceover'],
              },
            },
          },
          required: ['hookOptions'],
        },
      };

      const response = await generateTextWithFallback(ai, {
        contents: promptText,
        config: schemaConfig,
        thinkingLevel: 'medium',
        fallbackAttempts: 2,
      });

      const parsed = (extractJsonObject((response.text ?? '').trim()) ?? {}) as {
        hookOptions?: Array<{
          style: string;
          caption: string;
          captionSecondary: string;
          voiceover: string;
        }>;
      };
      const syncedHooks = (parsed.hookOptions ?? []).map((h) => {
        const synced = String(h.voiceover || h.caption || '').trim();
        return {...h, caption: synced, voiceover: synced};
      });
      res.json({hookOptions: applyTurkishLongVowelMarksDeep(syncedHooks)});
    } catch (error) {
      if (isDailyQuotaError(error)) {
        res.status(429).json({
          code: 'QUOTA_EXCEEDED',
          error:
            'Günlük Gemini API kotası doldu. Kanca üretimi için Settings > Secrets panelinden faturalandırması açık bir API anahtarı seçebilirsiniz.',
        });
        return;
      }
      console.error('Generate hooks error:', getErrorMessage(error));
      res.status(500).json({
        error: `Konuya özel kancalar üretilemedi: ${getErrorMessage(error)}`,
      });
    }
  });

  // Rewrites only the carousel post text from a different angle than the Reels
  app.post('/api/generate-carousel-angle', async (req, res) => {
    try {
      const {ai} = getClients();
      const body = (req.body ?? {}) as {
        topic?: string;
        videoTitle?: string;
        angle?: string;
        languageMode?: 'tr' | 'en' | 'bilingual';
        scenes?: Array<{id: number; caption?: string; voiceover?: string}>;
      };
      const scenes = Array.isArray(body.scenes) ? body.scenes.slice(0, 8) : [];
      const topic = String(body.topic ?? '').trim().slice(0, 200);
      const videoTitle = String(body.videoTitle ?? '').trim().slice(0, 200);
      const hasScript = scenes.some((sc) => String(sc.voiceover ?? '').trim());
      if (scenes.length === 0 || (!topic && !videoTitle && !hasScript)) {
        res.status(400).json({
          error: 'Önce bir video konusu veya senaryo hazırlanmalı.',
        });
        return;
      }

      const angle = getCarouselAngle(body.angle);
      const isEnglish = body.languageMode === 'en';
      const reelsDigest = scenes
        .map((sc, i) => `Sahne ${i + 1}: ${String(sc.voiceover || sc.caption || '').trim().slice(0, 400)}`)
        .join('\n');

      const promptText = [
        'Sen "Zamansız\'ı (@zamansiz.i)" hesabı için psikoloji, felsefe ve melankoli temalı Instagram kaydırmalı post (carousel) yazarısın.',
        `Konu: "${topic || videoTitle}"`,
        videoTitle ? `Reels başlığı: "${videoTitle}"` : '',
        'Aynı konunun Reels videosu zaten var. Reels metni:',
        reelsDigest,
        'GÖREV: Bu Reels\'i İZLEMİŞ birine bile YENİ bir şey veren, kaydedilmeye değer bir kaydırmalı post yaz. Reels cümlelerini tekrar etme veya yeniden ifade etme; konuya farklı bir açıdan bak.',
        angle.instruction,
        `Tam olarak ${scenes.length} slayt üret (slides dizisi).`,
        'Kurallar:',
        '- carouselHeadline: 2–4 kelime, keskin ve akılda kalıcı.',
        TURKISH_LONG_VOWEL_PROMPT_RULE,
        '- carouselSummary: 8–15 kelime, tek nefeslik 1 kısa cümle (veya iki minik cümle). Dolgu sözcük, uzun açıklama ve klişe kişisel gelişim sloganı YASAK; az sözle güçlü bir iz bırak.',
        '- coverTitle: Kapak başlığı, en fazla 6 kelime; Reels başlığından FARKLI ve çok vurucu olsun.',
        '- coverSubtitle: Kapak alt cümlesi, en fazla 9 kelime, merak uyandırıp kaydırtmalı.',
        '- reflectionQuestion: Son slaytta okuyanı duraksatan, en fazla 11 kelimelik tek bir soru.',
        '- carouselCaption: Instagram\'da okunması akıcı ve doyurucu, 45–80 kelimelik, satır boşluklarıyla ("\\n\\n") ayrılmış 4 bölümlü paylaşım açıklaması (ASLA tek cümle yazma!): (1) kaydırmaya çeken 1 vurucu açılış cümlesi, (2) kartların ana duygusunu derinleştiren 2–3 kısa nefes alan cümle, (3) okuyanı yoruma davet eden 1 soru, (4) kısa kaydet daveti, Reels videosuna tek satır yönlendirme (örn. "Bu konunun videosu profilde.") ve @zamansiz.i imzası. Hashtag YAZMA.',
        isEnglish
          ? '- Tüm metinleri akıcı, kısa ve vurucu İNGİLİZCE yaz.'
          : '- Tüm metinleri kısa, duru ve vurucu TÜRKÇE yaz.',
      ]
        .filter(Boolean)
        .join('\n');

      const response = await generateTextWithFallback(ai, {
        contents: promptText,
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              coverTitle: {type: Type.STRING},
              coverSubtitle: {type: Type.STRING},
              slides: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    carouselHeadline: {type: Type.STRING},
                    carouselSummary: {type: Type.STRING},
                  },
                  required: ['carouselHeadline', 'carouselSummary'],
                },
              },
              reflectionQuestion: {type: Type.STRING},
              carouselCaption: {type: Type.STRING},
            },
            required: ['coverTitle', 'coverSubtitle', 'slides', 'reflectionQuestion', 'carouselCaption'],
          },
        },
        useThinkingLow: true,
        fallbackAttempts: 2,
      });

      const parsed = extractJsonObject((response.text ?? '').trim());
      const result = normalizeCarouselAngleResult(parsed, scenes.length);
      result.carouselCaption = result.carouselCaption.replace(/@Zamansiz\.i/gi, '@zamansiz.i');
      res.json({angle: angle.id, ...applyTurkishLongVowelMarksDeep(result)});
    } catch (error) {
      if (isDailyQuotaError(error)) {
        res.status(429).json({
          code: 'QUOTA_EXCEEDED',
          error: 'Günlük Gemini metin kotası doldu. Post açısı yarın tekrar üretilebilir.',
        });
        return;
      }
      console.error('Generate carousel angle error:', getErrorMessage(error));
      res.status(500).json({
        error: `Post farklı açıyla yazılamadı: ${getErrorMessage(error)}`,
      });
    }
  });

  app.post('/api/recommend-music', async (req, res) => {
    try {
      const {ai} = getClients();
      const body = (req.body ?? {}) as {
        topic?: string;
        category?: string;
        visualDensity?: string;
        hookStyle?: string;
        languageMode?: string;
      };

      const topic = String(body.topic ?? '').trim() || 'Felsefi Hayat Dersi';
      const category = String(body.category ?? 'hayat_dersi').trim();
      const visualDensity = String(body.visualDensity ?? 'single').trim();
      const hookStyle = String(body.hookStyle ?? 'question').trim();
      const isEnglish = body.languageMode === 'en';

      const availableGenres = [
        'darkwave (Darkwave Synth - Jakuzi tarzı, 135 BPM analog post-punk/synth)',
        'lofi_piano (Lo-Fi Melankolik Piyano, 76 BPM sıcak keçe piyano)',
        'cello_drone (Sinematik Çello & Yaylı, 70 BPM derin hüzün)',
        'vinyl_guitar (Gece Elektro & Dream Pop, 92 BPM yankılı arpej)',
        'ambient_pad (Ambient Meditatif Pad, 64 BPM davulsuz derin atmosfer)',
        'rain_piano (Gece Yağmuru & Keçe Piyano, 68 BPM yağmur sesi ve sakin piyano)',
        'ney_ambient (Doğu & Ney Esintili Meditatif Dem, 62 BPM nefesli ve mistik)',
        'noir_rhodes (Loş Gece Rhodes & Sub Bas, 80 BPM şehir gecesi ve melankoli)',
        'fireplace_strings (Şömine Çıtırtısı & Yumuşak Yaylı, 66 BPM sıcak iyileşme)',
      ];

      const promptText = [
        'Sen dikey felsefe ve psikoloji videoları için telifsiz ses tasarımı seçen bir müzik küratörüsün.',
        `Konu: "${topic}"`,
        `Kategori: ${category}`,
        `Görsel Konsept: ${visualDensity}`,
        `Kanca Stili: ${hookStyle}`,
        'Mevcut telifsiz müzik ve atmosfer havuzu:',
        ...availableGenres.map((g) => `- ${g}`),
        isEnglish
          ? 'Select the best 3 genres from the list above for this topic and visual concept. Write a concise 1-sentence reason in English for each.'
          : 'Yukarıdaki listeden bu konu ve görsel konseptle en güçlü duygu uyumu yakalayan 3 türü seç. Her biri için 1 kısa Türkçe cümleyle neden uyduğunu açıkla.',
        'Kural: genre alanı SADECE şu kimliklerden biri olmalı: darkwave, lofi_piano, cello_drone, vinyl_guitar, ambient_pad, rain_piano, ney_ambient, noir_rhodes, fireplace_strings.',
      ].join('\n');

      const schemaConfig = {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            recommendations: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  genre: {type: Type.STRING},
                  reason: {type: Type.STRING},
                },
                required: ['genre', 'reason'],
              },
            },
          },
          required: ['recommendations'],
        },
      };

      const response = await generateTextWithFallback(ai, {
        contents: promptText,
        config: schemaConfig,
        useThinkingLow: true,
        fallbackAttempts: 2,
      });

      const allowedGenres = new Set([
        'darkwave',
        'lofi_piano',
        'cello_drone',
        'vinyl_guitar',
        'ambient_pad',
        'rain_piano',
        'ney_ambient',
        'noir_rhodes',
        'fireplace_strings',
      ]);
      const parsed = (extractJsonObject((response.text ?? '').trim()) ?? {}) as {
        recommendations?: Array<{genre?: string; reason?: string}>;
      };
      const recs = (parsed.recommendations ?? [])
        .filter((r) => r.genre && allowedGenres.has(r.genre))
        .slice(0, 3);

      res.json({recommendations: recs});
    } catch (error) {
      if (isDailyQuotaError(error)) {
        res.status(429).json({
          code: 'QUOTA_EXCEEDED',
          error:
            'Günlük Gemini API kotası doldu. Telifsiz müzik listesinden doğrudan seçim yapabilir veya Settings > Secrets panelinden faturalandırması açık bir API anahtarı seçebilirsiniz.',
        });
        return;
      }
      console.error('Recommend music error:', getErrorMessage(error));
      res.status(500).json({
        error: `Müzik önerisi alınamadı: ${getErrorMessage(error)}`,
      });
    }
  });

  async function decodeMp3ToFloat32Pcm(mp3Buf: Buffer): Promise<Float32Array> {
    const id = crypto.randomBytes(10).toString('hex');
    const inPath = path.join(os.tmpdir(), `zamansiz-dec-${id}.mp3`);
    const pcmPath = path.join(os.tmpdir(), `zamansiz-dec-${id}.pcm`);
    try {
      fs.writeFileSync(inPath, mp3Buf);
      const ffmpegBin = resolveFfmpegBinary();
      await execFileAsync(
        ffmpegBin,
        [
          '-y',
          '-i',
          inPath,
          '-ar',
          '24000',
          '-ac',
          '1',
          '-f',
          's16le',
          pcmPath,
        ],
        {timeout: 20_000, maxBuffer: 8 * 1024 * 1024},
      );
      return int16BufferToFloat32(fs.readFileSync(pcmPath));
    } finally {
      for (const p of [inPath, pcmPath]) {
        try {
          if (fs.existsSync(p)) fs.unlinkSync(p);
        } catch {
          // ignore cleanup
        }
      }
    }
  }

  async function encodeFloat32PcmToMp3(samples: Float32Array): Promise<Buffer> {
    const id = crypto.randomBytes(10).toString('hex');
    const pcmPath = path.join(os.tmpdir(), `zamansiz-enc-${id}.pcm`);
    const outPath = path.join(os.tmpdir(), `zamansiz-enc-${id}.mp3`);
    try {
      fs.writeFileSync(pcmPath, float32ToInt16Buffer(samples));
      const ffmpegBin = resolveFfmpegBinary();
      await execFileAsync(
        ffmpegBin,
        [
          '-y',
          '-f',
          's16le',
          '-ar',
          '24000',
          '-ac',
          '1',
          '-i',
          pcmPath,
          '-c:a',
          'libmp3lame',
          '-b:a',
          '96k',
          outPath,
        ],
        {timeout: 20_000, maxBuffer: 8 * 1024 * 1024},
      );
      return fs.readFileSync(outPath);
    } finally {
      for (const p of [pcmPath, outPath]) {
        try {
          if (fs.existsSync(p)) fs.unlinkSync(p);
        } catch {
          // ignore cleanup
        }
      }
    }
  }

  async function spliceNeuralLeadAndWhisperMp3(
    leadMp3: Buffer,
    whisperMp3: Buffer,
    breathPauseSec = 0.075,
  ): Promise<Buffer> {
    const [leadPcm, whisperPcm] = await Promise.all([
      decodeMp3ToFloat32Pcm(leadMp3),
      decodeMp3ToFloat32Pcm(whisperMp3),
    ]);
    const mergedPcm = spliceLeadAndNaturalWhisperPcm(
      leadPcm,
      whisperPcm,
      24000,
      breathPauseSec,
    );
    return encodeFloat32PcmToMp3(mergedPcm);
  }

  async function applyNaturalWhisperToSingleMp3(whisperMp3: Buffer): Promise<Buffer> {
    const pcm = await decodeMp3ToFloat32Pcm(whisperMp3);
    const whispered = synthesizeLpcWhisperPcm(pcm, 24000, {targetRmsRatio: 0.55});
    return encodeFloat32PcmToMp3(whispered);
  }

  async function synthesizeSingleNeuralClip(
    text: string,
    profile: NeuralVoiceProfile,
    language: SpeechLanguage = 'tr',
    isFinalPunch = false,
  ): Promise<{audioBase64: string; mimeType: string}> {
    const pronouncedText = normalizeSpeechPronunciation(text, language);
    const clauseSplit = isFinalPunch
      ? splitFinalWhisperClause(pronouncedText, language)
      : null;
    const hasTwoPartSplit = Boolean(
      clauseSplit && clauseSplit.leadText && clauseSplit.whisperText,
    );
    const cleanFullText = sanitizeNeuralTtsText(
      isFinalPunch
        ? prepareFinalWhisperSpeechText(pronouncedText, language)
        : pronouncedText,
    );
    const whisperRate = adjustRateForFinalWhisper(profile.rate);
    const targetVoiceLocale = resolveTtsLanguageCode(language);
    const clipHash = crypto
      .createHash('sha256')
      .update(
        `neural-v17|${targetVoiceLocale}|${language}|${profile.voice}|${profile.rate}|${whisperRate}|${isFinalPunch ? 'lpc-real-whisper' : 'std'}|${pronouncedText}`,
      )
      .digest('hex');
    const diskCachePath = path.join(DISK_CACHE_DIR, `${clipHash}.json`);

    try {
      if (fs.existsSync(diskCachePath)) {
        const cachedClip = JSON.parse(
          fs.readFileSync(diskCachePath, 'utf-8'),
        ) as {audioBase64?: string; mimeType?: string};
        if (cachedClip?.audioBase64) {
          return {
            audioBase64: cachedClip.audioBase64,
            mimeType: cachedClip.mimeType || 'audio/mpeg',
          };
        }
      }
    } catch {
      // ignore corrupt cache read
    }

    const synthesizeRawMp3 = async (
      segmentText: string,
      rateStr: string,
    ): Promise<Buffer> => {
      const safeSegmentText = segmentText.trim() || cleanFullText;
      const attemptSynthesis = async (
        voiceShortName: string,
        outputFormat: OUTPUT_FORMAT,
        useRate: string | null,
      ): Promise<Buffer> => {
        const tts = new MsEdgeTTS();
        try {
          // Explicitly lock SSML xml:lang to tr-TR / en-US so multilingual voices
          // (e.g. Giuseppe) do not misread Turkish words like "Her" as English "hör"
          await tts.setMetadata(voiceShortName, outputFormat, {
            voiceLocale: targetVoiceLocale,
          });
          const {audioStream} = tts.toStream(
            safeSegmentText,
            useRate ? {rate: useRate} : {},
          );

          return await new Promise<Buffer>((resolve, reject) => {
            const chunks: Buffer[] = [];
            const timer = setTimeout(() => {
              reject(new Error('Neural TTS synthesis timed out.'));
            }, 18000);

            audioStream.on('data', (chunk: Buffer | Uint8Array) => {
              chunks.push(Buffer.from(chunk));
            });
            audioStream.on('end', () => {
              clearTimeout(timer);
              const merged = Buffer.concat(chunks);
              if (!merged.length) {
                reject(new Error('Neural TTS returned empty audio stream.'));
                return;
              }
              resolve(merged);
            });
            audioStream.on('error', (err: unknown) => {
              clearTimeout(timer);
              reject(err);
            });
          });
        } finally {
          try {
            tts.close();
          } catch {
            // ignore close errors
          }
        }
      };

      const isFemaleVoice = /Emel|Ava|Emma|Thalita/i.test(profile.voice);
      const guaranteedVoice =
        language === 'en'
          ? isFemaleVoice
            ? 'en-US-AvaMultilingualNeural'
            : 'en-US-AndrewMultilingualNeural'
          : isFemaleVoice
            ? 'tr-TR-EmelNeural'
            : 'tr-TR-AhmetNeural';

      const attempts: Array<{
        voice: string;
        format: OUTPUT_FORMAT;
        rate: string | null;
      }> = [
        {
          voice: profile.voice,
          format: OUTPUT_FORMAT.AUDIO_24KHZ_96KBITRATE_MONO_MP3,
          rate: rateStr,
        },
        {
          voice: profile.voice,
          format: OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3,
          rate: rateStr,
        },
        {
          voice: profile.voice,
          format: OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3,
          rate: null,
        },
      ];

      if (profile.fallbackVoice && profile.fallbackVoice !== profile.voice) {
        attempts.push({
          voice: profile.fallbackVoice,
          format: OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3,
          rate: rateStr,
        });
      }
      if (
        guaranteedVoice !== profile.voice &&
        guaranteedVoice !== profile.fallbackVoice
      ) {
        attempts.push({
          voice: guaranteedVoice,
          format: OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3,
          rate: null,
        });
      }

      let lastErr: unknown = null;
      for (let i = 0; i < attempts.length; i++) {
        const current = attempts[i];
        try {
          return await attemptSynthesis(
            current.voice,
            current.format,
            current.rate,
          );
        } catch (err) {
          lastErr = err;
          await new Promise((r) => setTimeout(r, 250 * (i + 1)));
        }
      }
      throw lastErr ?? new Error('Neural TTS synthesis failed.');
    };

    let audioBuffer: Buffer;
    if (hasTwoPartSplit && clauseSplit) {
      const leadClean = sanitizeNeuralTtsText(clauseSplit.leadText);
      const whisperClean = sanitizeNeuralTtsText(clauseSplit.whisperText);
      const leadMp3 = await synthesizeRawMp3(leadClean, profile.rate);
      const whisperMp3 = await synthesizeRawMp3(whisperClean, whisperRate);
      try {
        audioBuffer = await spliceNeuralLeadAndWhisperMp3(leadMp3, whisperMp3, 0.075);
      } catch (spliceErr) {
        console.warn(
          'Neural whisper splice fallback to single clip:',
          getErrorMessage(spliceErr),
        );
        audioBuffer = await synthesizeRawMp3(cleanFullText, whisperRate);
      }
    } else if (isFinalPunch) {
      const rawWhisper = await synthesizeRawMp3(cleanFullText, whisperRate);
      try {
        audioBuffer = await applyNaturalWhisperToSingleMp3(rawWhisper);
      } catch {
        audioBuffer = rawWhisper;
      }
    } else {
      audioBuffer = await synthesizeRawMp3(cleanFullText, profile.rate);
    }

    const payload = {
      audioBase64: audioBuffer.toString('base64'),
      mimeType: 'audio/mpeg',
    };
    try {
      fs.writeFileSync(diskCachePath, JSON.stringify(payload), 'utf-8');
    } catch {
      // ignore disk cache write errors
    }
    return payload;
  }

  async function synthesizeScenesWithNeuralFree(
    validScenes: Array<{id: number; text: string; isFinalPunch?: boolean}>,
    profile: NeuralVoiceProfile,
    language: SpeechLanguage = 'tr',
  ): Promise<VoiceoverClip[]> {
    // Limit to 2 concurrent Edge TTS WebSockets to prevent mid-stream server drops
    const results: VoiceoverClip[] = new Array(validScenes.length);
    let nextIndex = 0;
    const workerCount = Math.min(2, validScenes.length);

    await Promise.all(
      Array.from({length: workerCount}, async () => {
        while (nextIndex < validScenes.length) {
          const currentIndex = nextIndex++;
          const scene = validScenes[currentIndex];
          const clip = await synthesizeSingleNeuralClip(
            scene.text,
            profile,
            language,
            Boolean(scene.isFinalPunch),
          );
          results[currentIndex] = {
            id: scene.id,
            audioBase64: clip.audioBase64,
            mimeType: clip.mimeType,
          };
        }
      }),
    );

    return results;
  }

  // ---- ElevenLabs (paid credits; never falls back to another engine) ----
  const getElevenLabsKey = () => normalizeElevenLabsApiKey(process.env.ELEVENLABS_API_KEY);
  let elevenLabsStatusCache: {at: number; value: ElevenLabsStatus} | null = null;
  interface ElevenLabsStatus {
    configured: boolean;
    remaining: number | null;
    limit: number | null;
    resetAtIso: string | null;
    error?: string;
  }
  async function fetchElevenLabsStatus(force = false): Promise<ElevenLabsStatus> {
    const key = getElevenLabsKey();
    if (!key) return {configured: false, remaining: null, limit: null, resetAtIso: null};
    if (!force && elevenLabsStatusCache && Date.now() - elevenLabsStatusCache.at < 20000) {
      return elevenLabsStatusCache.value;
    }
    try {
      const r = await fetch('https://api.elevenlabs.io/v1/user/subscription', {
        headers: {'xi-api-key': key},
      });
      const t = await r.text();
      if (!r.ok) {
        return {configured: true, remaining: null, limit: null, resetAtIso: null, error: describeElevenLabsError(r.status, t)};
      }
      const j = JSON.parse(t) as {
        character_count?: number;
        character_limit?: number;
        next_character_count_reset_unix?: number;
      };
      const limit = Number(j.character_limit ?? 0);
      const used = Number(j.character_count ?? 0);
      const value: ElevenLabsStatus = {
        configured: true,
        remaining: Math.max(0, limit - used),
        limit,
        resetAtIso: j.next_character_count_reset_unix
          ? new Date(j.next_character_count_reset_unix * 1000).toISOString()
          : null,
      };
      elevenLabsStatusCache = {at: Date.now(), value};
      return value;
    } catch {
      return {configured: true, remaining: null, limit: null, resetAtIso: null, error: 'ElevenLabs bağlantısı kurulamadı.'};
    }
  }

  app.get('/api/elevenlabs-status', async (_req, res) => {
    res.setHeader('Cache-Control', 'no-store, max-age=0');
    res.json(await fetchElevenLabsStatus(true));
  });

  async function synthesizeElevenLabsClip(
    text: string,
    voiceId: string,
    language: SpeechLanguage,
    context?: {previousText?: string; nextText?: string},
  ): Promise<{audioBase64: string; mimeType: string}> {
    const baseBody: Record<string, unknown> = {
      text,
      model_id: ELEVENLABS_MODEL_ID,
      // No forced language_code: forcing it introduced a strong foreign accent;
      // instead supply neighboring Turkish context via previous_text/next_text so
      // opening words like "Her" are immediately anchored to Turkish phonetics.
      voice_settings: ELEVENLABS_VOICE_SETTINGS,
    };
    const withContextBody: Record<string, unknown> = {...baseBody};
    if (context?.previousText?.trim()) {
      withContextBody.previous_text = context.previousText.trim();
    }
    if (context?.nextText?.trim()) {
      withContextBody.next_text = context.nextText.trim();
    }

    const sendRequest = (payload: Record<string, unknown>) =>
      fetch(
        `https://api.elevenlabs.io/v1/text-to-speech/${voiceId}?output_format=${ELEVENLABS_OUTPUT_FORMAT}`,
        {
          method: 'POST',
          headers: {
            'xi-api-key': getElevenLabsKey(),
            'Content-Type': 'application/json',
            Accept: 'audio/mpeg',
          },
          body: JSON.stringify(payload),
        },
      );

    let r = await sendRequest(withContextBody);
    // If the model rejects optional previous_text/next_text fields with 400/422, retry cleanly without them
    if (
      !r.ok &&
      (r.status === 400 || r.status === 422) &&
      (withContextBody.previous_text || withContextBody.next_text)
    ) {
      r = await sendRequest(baseBody);
    }
    if (!r.ok) {
      const err = new Error(describeElevenLabsError(r.status, await r.text())) as Error & {status?: number};
      err.status = r.status;
      throw err;
    }
    const buf = Buffer.from(await r.arrayBuffer());
    if (buf.length < 512) throw new Error('ElevenLabs boş ses döndürdü.');
    return {audioBase64: buf.toString('base64'), mimeType: 'audio/mpeg'};
  }

  app.get('/api/tts-quota', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store, max-age=0');
    res.json({
      dayKey: ttsQuotaState.dayKey,
      quota: getTtsQuotaSnapshot(),
    });
  });

  app.post('/api/generate-voiceover', async (req, res) => {
    try {
      const body = (req.body ?? {}) as {
        scenes?: Array<{id: number; text: string; isFinalPunch?: boolean}>;
        stylePrompt?: string;
        voiceName?: string;
        presetId?: string;
        language?: 'tr' | 'en' | 'bilingual';
        voiceEngine?: string;
        whisperFinalScene?: boolean;
        isSamplePreview?: boolean;
        /** Only return an already-saved clip; never call Gemini (404 when not saved). */
        cacheOnly?: boolean;
        /** Bypass disk/memory voice cache so explicit single-scene re-voicing gets a fresh take. */
        forceRefresh?: boolean;
      };

      const scenes = body.scenes;
      if (!Array.isArray(scenes) || scenes.length === 0) {
        res.status(400).json({error: 'En az bir sahne metni gereklidir.'});
        return;
      }

      const whisperFinalScene = body.whisperFinalScene !== false;
      const validScenes = scenes
        .map((s) => ({
          id: s.id,
          text: String(s.text ?? '').trim(),
          isFinalPunch: Boolean(whisperFinalScene && s.isFinalPunch),
        }))
        .filter((s) => Boolean(s.text));

      if (validScenes.length === 0) {
        res.status(400).json({error: 'Seslendirilecek geçerli metin bulunamadı.'});
        return;
      }

      const allowedVoices = new Set([
        'Enceladus',
        'Orus',
        'Algenib',
        'Iapetus',
        'Schedar',
        'Achird',
        'Aoede',
        'Sulafat',
        'Charon',
        'Fenrir',
        'Puck',
        'Kore',
        'Zephyr',
      ]);
      const voiceName =
        body.voiceName && allowedVoices.has(body.voiceName)
          ? body.voiceName
          : 'Enceladus';

      const mapVoiceForGemini38 = (v: string): string => {
        if (['Charon', 'Fenrir', 'Puck', 'Kore', 'Zephyr'].includes(v)) return v;
        if (v === 'Enceladus' || v === 'Algenib') return 'Charon';
        if (v === 'Orus' || v === 'Schedar') return 'Fenrir';
        if (v === 'Iapetus' || v === 'Achird') return 'Puck';
        if (v === 'Aoede') return 'Kore';
        if (v === 'Sulafat') return 'Zephyr';
        return 'Charon';
      };

      const speechLanguage: SpeechLanguage =
        body.language === 'en' || body.language === 'bilingual'
          ? body.language
          : 'tr';

      const baseStylePrompt =
        body.stylePrompt?.trim() ||
        'Speak in natural, warm, heartfelt Turkish like a close friend telling a quiet story late at night — relaxed human rhythm, genuine emotion, and unhurried natural pauses.';
      const combinedRawText = validScenes.map((s) => s.text).join(' ');
      const turkishPhoneticsHint = buildTurkishPhoneticsStyleHint(speechLanguage);
      const foreignTermHint = containsForeignPronunciationTerm(combinedRawText)
        ? buildPronunciationStyleHint(speechLanguage)
        : '';
      const stylePrompt = [baseStylePrompt, turkishPhoneticsHint, foreignTermHint]
        .filter(Boolean)
        .join(' ');
      const finalWhisperStylePrompt = buildFinalWhisperStylePrompt(
        stylePrompt,
        speechLanguage,
      );
      void buildPureWhisperTailStylePrompt;

      const spokenScenes = validScenes.map((s) => {
        const normalized = normalizeSpeechPronunciation(s.text, speechLanguage);
        return {
          id: s.id,
          isFinalPunch: s.isFinalPunch,
          text: normalized,
        };
      });

      const voiceEngineMode = normalizeVoiceEngineMode(body.voiceEngine);
      const neuralProfile = resolveNeuralVoiceProfile({
        presetId: body.presetId,
        voiceName,
        language: speechLanguage,
        stylePrompt: baseStylePrompt,
      });

      const targetLanguageCode = resolveTtsLanguageCode(speechLanguage);

      const cacheKey = JSON.stringify({
        v: 9,
        voiceEngineMode,
        voiceName,
        presetId: body.presetId ?? '',
        language: speechLanguage,
        targetLanguageCode,
        stylePrompt,
        whisperFinalScene,
        scenes: spokenScenes,
      });

      // Mode 0: ElevenLabs (own credits; whisper via its native [whispers] tag)
      if (voiceEngineMode === 'elevenlabs') {
        if (!getElevenLabsKey()) {
          res.status(400).json({
            error: 'ElevenLabs anahtarı bulunamadı. .env dosyasına ELEVENLABS_API_KEY ekleyip uygulamayı yeniden başlat.',
            quota: getTtsQuotaSnapshot(),
          });
          return;
        }
        const elVoice = resolveElevenLabsVoice(body.presetId);
        const elScenes = spokenScenes.map((s, idx) => {
          const split = s.isFinalPunch
            ? splitFinalWhisperClause(s.text, speechLanguage)
            : null;
          const requestText = buildElevenLabsSceneText(
            s.text,
            split && split.whisperText
              ? {leadText: split.leadText, whisperText: split.whisperText}
              : null,
          );
          const previousText =
            idx > 0
              ? spokenScenes[idx - 1].text
              : speechLanguage !== 'en' && !body.isSamplePreview
                ? 'Şimdi Türkçe olarak sakin ve doğal bir hikâye anlatıyorum.'
                : undefined;
          const nextText =
            idx < spokenScenes.length - 1 ? spokenScenes[idx + 1].text : undefined;
          // Stable per-scene cache key (independent of neighbor edits so editing 1 scene
          // never forces re-voicing untouched scenes; neighbor context is still passed on synthesis).
          const stableHash = crypto
            .createHash('sha256')
            .update(
              `eleven-v5|${ELEVENLABS_MODEL_ID}|${ELEVENLABS_VOICE_SETTINGS.stability}|${elVoice.voiceId}|${resolveElevenLabsLanguageCode(speechLanguage)}|${requestText}`,
            )
            .digest('hex');
          const legacyHash = crypto
            .createHash('sha256')
            .update(
              `eleven-v4-ctx|${ELEVENLABS_MODEL_ID}|${ELEVENLABS_VOICE_SETTINGS.stability}|${elVoice.voiceId}|${resolveElevenLabsLanguageCode(speechLanguage)}|${requestText}|${previousText ?? ''}|${nextText ?? ''}`,
            )
            .digest('hex');
          const primaryDir = body.isSamplePreview ? VOICE_SAMPLE_DIR : TTS_LIBRARY_DIR;
          const cachePath = path.join(primaryDir, `eleven-${stableHash}.mp3`);
          const legacyPath = path.join(
            body.isSamplePreview ? VOICE_SAMPLE_DIR : DISK_CACHE_DIR,
            `eleven-${legacyHash}.mp3`,
          );
          if (!fs.existsSync(cachePath) && fs.existsSync(legacyPath)) {
            try {
              fs.mkdirSync(path.dirname(cachePath), {recursive: true});
              fs.copyFileSync(legacyPath, cachePath);
            } catch {
              // ignore migration copy error
            }
          }
          return {id: s.id, requestText, previousText, nextText, cachePath};
        });
        const forceRefresh = Boolean(body.forceRefresh) && !body.cacheOnly;
        const missing = forceRefresh
          ? elScenes
          : elScenes.filter((s) => !fs.existsSync(s.cachePath));
        if (missing.length > 0 && body.cacheOnly) {
          res.status(404).json({cached: false, quota: getTtsQuotaSnapshot()});
          return;
        }
        try {
          // One at a time: the free plan allows only a couple of parallel requests
          for (const s of missing) {
            const clip = await synthesizeElevenLabsClip(
              s.requestText,
              elVoice.voiceId,
              speechLanguage,
              {previousText: s.previousText, nextText: s.nextText},
            );
            try {
              fs.mkdirSync(path.dirname(s.cachePath), {recursive: true});
              fs.writeFileSync(s.cachePath, Buffer.from(clip.audioBase64, 'base64'));
            } catch {
              // cache write is best-effort
            }
          }
        } catch (err) {
          const status = (err as {status?: number}).status;
          res.status(status === 401 || status === 402 || status === 429 ? status : 502).json({
            error: err instanceof Error ? err.message : String(err),
            engine: 'elevenlabs' as ResolvedVoiceEngine,
            quota: getTtsQuotaSnapshot(),
            elevenLabs: await fetchElevenLabsStatus(true),
          });
          return;
        }
        const clips: VoiceoverClip[] = elScenes.map((s) => ({
          id: s.id,
          audioBase64: fs.readFileSync(s.cachePath).toString('base64'),
          mimeType: 'audio/mpeg',
        }));
        res.json({
          clips,
          voiceName,
          engine: 'elevenlabs' as ResolvedVoiceEngine,
          engineLabel: `ElevenLabs · ${elVoice.name}`,
          fallbackUsed: false,
          batched: false,
          cached: missing.length === 0,
          quota: getTtsQuotaSnapshot(),
          elevenLabs: missing.length > 0 ? await fetchElevenLabsStatus(true) : undefined,
        });
        return;
      }

      // Mode 1: Explicit Unlimited Free Neural TTS (zero Gemini quota used)
      if (voiceEngineMode === 'neural_free') {
        const clips = await synthesizeScenesWithNeuralFree(
          validScenes,
          neuralProfile,
          speechLanguage,
        );
        res.json({
          clips,
          voiceName,
          engine: 'neural_free' as ResolvedVoiceEngine,
          engineLabel: neuralProfile.labelTr,
          fallbackUsed: false,
          batched: false,
          cached: false,
          quota: getTtsQuotaSnapshot(),
        });
        return;
      }

      // Check memory cache (only reuse when engine wasn't forced to neural_free)
      const cached = voiceoverCache.get(cacheKey);
      if (cached) {
        res.json({
          clips: cached,
          voiceName,
          engine: 'gemini' as ResolvedVoiceEngine,
          engineLabel: 'Gemini TTS (Önbellek)',
          fallbackUsed: false,
          batched: true,
          cached: true,
          quota: getTtsQuotaSnapshot(),
        });
        return;
      }

      const isModelInCooldown = (model: string) =>
        (ttsModelCooldownUntil.get(model) ?? 0) > Date.now();
      const markModelCooldown = (model: string) => {
        ttsModelCooldownUntil.set(model, Date.now() + TTS_DAILY_COOLDOWN_MS);
      };

      const getGeminiClipCachePath = (text: string, isFinalPunch: boolean) => {
        const clipHash = crypto
          .createHash('sha256')
          .update(
            `gemini-v9|${targetLanguageCode}|${isFinalPunch ? '31-whisper-tag' : 'std'}|${speechLanguage}|${voiceName}|${text}`,
          )
          .digest('hex');
        return path.join(
          body.isSamplePreview ? VOICE_SAMPLE_DIR : DISK_CACHE_DIR,
          `${clipHash}.json`,
        );
      };

      const readGeminiDiskClip = (
        id: number,
        text: string,
        isFinalPunch: boolean,
      ): VoiceoverClip | null => {
        try {
          const p = getGeminiClipCachePath(text, isFinalPunch);
          if (fs.existsSync(p)) {
            const cachedClip = JSON.parse(fs.readFileSync(p, 'utf-8')) as {
              audioBase64?: string;
              mimeType?: string;
            };
            if (cachedClip?.audioBase64) {
              return {
                id,
                audioBase64: cachedClip.audioBase64,
                mimeType: cachedClip.mimeType || 'audio/wav',
              };
            }
          }
        } catch {
          // ignore corrupt cache read
        }
        return null;
      };

      const writeGeminiDiskClip = (
        text: string,
        isFinalPunch: boolean,
        audioBase64: string,
        mimeType: string,
      ) => {
        try {
          fs.writeFileSync(
            getGeminiClipCachePath(text, isFinalPunch),
            JSON.stringify({audioBase64, mimeType}),
            'utf-8',
          );
        } catch {
          // ignore disk cache write errors
        }
      };

      // Check per-scene Gemini disk cache first (keyed by pronunciation-normalized text + whisper mode)
      const resolvedById = new Map<number, VoiceoverClip>();
      const uncachedScenes: Array<{id: number; text: string; isFinalPunch: boolean}> = [];
      for (const scene of spokenScenes) {
        const hit = readGeminiDiskClip(scene.id, scene.text, scene.isFinalPunch);
        if (hit) {
          resolvedById.set(scene.id, hit);
        } else {
          uncachedScenes.push(scene);
        }
      }

      if (uncachedScenes.length === 0) {
        const clips = spokenScenes.map((s) => resolvedById.get(s.id)!);
        voiceoverCache.set(cacheKey, clips);
        res.json({
          clips,
          voiceName,
          engine: 'gemini' as ResolvedVoiceEngine,
          engineLabel: 'Gemini TTS (Önbellek)',
          fallbackUsed: false,
          batched: false,
          cached: true,
          quota: getTtsQuotaSnapshot(),
        });
        return;
      }

      if (body.cacheOnly) {
        res.status(404).json({cached: false, quota: getTtsQuotaSnapshot()});
        return;
      }

      // Try Gemini TTS using SINGLE-REQUEST batching (active Gemini 3.1 Studio TTS first!)
      let geminiError: unknown = null;
      let usedBatchedGemini = false;
      let usedGeminiModelName = 'gemini-3.1-flash-tts-preview';

      try {
        const {ttsAi} = getClients();
        // Prioritize gemini-3.1-flash-tts-preview (active studio-grade zero-accent
        // multilingual TTS with all 30 distinct voices + native [whispering] tag),
        // then fall through to 3.8 / 2.5 if needed.
        const candidateModels = [
          'gemini-3.1-flash-tts-preview',
          'gemini-3.8-flash-lite-tts',
          'gemini-3.8-flash-tts',
          'gemini-2.5-flash-preview-tts',
        ];

        const callGeminiTts = async (
          textPayload: string,
          style: string,
          whisperSplit?: {leadText: string; whisperText: string} | null,
        ) => {
          let resolvedAudioBase64: string | null = null;
          let resolvedAudioMime = 'audio/wav';
          let lastModelError: unknown = null;

          for (const model of candidateModels) {
            if (isModelInCooldown(model)) {
              continue;
            }
            const isGemini31Tts = model.startsWith('gemini-3.1-');
            const isGemini38Tts = model.startsWith('gemini-3.8-');
            const isGemini25Tts = model.startsWith('gemini-2.5-');
            const effectiveVoiceName =
              isGemini31Tts || isGemini25Tts
                ? voiceName
                : mapVoiceForGemini38(voiceName);

            // Gemini 3.1 Flash TTS works best with PURE native spoken text (zero English
            // instruction wrappers that can bleed an English accent or return empty audio!),
            // locked to `languageCode: 'tr-TR'` via speechConfig, and natively supports inline
            // `[whispering]` tags right inside the sentence.
            const gemini31Transcript =
              whisperSplit && whisperSplit.whisperText
                ? whisperSplit.leadText
                  ? `${whisperSplit.leadText} [whispering] ${whisperSplit.whisperText}`
                  : `[whispering] ${whisperSplit.whisperText}`
                : textPayload;

            try {
              if (isGemini38Tts) {
                const interaction = await withRetry(
                  () =>
                    ttsAi.interactions.create({
                      model,
                      input: [
                        {
                          type: 'text',
                          text: textPayload,
                          annotations: [
                            {
                              type: 'speech_metadata',
                              style,
                            },
                          ],
                        },
                      ],
                      response_format: {type: 'audio'},
                      generation_config: {
                        speech_config: [
                          {
                            language: targetLanguageCode,
                            voice: effectiveVoiceName,
                          },
                        ],
                      },
                      store: false,
                    } as never),
                  2,
                  4500,
                );
                const audioOut = interaction.output_audio;
                if (!audioOut?.data) {
                  throw new Error(`${model} boş ses döndürdü.`);
                }
                resolvedAudioBase64 = audioOut.data;
                resolvedAudioMime = audioOut.mime_type || 'audio/wav';
                usedGeminiModelName = model;
                persistTtsQuotaState(
                  applyGeminiTtsSuccessToState(ttsQuotaState, model),
                );
                break;
              }

              const contentsPayload = isGemini31Tts
                ? [
                    {
                      role: 'user',
                      parts: [{text: gemini31Transcript}],
                    },
                  ]
                : [
                    {
                      role: 'user',
                      parts: [
                        {
                          text: buildGeminiDirectorPrompt({
                            textPayload,
                            style,
                            language: speechLanguage,
                            whisperSplit,
                          }),
                        },
                      ],
                    },
                  ];

              const invokeGenerateContent = (includeLanguageCode: boolean) =>
                ttsAi.models.generateContent({
                  model,
                  contents: contentsPayload,
                  config: {
                    responseModalities: ['AUDIO'],
                    speechConfig: {
                      ...(includeLanguageCode
                        ? {languageCode: targetLanguageCode}
                        : {}),
                      voiceConfig: {
                        prebuiltVoiceConfig: {
                          voiceName: effectiveVoiceName,
                        },
                      },
                    },
                  },
                });

              let ttsResponse;
              try {
                ttsResponse = await withRetry(
                  () => invokeGenerateContent(true),
                  2,
                  isGemini31Tts ? 10_000 : 4500,
                );
              } catch (langErr) {
                const langMsg = getErrorMessage(langErr).toLowerCase();
                if (
                  langMsg.includes('language') &&
                  (langMsg.includes('invalid') ||
                    langMsg.includes('unsupported') ||
                    langMsg.includes('400'))
                ) {
                  ttsResponse = await withRetry(
                    () => invokeGenerateContent(false),
                    2,
                    isGemini31Tts ? 10_000 : 4500,
                  );
                } else {
                  throw langErr;
                }
              }

              const audioPart =
                ttsResponse.candidates?.[0]?.content?.parts?.find((part) =>
                  Boolean(part.inlineData?.data),
                );
              const candidateAudio = audioPart?.inlineData?.data;
              if (!candidateAudio) {
                throw new Error(`${model} boş ses döndürdü.`);
              }
              resolvedAudioBase64 = candidateAudio;
              resolvedAudioMime = audioPart?.inlineData?.mimeType || 'audio/wav';
              usedGeminiModelName = model;
              persistTtsQuotaState(
                applyGeminiTtsSuccessToState(ttsQuotaState, model),
              );
              break;
            } catch (modelErr) {
              lastModelError = modelErr;
              if (isDailyQuotaError(modelErr)) {
                markModelCooldown(model);
                persistTtsQuotaState(
                  applyGeminiTtsExhaustedToState(
                    ttsQuotaState,
                    model,
                    getErrorMessage(modelErr),
                  ),
                );
                continue;
              }
              if (isTransientError(modelErr)) {
                continue;
              }
              throw modelErr;
            }
          }

          if (!resolvedAudioBase64) {
            throw (
              lastModelError ??
              new Error(
                'GenerateRequestsPerDay: Tüm Gemini TTS modellerinde günlük kota doldu.',
              )
            );
          }

          // Wrap raw L16 PCM from gemini-2.5-flash-preview-tts into standard RIFF WAV
          const wavBuffer = ensureWavBuffer(
            Buffer.from(resolvedAudioBase64, 'base64'),
            resolvedAudioMime,
          );
          return {
            audioBase64: wavBuffer.toString('base64'),
            mimeType: 'audio/wav',
          };
        };

        const regularUncached = uncachedScenes.filter((s) => !s.isFinalPunch);
        const finalUncached = uncachedScenes.filter((s) => s.isFinalPunch);

        if (regularUncached.length > 1) {
          // Single-request batch for regular scenes -> 4x quota savings while reserving whisper delivery for final punch!
          const batchedText = buildBatchedTtsScript(
            regularUncached.map((s) => s.text),
          );
          const batchedStyle = `${stylePrompt} Leave a clear, calm 1.2-second silent pause at every ellipsis paragraph break without ever reading numbers, dots, or symbols aloud.`;
          const rawCombined = await callGeminiTts(batchedText, batchedStyle);
          const wavBuf = Buffer.from(rawCombined.audioBase64, 'base64');
          const splitResult = splitWavIntoScenes(
            wavBuf,
            regularUncached.map((s) => s.text),
          );

          if (
            splitResult &&
            splitResult.clips.length === regularUncached.length
          ) {
            usedBatchedGemini = true;
            for (let i = 0; i < regularUncached.length; i++) {
              const scene = regularUncached[i];
              const b64 = splitResult.clips[i].toString('base64');
              writeGeminiDiskClip(scene.text, false, b64, 'audio/wav');
              resolvedById.set(scene.id, {
                id: scene.id,
                audioBase64: b64,
                mimeType: 'audio/wav',
              });
            }
          } else {
            throw new Error(
              'Tek istekli ses bölme doğrulaması geçemedi; yedek motora geçiliyor.',
            );
          }
        } else if (regularUncached.length === 1) {
          const singleScene = regularUncached[0];
          const resClip = await callGeminiTts(singleScene.text, stylePrompt);
          writeGeminiDiskClip(
            singleScene.text,
            false,
            resClip.audioBase64,
            resClip.mimeType,
          );
          resolvedById.set(singleScene.id, {
            id: singleScene.id,
            audioBase64: resClip.audioBase64,
            mimeType: resClip.mimeType,
          });
        }

        // Single-breath natural Gemini TTS delivery for final punchline scene(s):
        // Never splices two separate recordings mid-sentence. Speaks the entire line in
        // ONE continuous human flow, naturally softening into an intimate whisper across
        // the full closing phrase (e.g. "yok olmaktır o.").
        for (const finalScene of finalUncached) {
          const split = splitFinalWhisperClause(finalScene.text, speechLanguage);
          const continuousLine =
            split.leadText && split.whisperText
              ? `${split.leadText} ${split.whisperText}`
              : split.whisperText || finalScene.text;
          const naturalWhisperPrompt = buildNaturalFlowFinalWhisperPrompt(
            stylePrompt,
            speechLanguage,
            split.leadText,
            split.whisperText,
          );
          const resClip = await callGeminiTts(
            continuousLine,
            naturalWhisperPrompt,
            split.whisperText
              ? {leadText: split.leadText, whisperText: split.whisperText}
              : null,
          );
          const finalAudioBase64 = resClip.audioBase64;
          const finalMimeType = resClip.mimeType;

          writeGeminiDiskClip(
            finalScene.text,
            true,
            finalAudioBase64,
            finalMimeType,
          );
          resolvedById.set(finalScene.id, {
            id: finalScene.id,
            audioBase64: finalAudioBase64,
            mimeType: finalMimeType,
          });
        }
      } catch (err) {
        geminiError = err;
      }

      if (!geminiError) {
        const clips = validScenes.map((s) => resolvedById.get(s.id)!);
        voiceoverCache.set(cacheKey, clips);
        const modelTag = usedGeminiModelName.includes('3.1')
          ? 'Gemini 3.1 Studio'
          : usedGeminiModelName.includes('3.8')
            ? 'Gemini 3.8 Studio'
            : 'Gemini 2.5 Studio';
        res.json({
          clips,
          voiceName,
          engine: 'gemini' as ResolvedVoiceEngine,
          engineLabel: usedBatchedGemini
            ? `${modelTag} · ${voiceName} (Tek İstek)`
            : `${modelTag} · ${voiceName}`,
          fallbackUsed: false,
          batched: usedBatchedGemini,
          cached: false,
          quota: getTtsQuotaSnapshot(),
        });
        return;
      }

      // No automatic switch to the free Neural voice: when Gemini fails (daily quota,
      // rate limit or service error) report the error and let the user pick a
      // "Kotasız" voice manually.
      throw geminiError;
    } catch (error) {
      const rawMsg = getErrorMessage(error);
      if (isDailyQuotaError(error)) {
        console.warn('TTS daily quota exhausted:', rawMsg.slice(0, 300));
        res.status(429).json({
          code: 'QUOTA_EXCEEDED',
          error:
            'Kota yok: Günlük Gemini seslendirme kotan doldu. Kotasız bir ses kullanmak istersen ses listesinden kendin seçebilirsin.',
          quota: getTtsQuotaSnapshot(),
        });
        return;
      }
      if (isRateLimitError(error)) {
        console.warn('TTS per-minute rate limit hit:', rawMsg.slice(0, 300));
        res.status(429).json({
          code: 'RATE_LIMITED',
          error:
            'Dakikalık seslendirme hız sınırına ulaşıldı. Birkaç saniye bekleyip tekrar deneyin.',
          quota: getTtsQuotaSnapshot(),
        });
        return;
      }
      console.error('Generate voiceover error:', rawMsg);
      res.status(500).json({
        error: `Seslendirme üretilemedi: ${rawMsg}`,
      });
    }
  });

  // Jamendo search: one mood (tag group) or free text; only video-safe CC licenses
  app.get('/api/jamendo/tracks', async (req, res) => {
    if (!getJamendoClientId()) {
      res.json({configured: false, tracks: []});
      return;
    }
    try {
      const q = typeof req.query.q === 'string' ? req.query.q.replace(/\s+/g, ' ').trim().slice(0, 80) : '';
      const moodId = typeof req.query.mood === 'string' ? req.query.mood : undefined;
      // 'onerilen' follows the video's colour theme (?theme=), other chips are curated contemplative moods
      const moodTags = resolveJamendoTags(moodId, req.query.theme);
      const speedParam = resolveJamendoSpeedParam(moodId);
      const instrumental = req.query.instrumental !== '0';
      const allowNonCommercial = req.query.nc === '1';
      const page = Math.max(0, Math.min(20, Number(req.query.page) || 0));
      const cacheKey = JSON.stringify([
        'v2',
        q,
        q ? '' : moodTags.join(' '),
        q ? '' : speedParam,
        instrumental,
        allowNonCommercial,
        page,
      ]);

      const hit = jamendoSearchCache.get(cacheKey);
      if (hit && hit.expiresAt > Date.now()) {
        res.json({configured: true, tracks: hit.tracks, fromCache: true});
        return;
      }

      const params: Record<string, string> = {
        limit: '200',
        offset: String(page * 200),
        groupby: 'artist_id',
        boost: 'popularity_total',
        durationbetween: '60_360',
      };
      if (q) {
        params.search = q;
      } else {
        params.fuzzytags = moodTags.join(' ');
        params.speed = speedParam;
      }
      if (instrumental) params.vocalinstrumental = 'instrumental';

      const raw = await fetchJamendoTracks(params);
      let tracks = filterAndRankJamendoTracks(raw, {
        allowNonCommercial,
        instrumentalOnly: instrumental,
        targetTags: moodTags,
        isCustomQuery: Boolean(q),
        limit: 18,
      });

      // Fallback for niche tags if speed filter returned very few results: retry once without API speed filter while still enforcing concept filter
      if (!q && tracks.length < 4 && params.speed) {
        const broaderParams = {...params};
        delete broaderParams.speed;
        const broaderRaw = await fetchJamendoTracks(broaderParams);
        tracks = filterAndRankJamendoTracks(broaderRaw, {
          allowNonCommercial,
          instrumentalOnly: instrumental,
          targetTags: moodTags,
          isCustomQuery: false,
          limit: 18,
        });
      }

      jamendoSearchCache.set(cacheKey, {expiresAt: Date.now() + JAMENDO_SEARCH_TTL_MS, tracks});
      res.json({configured: true, tracks, fromCache: false});
    } catch (error) {
      console.error('Jamendo search error:', getErrorMessage(error));
      res.status(500).json({error: `Jamendo araması başarısız: ${getErrorMessage(error)}`});
    }
  });

  app.get('/api/online-music', async (req, res) => {
    try {
      const rawQuery = typeof req.query.q === 'string' ? req.query.q.slice(0, 80) : '';
      const rawCat = typeof req.query.category === 'string' ? req.query.category : 'all';
      const allowedCats = new Set<OnlineMusicCategory>([
        'all',
        'piano',
        'cinematic',
        'synth',
        'lofi',
        'noir',
        'ambient',
      ]);
      const category: OnlineMusicCategory = allowedCats.has(rawCat as OnlineMusicCategory)
        ? (rawCat as OnlineMusicCategory)
        : 'all';

      const {pieces} = await getOnlineMusicCatalog();
      const tracks = searchOnlineMusicCatalog({
        rawPieces: pieces,
        query: rawQuery,
        category,
        limit: 14,
      });

      res.json({
        tracks,
        totalCatalogCount: pieces.length || CURATED_POPULAR_ONLINE_TRACKS.length,
        source: 'Incompetech CC-BY 4.0',
      });
    } catch (error) {
      console.error('Online music catalog error:', getErrorMessage(error));
      res.status(500).json({
        error: 'Online müzik kütüphanesi şu an yüklenemedi.',
      });
    }
  });

  type LibraryTrackSource =
    | {ok: true; cachePath: string; cacheHash: string}
    | {ok: false; status: number; error: string};

  const inflightTrackDownloads = new Map<string, Promise<LibraryTrackSource>>();

  /**
   * Resolves ?jamendo=<id> or ?file=<incompetech filename> to the full mp3 cached on disk,
   * downloading it once. Never an open proxy: only those two sources are accepted.
   */
  async function ensureLibraryTrackCached(
    query: express.Request['query'],
  ): Promise<LibraryTrackSource> {
    const jamendoId = typeof query.jamendo === 'string' ? query.jamendo.trim() : '';
    const file = typeof query.file === 'string' ? query.file.trim() : '';
    let cacheKeySource: string;
    let resolveUpstreamUrl: () => Promise<string | null>;
    if (jamendoId) {
      if (!isValidJamendoId(jamendoId)) {
        return {ok: false, status: 400, error: 'Geçersiz Jamendo parça numarası.'};
      }
      if (!getJamendoClientId()) {
        return {ok: false, status: 503, error: 'Jamendo bağlantısı ayarlı değil (JAMENDO_CLIENT_ID).'};
      }
      cacheKeySource = `jamendo:${jamendoId}`;
      resolveUpstreamUrl = () => resolveJamendoAudioUrl(jamendoId);
    } else {
      if (!isValidOnlineMusicFilename(file)) {
        return {ok: false, status: 400, error: 'Geçersiz ses dosyası adı.'};
      }
      const {validFilenames} = await getOnlineMusicCatalog();
      if (!validFilenames.has(file)) {
        return {ok: false, status: 404, error: 'İstenen müzik parça kataloğunda bulunamadı.'};
      }
      cacheKeySource = file;
      resolveUpstreamUrl = async () => `${INCOMPETECH_MP3_BASE_URL}${encodeURIComponent(file)}`;
    }

    const cacheHash = crypto.createHash('sha256').update(cacheKeySource).digest('hex');
    const cachePath = path.join(MUSIC_CACHE_DIR, `${cacheHash}.mp3`);
    if (fs.existsSync(cachePath)) return {ok: true, cachePath, cacheHash};

    const pending = inflightTrackDownloads.get(cacheHash);
    if (pending) return pending;

    const download = (async (): Promise<LibraryTrackSource> => {
      const upstreamUrl = await resolveUpstreamUrl();
      if (!upstreamUrl) {
        return {ok: false, status: 404, error: 'Bu parça videoda kullanılamıyor veya bulunamadı.'};
      }
      const upstream = await fetch(upstreamUrl, {
        headers: {'User-Agent': 'ZamansizStudio/1.0'},
        signal: AbortSignal.timeout(20000),
      });
      if (!upstream.ok) {
        return {ok: false, status: 500, error: 'Müzik dosyası uzak sunucudan alınamadı.'};
      }
      const contentLen = Number(upstream.headers.get('content-length') || '0');
      if (contentLen > MAX_PROXY_AUDIO_BYTES) {
        return {ok: false, status: 413, error: 'Müzik dosyası boyut sınırını aşıyor.'};
      }
      const arrayBuffer = await upstream.arrayBuffer();
      if (arrayBuffer.byteLength > MAX_PROXY_AUDIO_BYTES) {
        return {ok: false, status: 413, error: 'Müzik dosyası boyut sınırını aşıyor.'};
      }
      // Write to a temp name first so a half-written file is never served
      const tmpPath = `${cachePath}.${process.pid}.part`;
      fs.writeFileSync(tmpPath, Buffer.from(arrayBuffer));
      fs.renameSync(tmpPath, cachePath);
      return {ok: true, cachePath, cacheHash};
    })().finally(() => inflightTrackDownloads.delete(cacheHash));

    inflightTrackDownloads.set(cacheHash, download);
    return download;
  }

  interface LibraryTrackAnalysis {
    durationSec: number;
    /** Suggested clip start: the detected climax/drop, kept a full clip before the end */
    peakSec: number;
    /** Loudness envelope, 0..1, evenly spread over the whole track */
    waveform: number[];
  }

  const WAVEFORM_BINS = 160;
  const inflightAnalyses = new Map<string, Promise<LibraryTrackAnalysis | null>>();

  /** Decodes the track once (8 kHz mono) for its length, suggested start and waveform. */
  async function analyzeLibraryTrack(
    fullPath: string,
    cacheHash: string,
  ): Promise<LibraryTrackAnalysis | null> {
    const metaPath = path.join(MUSIC_CACHE_DIR, `${cacheHash}-analysis-v1.json`);
    try {
      if (fs.existsSync(metaPath)) {
        return JSON.parse(fs.readFileSync(metaPath, 'utf-8')) as LibraryTrackAnalysis;
      }
    } catch {
      // re-analyse a corrupt cache file
    }
    const pending = inflightAnalyses.get(cacheHash);
    if (pending) return pending;

    const job = (async (): Promise<LibraryTrackAnalysis | null> => {
      try {
        const analysisRate = 8000;
        const {stdout} = await execFileAsync(
          resolveFfmpegBinary(),
          ['-v', 'error', '-i', fullPath, '-ac', '1', '-ar', String(analysisRate), '-f', 'f32le', 'pipe:1'],
          {encoding: 'buffer', maxBuffer: 128 * 1024 * 1024},
        );
        const pcm = stdout as unknown as Buffer;
        const samples = new Float32Array(
          pcm.buffer.slice(pcm.byteOffset, pcm.byteOffset + pcm.length - (pcm.length % 4)),
        );
        const durationSec = samples.length / analysisRate;
        const latestStart = Math.max(0, durationSec - MUSIC_CLIP_DURATION_SEC);
        const peakSec = Math.max(
          0,
          Math.min(detectPeakStartOffsetFromSamples(samples, analysisRate, durationSec), latestStart),
        );

        const binSize = Math.max(1, Math.floor(samples.length / WAVEFORM_BINS));
        const rms: number[] = [];
        for (let b = 0; b < WAVEFORM_BINS; b++) {
          const from = b * binSize;
          const to = Math.min(samples.length, from + binSize);
          let sum = 0;
          for (let i = from; i < to; i++) sum += samples[i] * samples[i];
          rms.push(to > from ? Math.sqrt(sum / (to - from)) : 0);
        }
        const maxRms = Math.max(...rms, 1e-6);
        const waveform = rms.map((v) => Math.round((v / maxRms) * 1000) / 1000);

        const analysis: LibraryTrackAnalysis = {
          durationSec: Math.round(durationSec * 10) / 10,
          peakSec: Math.round(peakSec * 2) / 2,
          waveform,
        };
        try {
          fs.writeFileSync(metaPath, JSON.stringify(analysis), 'utf-8');
        } catch {
          // analysis still returned, just not cached
        }
        return analysis;
      } catch (error) {
        console.warn('Music analysis failed:', getErrorMessage(error).slice(0, 200));
        return null;
      }
    })().finally(() => inflightAnalyses.delete(cacheHash));

    inflightAnalyses.set(cacheHash, job);
    return job;
  }

  /**
   * Cuts a library track down to a MUSIC_CLIP_DURATION_SEC clip so the browser never loads
   * the whole song. "peak" starts at the suggested climax, "start" at 0, "at" at a start
   * the user chose on the waveform. Returns null if ffmpeg is unavailable.
   */
  async function buildMusicClip(
    fullPath: string,
    cacheHash: string,
    mode: 'peak' | 'start' | 'at',
    requestedStartSec = 0,
  ): Promise<{clipPath: string; offsetSec: number} | null> {
    try {
      let offsetSec = 0;
      if (mode !== 'start') {
        const analysis = await analyzeLibraryTrack(fullPath, cacheHash);
        if (!analysis) return null;
        const latestStart = Math.max(0, analysis.durationSec - MUSIC_CLIP_DURATION_SEC);
        offsetSec =
          mode === 'peak'
            ? analysis.peakSec
            : Math.max(0, Math.min(Math.round(requestedStartSec * 2) / 2, latestStart));
      }

      const tag = mode === 'at' ? `at${Math.round(offsetSec * 10)}` : mode;
      const clipPath = path.join(MUSIC_CACHE_DIR, `${cacheHash}-${tag}-${MUSIC_CLIP_DURATION_SEC}s.mp3`);
      if (!fs.existsSync(clipPath)) {
        await execFileAsync(resolveFfmpegBinary(), [
          '-v', 'error', '-y',
          '-ss', offsetSec.toFixed(2),
          '-t', String(MUSIC_CLIP_DURATION_SEC),
          '-i', fullPath,
          '-map', '0:a:0',
          '-c:a', 'copy',
          clipPath,
        ]);
      }
      return {clipPath, offsetSec};
    } catch (error) {
      console.warn('Music clip failed, serving full track:', getErrorMessage(error).slice(0, 200));
      return null;
    }
  }

  app.get('/api/audio-proxy', async (req, res) => {
    try {
      const rawClip = req.query.clip;
      const clipMode =
        rawClip === 'peak' || rawClip === 'start' || rawClip === 'at' ? rawClip : null;
      const startSec = Number(req.query.start);
      if (clipMode === 'at' && !(Number.isFinite(startSec) && startSec >= 0 && startSec < 3600)) {
        res.status(400).json({error: 'Geçersiz başlangıç saniyesi.'});
        return;
      }

      const source = await ensureLibraryTrackCached(req.query);
      if (!source.ok) {
        res.status(source.status).json({error: source.error});
        return;
      }

      res.setHeader('Content-Type', 'audio/mpeg');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cache-Control', 'public, max-age=86400');
      if (clipMode) {
        const clip = await buildMusicClip(source.cachePath, source.cacheHash, clipMode, startSec);
        if (clip) {
          res.setHeader('X-Peak-Offset-Sec', String(clip.offsetSec));
          res.setHeader('Access-Control-Expose-Headers', 'X-Peak-Offset-Sec');
          res.send(fs.readFileSync(clip.clipPath));
          return;
        }
      }
      res.send(fs.readFileSync(source.cachePath));
    } catch (error) {
      console.error('Audio proxy error:', getErrorMessage(error));
      if (!res.headersSent) {
        res.removeHeader('Content-Type');
        res.status(500).json({error: 'Müzik akışı alınırken bir hata oluştu.'});
      }
    }
  });

  // Length, suggested 75 s start and waveform of a library track (for the clip picker)
  app.get('/api/audio-analysis', async (req, res) => {
    try {
      const source = await ensureLibraryTrackCached(req.query);
      if (!source.ok) {
        res.status(source.status).json({error: source.error});
        return;
      }
      const analysis = await analyzeLibraryTrack(source.cachePath, source.cacheHash);
      if (!analysis) {
        res.status(500).json({error: 'Parça analiz edilemedi.'});
        return;
      }
      res.setHeader('Cache-Control', 'public, max-age=86400');
      res.json({...analysis, clipSec: MUSIC_CLIP_DURATION_SEC});
    } catch (error) {
      console.error('Audio analysis error:', getErrorMessage(error));
      res.status(500).json({error: 'Parça analiz edilirken bir hata oluştu.'});
    }
  });

  // Guarantee /api/* requests never fall through to Vite/SPA HTML fallback or Express HTML error pages
  app.use('/api', (_req, res) => {
    res.status(404).json({
      error: 'İstenen API uç noktası bulunamadı.',
    });
  });

  app.use(
    (
      err: unknown,
      req: express.Request,
      res: express.Response,
      next: express.NextFunction,
    ) => {
      if (res.headersSent) {
        next(err);
        return;
      }
      const rawStatus =
        typeof (err as {status?: unknown})?.status === 'number'
          ? (err as {status: number}).status
          : typeof (err as {statusCode?: unknown})?.statusCode === 'number'
            ? (err as {statusCode: number}).statusCode
            : 500;
      // Avoid 403/502/503/504 which Nginx intercepts with HTML error pages
      const status =
        rawStatus === 403
          ? 400
          : rawStatus === 502 || rawStatus === 503 || rawStatus === 504
            ? 500
            : rawStatus;
      if (req.path.startsWith('/api/') || req.originalUrl.startsWith('/api/')) {
        res.status(status).json({
          error:
            status === 413
              ? 'Gönderilen dosya veya içerik boyutu sunucu sınırını aşıyor.'
              : `Sunucu isteği işlenirken hata oluştu: ${getErrorMessage(err)}`,
        });
        return;
      }
      next(err);
    },
  );

  const httpServer = http.createServer(app);

  if (process.env.NODE_ENV !== 'production') {
    const {createServer} = await import('vite');
    const vite = await createServer({
      server: {
        middlewareMode: true,
        hmr: false,
        allowedHosts: true,
        ws: {server: httpServer},
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(
      express.static(distDir, {
        setHeaders: (res, filePath) => {
          if (
            filePath.endsWith('index.html') ||
            filePath.endsWith('sw.js') ||
            filePath.endsWith('registerSW.js') ||
            filePath.endsWith('manifest.webmanifest')
          ) {
            res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
          }
        },
      }),
    );
    app.get('/{*splat}', (_req, res) => {
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
