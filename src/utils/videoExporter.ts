import * as Mp4Muxer from 'mp4-muxer';
import * as WebmMuxer from 'webm-muxer';
import {
  drawBrandCardFrame,
  ZAMANSIZ_BRAND_LOGO_URL,
} from './brandCardRenderer';
import {
  detectAudioPeakStartOffset,
  isPreTrimmedMusicUrl,
  getBarDurationSec,
  scheduleDarkwaveBars,
  type DarkwaveSynthOptions,
} from './darkwaveSynth';
import {
  buildVideoTimeline,
  computeMusicEnvelopePoints,
  DEFAULT_INTRO_DURATION_SEC,
  DEFAULT_OUTRO_DURATION_SEC,
  resolveTimelineSegmentAt,
  type TimelineSegment,
} from './playbackTimeline';
import {parseApiJsonResponse} from './safeFetchJson';
import {
  drawAmbientParticles,
  drawAnimatedSketchScene,
  drawWatercolorGlow,
  isDarkVisualDensity,
  THEME_PALETTES,
  type ThemeCategory,
  type VisualDensity,
} from './sketchRenderer';
import type {SceneMood, SceneSetting} from './sceneVisuals';
import {getFaceParams, inferSceneEmotion} from './characterEmotion';
import {
  buildWordTimingsFromAudioBuffer,
  resolveSyncedSubtitleState,
  type AudioSyncedWordTimeline,
} from './subtitleTiming';
import {
  findUndecodedScenes,
  isAacOutputPlausible,
  isMobileWebBrowserNow,
  measurePeak,
  SILENCE_PEAK_THRESHOLD,
} from './exportAudioGuards';
import {
  computeBoundedSubtitleLayout,
  getTextZoneMaxBottomY,
  REELS_FRAME_LAYOUT,
} from './frameLayout';

export interface ExportSceneInput {
  id: number;
  image: string;
  caption: string;
  captionSecondary?: string;
  voiceover?: string;
  durationSec: number;
  audioDataUrl?: string;
  pose?: string;
  prop?: string;
  setting?: SceneSetting;
  companion?: boolean;
  mood?: SceneMood;
}

export interface VideoExportOptions {
  scenes: ExportSceneInput[];
  voiceMode: 'ai' | 'own' | 'none';
  ownAudioUrl?: string;
  voiceVolume: number;
  musicEnabled: boolean;
  musicVolume: number;
  synthOptions: DarkwaveSynthOptions;
  showCaptions: boolean;
  category?: ThemeCategory;
  visualDensity?: VisualDensity;
  languageMode?: 'tr' | 'en' | 'bilingual';
  videoTitle?: string;
  brandHandle?: string;
  includeIntroOutro?: boolean;
  includeIntro?: boolean;
  includeOutro?: boolean;
  introDurationSec?: number;
  outroDurationSec?: number;
  scenePauseSec?: number;
  whisperFinalScene?: boolean;
  brandLogoUrl?: string;
  onProgress?: (percent: number) => void;
}

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

async function decodeAudioUrl(
  ctx: AudioContext,
  url: string,
): Promise<AudioBuffer | null> {
  let arrayBuffer: ArrayBuffer;
  try {
    const response = await fetch(url);
    if (!response.ok) return null;
    arrayBuffer = await response.arrayBuffer();
  } catch {
    return null;
  }
  // decodeAudioData detaches its input, so each attempt gets its own copy
  try {
    return await ctx.decodeAudioData(arrayBuffer.slice(0));
  } catch {
    // Mobile browsers can refuse decoding on an AudioContext that was created
    // outside a tap (suspended/interrupted); an OfflineAudioContext never is.
    try {
      if (typeof OfflineAudioContext === 'undefined') return null;
      const offline = new OfflineAudioContext(1, 1, 48000);
      return await offline.decodeAudioData(arrayBuffer.slice(0));
    } catch {
      return null;
    }
  }
}

interface WrappedWordLine {
  words: string[];
  width: number;
}

function wrapWordsIntoLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
): WrappedWordLine[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  const lines: WrappedWordLine[] = [];
  let currentWords: string[] = [];

  for (const word of words) {
    const candidate = [...currentWords, word].join(' ');
    if (ctx.measureText(candidate).width <= maxWidth || currentWords.length === 0) {
      currentWords.push(word);
    } else {
      lines.push({
        words: currentWords,
        width: ctx.measureText(currentWords.join(' ')).width,
      });
      currentWords = [word];
    }
  }
  if (currentWords.length > 0) {
    lines.push({
      words: currentWords,
      width: ctx.measureText(currentWords.join(' ')).width,
    });
  }
  return lines;
}

/**
 * Splits long spoken voiceover text into balanced 1–2 line subtitle chunks
 * weighted by syllable/punctuation timing (or real decoded audio waveform timings)
 * so spoken karaoke stays large, crisp, and locked to the narrator inside phone safe zones.
 */
export function getActiveSubtitleChunk(
  text: string,
  progress: number,
  maxWordsPerChunk = 10,
  audioOptions?: {
    audioTimeline?: AudioSyncedWordTimeline | null;
    audioElapsedSec?: number;
  },
): {chunkText: string; chunkProgress: number; chunkStartIndex: number} {
  const state = resolveSyncedSubtitleState({
    text,
    progress,
    maxWordsPerChunk,
    audioTimeline: audioOptions?.audioTimeline,
    audioElapsedSec: audioOptions?.audioElapsedSec,
  });
  return {
    chunkText: state.words.join(' '),
    chunkProgress: state.chunkProgress,
    chunkStartIndex: state.chunkStartIndex,
  };
}

export interface ActiveSubtitleState {
  words: string[];
  activeWordIndex: number;
  /** How far the active word has been spoken (0..1), for the karaoke fill */
  activeWordProgress: number;
  chunkProgress: number;
  chunkStartIndex: number;
}

/**
 * Resolves the active 1-2 line chunk and progressive word index for synchronized narration/caption display.
 * When `audioTimeline` + `audioElapsedSec` are provided, word highlighting locks directly to the
 * real decoded audio waveform onset, internal breath pauses, and speech offset.
 */
export function getActiveSubtitleState(
  text: string,
  progress: number,
  maxWordsPerChunk = 10,
  audioOptions?: {
    audioTimeline?: AudioSyncedWordTimeline | null;
    audioElapsedSec?: number;
  },
): ActiveSubtitleState {
  return resolveSyncedSubtitleState({
    text,
    progress,
    maxWordsPerChunk,
    audioTimeline: audioOptions?.audioTimeline,
    audioElapsedSec: audioOptions?.audioElapsedSec,
  });
}

const KARAOKE_SUNG_LIGHT = '#A27529';
const KARAOKE_SUNG_DARK = '#D6A954';

/** Soft width of the karaoke fill edge, as a share of the word width */
const KARAOKE_EDGE = 0.18;

function easeKaraoke(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return c * c * (3 - 2 * c);
}

/**
 * Horizontal gradient that paints a word gold up to `progress` with a soft
 * edge, leaving the rest in the resting text colour.
 */
function createKaraokeGradient(
  ctx: CanvasRenderingContext2D,
  x: number,
  width: number,
  progress: number,
  sungColor: string,
  restColor: string,
): CanvasGradient {
  const p = easeKaraoke(progress) * (1 + KARAOKE_EDGE);
  const gradient = ctx.createLinearGradient(x, 0, x + Math.max(1, width), 0);
  gradient.addColorStop(0, p > 0 ? sungColor : restColor);
  gradient.addColorStop(Math.max(0, Math.min(1, p - KARAOKE_EDGE)), sungColor);
  gradient.addColorStop(Math.max(0, Math.min(1, p)), restColor);
  gradient.addColorStop(1, p >= 1 + KARAOKE_EDGE - 1e-6 ? sungColor : restColor);
  return gradient;
}

/**
 * Draws the synchronized screen + voiceover subtitle block with progressive
 * Matte Antique Gold (#B8893A) active word highlighting.
 */
function drawSyncedGoldSubtitleBlock(options: {
  ctx: CanvasRenderingContext2D;
  text: string;
  centerX: number;
  startY: number;
  maxWidth: number;
  lineHeight: number;
  font: string;
  speechProgress: number;
  audioElapsedSec?: number;
  audioTimeline?: AudioSyncedWordTimeline | null;
  sceneElapsed: number;
  isDarkBg: boolean;
  maxLines?: number;
}) {
  const {
    ctx,
    text,
    centerX,
    startY,
    maxWidth,
    lineHeight,
    font,
    speechProgress,
    audioElapsedSec,
    audioTimeline,
    sceneElapsed,
    isDarkBg,
    maxLines = 3,
  } = options;

  const trimmed = text.trim();
  if (!trimmed) return 0;

  const {
    words: chunkWords,
    activeWordIndex,
    activeWordProgress,
  } = getActiveSubtitleState(
    trimmed,
    speechProgress,
    10,
    {audioTimeline, audioElapsedSec},
  );
  const chunkText = chunkWords.join(' ');
  if (!chunkText) return 0;

  ctx.save();
  ctx.font = font;
  ctx.textBaseline = 'top';
  ctx.textAlign = 'left';

  const lines = wrapWordsIntoLines(ctx, chunkText, maxWidth).slice(0, maxLines);
  const spaceW = ctx.measureText(' ').width;
  const rawFade = Math.max(0, Math.min(1, sceneElapsed / 0.45));
  const fadeAlpha = rawFade * rawFade * (3 - 2 * rawFade);
  const slideOffset = (1 - fadeAlpha) * 6;

  ctx.globalAlpha = fadeAlpha;

  let runningWordIdx = 0;
  lines.forEach((line, lineIdx) => {
    const lineW =
      line.words.reduce((acc, w) => acc + ctx.measureText(w).width, 0) +
      Math.max(0, line.words.length - 1) * spaceW;
    let cursorX = centerX - lineW / 2;
    const lineY = startY + slideOffset + lineIdx * lineHeight;

    line.words.forEach((word) => {
      const wordW = ctx.measureText(word).width;
      const isCurrentWord = runningWordIdx === activeWordIndex;
      const isSpokenWord = runningWordIdx < activeWordIndex;
      const sungColor = isDarkBg ? KARAOKE_SUNG_DARK : KARAOKE_SUNG_LIGHT;
      const restColor = isDarkBg ? '#F5F0E6' : '#221F1C';

      ctx.shadowColor = isDarkBg
        ? 'rgba(0, 0, 0, 0.72)'
        : 'rgba(245, 240, 230, 0.85)';
      ctx.shadowBlur = 8;

      if (isCurrentWord) {
        // Karaoke fill: gold flows across the letters left to right with a soft edge
        ctx.fillStyle = createKaraokeGradient(
          ctx,
          cursorX,
          wordW,
          activeWordProgress,
          sungColor,
          restColor,
        );
      } else if (isSpokenWord) {
        ctx.fillStyle = sungColor;
      } else {
        ctx.fillStyle = restColor;
      }

      ctx.fillText(word, cursorX, lineY);
      cursorX += wordW + spaceW;
      runningWordIdx += 1;
    });
  });

  // Gentle Matte Antique Gold accent rule beneath active caption
  const totalH = lines.length * lineHeight;
  ctx.shadowColor = '#B8893A';
  ctx.shadowBlur = 8;
  ctx.fillStyle = '#B8893A';
  const ruleW = Math.min(116, 48 + Math.min(1, speechProgress) * 68);
  ctx.fillRect(centerX - ruleW / 2, startY + totalH + 10, ruleW, 3);

  ctx.restore();
  return totalH + 16;
}

export function encodeAudioBufferToWavBytes(audioBuffer: AudioBuffer): Uint8Array {
  const numChannels = Math.min(2, Math.max(1, audioBuffer.numberOfChannels));
  const sampleRate = audioBuffer.sampleRate;
  const numFrames = audioBuffer.length;
  const bitsPerSample = 16;
  const blockAlign = (numChannels * bitsPerSample) / 8;
  const byteRate = sampleRate * blockAlign;
  const dataSize = numFrames * blockAlign;
  const out = new Uint8Array(44 + dataSize);
  const view = new DataView(out.buffer);

  const writeStr = (offset: number, s: string) => {
    for (let i = 0; i < s.length; i++) {
      out[offset + i] = s.charCodeAt(i);
    }
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, byteRate, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, bitsPerSample, true);
  writeStr(36, 'data');
  view.setUint32(40, dataSize, true);

  const channels: Float32Array[] = [];
  for (let ch = 0; ch < numChannels; ch++) {
    channels.push(audioBuffer.getChannelData(ch));
  }

  let offset = 44;
  for (let i = 0; i < numFrames; i++) {
    for (let ch = 0; ch < numChannels; ch++) {
      const sample = Math.max(-1, Math.min(1, channels[ch][i] ?? 0));
      view.setInt16(
        offset,
        sample < 0 ? Math.round(sample * 32768) : Math.round(sample * 32767),
        true,
      );
      offset += 2;
    }
  }
  return out;
}

export function packDeterministicAvBundle(params: {
  videoExt: 'mp4' | 'webm';
  videoBytes: Uint8Array;
  audioBytes: Uint8Array;
  durationSec: number;
}): Blob {
  const metaBytes = new TextEncoder().encode(
    JSON.stringify({
      videoExt: params.videoExt,
      videoBytes: params.videoBytes.byteLength,
      audioBytes: params.audioBytes.byteLength,
      durationSec: Number(params.durationSec.toFixed(3)),
    }),
  );
  const packed = new Uint8Array(
    4 + metaBytes.byteLength + params.videoBytes.byteLength + params.audioBytes.byteLength,
  );
  const view = new DataView(packed.buffer);
  view.setUint32(0, metaBytes.byteLength, false);
  packed.set(metaBytes, 4);
  packed.set(params.videoBytes, 4 + metaBytes.byteLength);
  packed.set(params.audioBytes, 4 + metaBytes.byteLength + params.videoBytes.byteLength);
  return new Blob([packed], {type: 'application/x-zamansiz-av'});
}

const DIRECT_UPLOAD_LIMIT_BYTES = 6 * 1024 * 1024;
const TRANSCODE_CHUNK_SIZE_BYTES = 4 * 1024 * 1024;

async function transcodeVideoBlobToMp4Chunked(
  inputBlob: Blob,
  durationSec?: number,
): Promise<Blob> {
  const initResp = await fetch('/api/export-mp4/init', {
    method: 'POST',
    headers: {'Content-Type': 'application/json'},
    body: JSON.stringify({
      contentType: inputBlob.type || 'video/webm',
      totalBytes: inputBlob.size,
      durationSec:
        durationSec && Number.isFinite(durationSec) && durationSec > 0
          ? Number(durationSec.toFixed(3))
          : undefined,
    }),
  });
  const initData = await parseApiJsonResponse<{
    uploadId?: string;
    error?: string;
  }>(initResp, 'MP4 dönüştürme oturumu başlatılamadı.');
  if (!initResp.ok || !initData.uploadId) {
    throw new Error(initData.error || 'MP4 dönüştürme oturumu başlatılamadı.');
  }

  const uploadId = initData.uploadId;
  for (let offset = 0; offset < inputBlob.size; offset += TRANSCODE_CHUNK_SIZE_BYTES) {
    const slice = inputBlob.slice(
      offset,
      Math.min(inputBlob.size, offset + TRANSCODE_CHUNK_SIZE_BYTES),
    );
    const chunkResp = await fetch(
      `/api/export-mp4/chunk/${encodeURIComponent(uploadId)}`,
      {
        method: 'POST',
        headers: {'Content-Type': 'application/octet-stream'},
        body: slice,
      },
    );
    if (!chunkResp.ok) {
      const errPayload = await parseApiJsonResponse<{error?: string}>(
        chunkResp,
        `Video parçası sunucuya yüklenemedi (HTTP ${chunkResp.status}).`,
      ).catch(() => ({} as {error?: string}));
      throw new Error(
        errPayload.error ||
          `Video parçası sunucuya yüklenemedi (HTTP ${chunkResp.status}).`,
      );
    }
  }

  const finalResp = await fetch(
    `/api/export-mp4/finalize/${encodeURIComponent(uploadId)}`,
    {method: 'POST'},
  );
  if (!finalResp.ok) {
    const errPayload = await parseApiJsonResponse<{error?: string}>(
      finalResp,
      `Video yüksek çözünürlüklü MP4 formatına dönüştürülemedi (HTTP ${finalResp.status}).`,
    ).catch(() => ({} as {error?: string}));
    throw new Error(
      errPayload.error ||
        `Video yüksek çözünürlüklü MP4 formatına dönüştürülemedi (HTTP ${finalResp.status}).`,
    );
  }

  const mp4Blob = await finalResp.blob();
  if (mp4Blob.size < 1024) {
    throw new Error('Oluşturulan MP4 dosyası geçersiz boyutta.');
  }
  return mp4Blob.type === 'video/mp4'
    ? mp4Blob
    : new Blob([mp4Blob], {type: 'video/mp4'});
}

export async function transcodeVideoBlobToMp4(
  inputBlob: Blob,
  durationSec?: number,
): Promise<Blob> {
  if (inputBlob.size > DIRECT_UPLOAD_LIMIT_BYTES) {
    return transcodeVideoBlobToMp4Chunked(inputBlob, durationSec);
  }

  const headers: Record<string, string> = {
    'Content-Type': inputBlob.type || 'video/webm',
  };
  if (durationSec && Number.isFinite(durationSec) && durationSec > 0) {
    headers['X-Video-Duration-Sec'] = durationSec.toFixed(3);
  }
  const resp = await fetch('/api/export-mp4', {
    method: 'POST',
    headers,
    body: inputBlob,
  });
  if (resp.status === 413) {
    return transcodeVideoBlobToMp4Chunked(inputBlob, durationSec);
  }
  if (!resp.ok) {
    const errPayload = await parseApiJsonResponse<{error?: string}>(
      resp,
      `Video yüksek çözünürlüklü MP4 formatına dönüştürülemedi (HTTP ${resp.status}).`,
    ).catch(() => ({} as {error?: string}));
    throw new Error(
      errPayload.error ||
        `Video yüksek çözünürlüklü MP4 formatına dönüştürülemedi (HTTP ${resp.status}).`,
    );
  }
  const mp4Blob = await resp.blob();
  if (mp4Blob.size < 1024) {
    throw new Error('Oluşturulan MP4 dosyası geçersiz boyutta.');
  }
  return mp4Blob.type === 'video/mp4'
    ? mp4Blob
    : new Blob([mp4Blob], {type: 'video/mp4'});
}

/**
 * Detects iOS (iPhone/iPad/iPod, including Chrome/Edge on iOS which all use WebKit)
 * and macOS Safari where `<video src="blob:...">` from IndexedDB or inside iframes
 * frequently fails in AVFoundation without HTTP 206 byte-range support.
 */
export function isLikelyAppleWebKitBrowser(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  const isIOS =
    /iPad|iPhone|iPod/.test(ua) ||
    (navigator.platform === 'MacIntel' && (navigator.maxTouchPoints ?? 0) > 1);
  const isSafariDesktop =
    /Safari/i.test(ua) && !/Chrome|Chromium|CriOS|FxiOS|Edg|OPR|Android/i.test(ua);
  return isIOS || isSafariDesktop;
}

/**
 * Uploads an archived video Blob in 4 MiB chunks to the ephemeral HTTP 206
 * byte-range preview endpoint so iOS Safari/WKWebView can stream it natively.
 * Set `normalize: true` when repairing a blob that failed `<video>` playback.
 */
export async function stageBlobForRangePreview(
  blob: Blob,
  options?: {normalize?: boolean},
): Promise<string> {
  const initResp = await fetch('/api/export-mp4/init', {
    method: 'POST',
    headers: {'Content-Type': 'application/json'},
    body: JSON.stringify({
      contentType: blob.type || 'video/mp4',
      totalBytes: blob.size,
    }),
  });
  const initData = await parseApiJsonResponse<{
    uploadId?: string;
    error?: string;
  }>(initResp, 'Video önizleme oturumu başlatılamadı.');
  if (!initResp.ok || !initData.uploadId) {
    throw new Error(initData.error || 'Video önizleme oturumu başlatılamadı.');
  }

  const uploadId = initData.uploadId;
  for (let offset = 0; offset < blob.size; offset += TRANSCODE_CHUNK_SIZE_BYTES) {
    const slice = blob.slice(
      offset,
      Math.min(blob.size, offset + TRANSCODE_CHUNK_SIZE_BYTES),
    );
    const chunkResp = await fetch(
      `/api/export-mp4/chunk/${encodeURIComponent(uploadId)}`,
      {
        method: 'POST',
        headers: {'Content-Type': 'application/octet-stream'},
        body: slice,
      },
    );
    if (!chunkResp.ok) {
      throw new Error(`Video önizleme parçası yüklenemedi (HTTP ${chunkResp.status}).`);
    }
  }

  const finalResp = await fetch(
    `/api/preview-video/finalize/${encodeURIComponent(uploadId)}`,
    {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({normalize: Boolean(options?.normalize)}),
    },
  );
  const finalData = await parseApiJsonResponse<{url?: string; error?: string}>(
    finalResp,
    'Video önizleme için hazırlanamadı.',
  );
  if (!finalResp.ok || !finalData.url) {
    throw new Error(finalData.error || 'Video önizleme için hazırlanamadı.');
  }
  return finalData.url;
}

interface EncodedAacChunkEntry {
  chunk: EncodedAudioChunk;
  meta?: EncodedAudioChunkMetadata;
}

/**
 * Encodes a stereo OfflineAudioContext AudioBuffer directly to AAC-LC (mp4a.40.2)
 * using WebCodecs AudioEncoder when supported by the browser, enabling zero-upload
 * Instagram-ready MP4 muxing right in memory.
 */
async function tryEncodeAudioBufferToAacChunks(
  audioBuffer: AudioBuffer,
): Promise<{
  chunks: EncodedAacChunkEntry[];
  sampleRate: number;
  numberOfChannels: number;
} | null> {
  if (typeof AudioEncoder === 'undefined' || typeof AudioData === 'undefined') {
    return null;
  }
  const numberOfChannels = Math.min(2, Math.max(1, audioBuffer.numberOfChannels));
  const sampleRate = audioBuffer.sampleRate;

  let chosenBitrate: number | null = null;
  for (const bitrate of [192_000, 128_000]) {
    try {
      const cfg = {
        codec: 'mp4a.40.2',
        numberOfChannels,
        sampleRate,
        bitrate,
        aac: {format: 'aac' as const},
      } as AudioEncoderConfig;
      const support = await AudioEncoder.isConfigSupported(cfg);
      if (support.supported) {
        chosenBitrate = bitrate;
        break;
      }
    } catch {
      // try next bitrate
    }
  }
  if (!chosenBitrate) return null;

  const chunks: EncodedAacChunkEntry[] = [];
  let hasAudioDescription = false;
  let audioErr: unknown = null;
  const encoder = new AudioEncoder({
    output: (chunk, meta) => {
      if (meta?.decoderConfig?.description && meta.decoderConfig.description.byteLength > 0) {
        hasAudioDescription = true;
      }
      chunks.push({chunk, meta});
    },
    error: (err) => {
      audioErr = err;
    },
  });

  try {
    encoder.configure({
      codec: 'mp4a.40.2',
      numberOfChannels,
      sampleRate,
      bitrate: chosenBitrate,
      aac: {format: 'aac' as const},
    } as AudioEncoderConfig);

    const channelArrays: Float32Array[] = [];
    for (let ch = 0; ch < numberOfChannels; ch++) {
      channelArrays.push(audioBuffer.getChannelData(ch));
    }

    const totalSamples = audioBuffer.length;
    const chunkFrames = 4096;
    for (let offset = 0; offset < totalSamples; offset += chunkFrames) {
      if (audioErr) throw audioErr;
      const frames = Math.min(chunkFrames, totalSamples - offset);
      const planar = new Float32Array(frames * numberOfChannels);
      for (let ch = 0; ch < numberOfChannels; ch++) {
        planar.set(
          channelArrays[ch].subarray(offset, offset + frames),
          ch * frames,
        );
      }
      const audioData = new AudioData({
        format: 'f32-planar',
        sampleRate,
        numberOfFrames: frames,
        numberOfChannels,
        timestamp: Math.round((offset * 1_000_000) / sampleRate),
        data: planar,
      });
      encoder.encode(audioData);
      audioData.close();
    }

    await encoder.flush();
    // Require valid AudioSpecificConfig description so Apple AVFoundation / iOS Safari plays audio reliably
    if (audioErr || chunks.length === 0 || !hasAudioDescription) return null;
    return {chunks, sampleRate, numberOfChannels};
  } catch {
    return null;
  } finally {
    try {
      encoder.close();
    } catch {
      // ignore close errors
    }
  }
}

/** The mixed soundtrack came out silent: stop instead of shipping a mute MP4 */
class SilentExportError extends Error {}

export async function exportVerticalMp4Video(
  options: VideoExportOptions,
): Promise<Blob> {
  const {
    scenes,
    voiceMode,
    ownAudioUrl,
    voiceVolume,
    musicEnabled,
    musicVolume,
    synthOptions,
    showCaptions,
    category = 'hayat_dersi',
    visualDensity = 'dynamic',
    languageMode = 'tr',
    videoTitle = '',
    brandHandle = '@zamansiz.i',
    includeIntroOutro,
    includeIntro,
    includeOutro,
    introDurationSec = DEFAULT_INTRO_DURATION_SEC,
    outroDurationSec = DEFAULT_OUTRO_DURATION_SEC,
    scenePauseSec = 0.55,
    whisperFinalScene = true,
    brandLogoUrl = ZAMANSIZ_BRAND_LOGO_URL,
    onProgress,
  } = options;

  const palette = THEME_PALETTES[category] ?? THEME_PALETTES.hayat_dersi;
  const isDarkTheme = isDarkVisualDensity(visualDensity);

  // Logical 9:16 design coordinates (720x1280) backed by true Full HD 1080x1920 canvas pixels
  const width = 720;
  const height = 1280;
  const EXPORT_SCALE = 1.5;
  const pixelWidth = Math.round(width * EXPORT_SCALE); // 1080
  const pixelHeight = Math.round(height * EXPORT_SCALE); // 1920
  const canvas = document.createElement('canvas');
  canvas.width = pixelWidth;
  canvas.height = pixelHeight;
  const canvasCtx = canvas.getContext('2d');
  if (!canvasCtx) {
    throw new Error('Canvas 2D bağlamı oluşturulamadı.');
  }
  canvasCtx.setTransform(EXPORT_SCALE, 0, 0, EXPORT_SCALE, 0, 0);

  const [images, brandLogoImg] = await Promise.all([
    Promise.all(scenes.map((s) => loadImage(s.image))),
    loadImage(brandLogoUrl),
  ]);

  const sceneEmotions = scenes.map((sc, i) =>
    inferSceneEmotion({
      text: (sc.voiceover && sc.voiceover.trim()) || sc.caption,
      mood: sc.mood,
      isFinalScene: i === scenes.length - 1,
    }),
  );

  const decodeCtx = new AudioContext();
  try {
    const sceneBuffers: Array<AudioBuffer | null> =
      voiceMode === 'ai'
        ? await Promise.all(
            scenes.map((s) =>
              s.audioDataUrl ? decodeAudioUrl(decodeCtx, s.audioDataUrl) : Promise.resolve(null),
            ),
          )
        : scenes.map(() => null);

    // Never export a silent video because a voice clip failed to decode
    if (voiceMode === 'ai') {
      const {failedScenes} = findUndecodedScenes(
        scenes.map((s) => s.audioDataUrl),
        sceneBuffers,
      );
      if (failedScenes.length > 0) {
        throw new Error(
          `Sahne ${failedScenes.join(', ')} seslendirmesi bu cihazda okunamadı; video sessiz çıkacağı için indirme durduruldu. Sayfayı yenileyip tekrar deneyin ya da bu sahneleri yeniden seslendirin.`,
        );
      }
    }

    // Precompute waveform-locked word timelines for every scene with audio so
    // exported captions & gold highlights stay 1:1 synced even on slow/paused delivery.
    const sceneWordTimings: Array<AudioSyncedWordTimeline | null> = scenes.map(
      (scene, idx) => {
        const buf = sceneBuffers[idx];
        const syncedText = (scene.voiceover && scene.voiceover.trim()) || scene.caption;
        if (!buf || !syncedText.trim()) return null;
        return buildWordTimingsFromAudioBuffer(syncedText, buf);
      },
    );

    const ownBuffer =
      voiceMode === 'own' && ownAudioUrl
        ? await decodeAudioUrl(decodeCtx, ownAudioUrl)
        : null;

    const externalMusicBuffer =
      musicEnabled && musicVolume > 0 && synthOptions.externalAudioUrl
        ? await decodeAudioUrl(decodeCtx, synthOptions.externalAudioUrl)
        : null;
    if (musicEnabled && musicVolume > 0 && synthOptions.externalAudioUrl && !externalMusicBuffer) {
      throw new Error(
        'Seçilen müzik parçası bu cihazda indirilemedi ya da okunamadı; video müziksiz çıkacağı için indirme durduruldu. Tekrar deneyin veya başka bir parça seçin.',
      );
    }

    const clampedPauseSec = Math.max(0.15, Math.min(1.5, scenePauseSec));
    const baseSceneDurations = scenes.map((scene, idx) => {
      const buf = sceneBuffers[idx];
      if (buf) {
        return Math.max(4.5, buf.duration + 0.35 + clampedPauseSec);
      }
      return scene.durationSec;
    });

    const scenesSum = baseSceneDurations.reduce((acc, d) => acc + d, 0);
    if (ownBuffer && ownBuffer.duration > scenesSum && scenes.length > 0) {
      const extraPerScene = (ownBuffer.duration - scenesSum) / scenes.length;
      for (let i = 0; i < baseSceneDurations.length; i++) {
        baseSceneDurations[i] += extraPerScene;
      }
    }

    const timeline = buildVideoTimeline({
      scenes: scenes.map((s, idx) => ({
        id: s.id,
        durationSec: baseSceneDurations[idx],
      })),
      includeIntroOutro,
      includeIntro,
      includeOutro,
      introDurationSec,
      outroDurationSec,
    });
    const totalDuration = timeline.totalDurationSec;

    const envelopePoints = computeMusicEnvelopePoints({
      timeline,
      baseMusicVolume: musicVolume,
      musicEnabled,
    });

    const scheduleExportAudioGraph = (
      ctx: BaseAudioContext,
      targetDest: AudioNode,
      startTime: number,
    ) => {
      const voiceGain = ctx.createGain();
      voiceGain.gain.setValueAtTime(voiceVolume, startTime);
      voiceGain.connect(targetDest);

      const musicGain = ctx.createGain();
      musicGain.connect(targetDest);

      if (musicEnabled && musicVolume > 0 && envelopePoints.length > 0) {
        musicGain.gain.setValueAtTime(envelopePoints[0].gain, startTime);
        for (let p = 1; p < envelopePoints.length; p++) {
          const pt = envelopePoints[p];
          musicGain.gain.linearRampToValueAtTime(
            Math.max(0.0001, pt.gain),
            startTime + pt.timeOffsetSec,
          );
        }

        if (externalMusicBuffer) {
          const extSource = ctx.createBufferSource();
          extSource.buffer = externalMusicBuffer;
          extSource.loop = true;
          const peakOffset =
            synthOptions.startAtPeak !== false &&
            !isPreTrimmedMusicUrl(synthOptions.externalAudioUrl)
              ? detectAudioPeakStartOffset(externalMusicBuffer)
              : 0;
          const safeOffset =
            peakOffset > 0 && peakOffset < externalMusicBuffer.duration - 8
              ? peakOffset
              : 0;
          if (safeOffset > 0) {
            extSource.loopStart = safeOffset;
            extSource.loopEnd = Math.max(
              safeOffset + 12,
              externalMusicBuffer.duration - 1.2,
            );
          }
          extSource.connect(musicGain);
          extSource.start(startTime, safeOffset);
          extSource.stop(startTime + totalDuration + 0.5);
        } else {
          const barSec = getBarDurationSec(
            synthOptions.genre ?? 'darkwave',
            synthOptions.bpm,
          );
          const barCount = Math.ceil((totalDuration + 1.5) / barSec);
          scheduleDarkwaveBars(ctx, musicGain, startTime, barCount, synthOptions);
        }
      } else {
        musicGain.gain.setValueAtTime(0, startTime);
      }

      if (voiceMode === 'ai') {
        timeline.segments.forEach((seg) => {
          if (seg.kind !== 'scene' || seg.sceneIndex === undefined) return;
          const buf = sceneBuffers[seg.sceneIndex];
          if (!buf) return;
          const source = ctx.createBufferSource();
          source.buffer = buf;
          const clipStartAt = startTime + seg.startSec + 0.25;
          // Scene 05 normal-lead + whispered-closing-phrase contrast is baked cleanly
          // into the synthesized clip itself, so voiceGain stays steady with zero spike.
          source.connect(voiceGain);
          source.start(clipStartAt);
        });
      } else if (voiceMode === 'own' && ownBuffer) {
        const source = ctx.createBufferSource();
        source.buffer = ownBuffer;
        source.connect(voiceGain);
        const narrationStart = timeline.introEndSec;
        source.start(startTime + narrationStart + 0.2);
        if (timeline.outroStartSec !== null) {
          source.stop(startTime + timeline.outroStartSec);
        }
      }
    };

    const outgoingCanvas = document.createElement('canvas');
    outgoingCanvas.width = pixelWidth;
    outgoingCanvas.height = pixelHeight;
    const outgoingCtx = outgoingCanvas.getContext('2d');

    const incomingCanvas = document.createElement('canvas');
    incomingCanvas.width = pixelWidth;
    incomingCanvas.height = pixelHeight;
    const incomingCtx = incomingCanvas.getContext('2d');

    const smootherstep = (t: number) => {
      const c = Math.max(0, Math.min(1, t));
      return c * c * c * (c * (c * 6 - 15) + 10);
    };

    const lastScene = scenes[scenes.length - 1];
    const closingQuote =
      (lastScene?.voiceover?.trim() || lastScene?.caption?.trim()) ?? videoTitle;

    const resetCanvasState = (targetCtx: CanvasRenderingContext2D) => {
      targetCtx.globalAlpha = 1;
      targetCtx.globalCompositeOperation = 'source-over';
      targetCtx.shadowBlur = 0;
      targetCtx.shadowColor = 'transparent';
      targetCtx.setTransform(1, 0, 0, 1, 0, 0);
      targetCtx.clearRect(0, 0, pixelWidth, pixelHeight);
      targetCtx.setTransform(EXPORT_SCALE, 0, 0, EXPORT_SCALE, 0, 0);
    };

    const renderSegmentVisual = (
      targetCtx: CanvasRenderingContext2D,
      seg: TimelineSegment,
      segProgress: number,
      globalElapsed: number,
      extraScale = 1,
      extraPanY = 0,
    ) => {
      resetCanvasState(targetCtx);
      if (seg.kind === 'intro' || seg.kind === 'outro') {
        targetCtx.save();
        if (extraScale !== 1 || extraPanY !== 0) {
          targetCtx.translate(width / 2, height / 2 + extraPanY);
          targetCtx.scale(extraScale, extraScale);
          targetCtx.translate(-width / 2, -height / 2);
        }
        drawBrandCardFrame(targetCtx, {
          kind: seg.kind,
          width,
          height,
          logoImg: brandLogoImg,
          videoTitle,
          closingQuote,
          category,
          density: visualDensity,
          languageMode,
          segmentProgress: segProgress,
          timeSec: globalElapsed,
        });
        targetCtx.restore();
        return;
      }

      const idx = seg.sceneIndex ?? 0;
      const sc = scenes[idx];
      const img = images[idx];
      const useProc = Boolean(sc.pose && sc.prop);
      // the hero's face follows what the narrator is saying in this scene
      const sceneFeeling = sceneEmotions[idx];

      targetCtx.fillStyle = isDarkTheme ? '#141312' : '#F5F0E6';
      targetCtx.fillRect(0, 0, width, height);

      if (useProc) {
        targetCtx.save();
        const zoom = (1 + segProgress * 0.045) * extraScale;
        const panX = Math.sin(segProgress * Math.PI) * (idx % 2 === 0 ? 8 : -8);
        targetCtx.translate(width / 2 + panX, height / 2 + extraPanY);
        targetCtx.scale(zoom, zoom);
        targetCtx.translate(-width / 2, -height / 2);

        drawAnimatedSketchScene(
          targetCtx,
          {
            sceneId: sc.id,
            pose: sc.pose || 'standing_holding',
            prop: sc.prop || 'bowl_gold',
            category,
            density: visualDensity,
            setting: sc.setting,
            companion: sc.companion,
            mood: sc.mood,
            seedOffset: 42 + sc.id * 7,
            width,
            height,
            sceneProgress: segProgress,
            sceneIndex: idx,
            face: sceneFeeling ? getFaceParams(sceneFeeling, segProgress, globalElapsed) : undefined,
          },
          globalElapsed,
        );
        targetCtx.restore();
      } else if (img) {
        const scale = (1.02 + segProgress * 0.05) * extraScale;
        const panX = (idx % 2 === 0 ? 1 : -1) * (segProgress - 0.5) * 20;
        const panY = (segProgress - 0.5) * -12 + extraPanY;
        const drawW = width * scale;
        const drawH = height * scale;
        const offsetX = (width - drawW) / 2 + panX;
        const offsetY = (height - drawH) / 2 + panY + 12;
        targetCtx.drawImage(img, offsetX, offsetY, drawW, drawH);

        drawWatercolorGlow(
          targetCtx,
          width * 0.5,
          height * 0.6,
          165 + Math.sin(globalElapsed * 1.6) * 20,
          palette.accentSoft,
        );
        drawAmbientParticles(
          targetCtx,
          width,
          height,
          globalElapsed,
          palette.accentHex,
          false,
          20,
        );
      }
    };

    const TRANSITION_SEC = 1.05;

    const renderVideoFrameAtTime = (elapsed: number) => {
      const activeState = resolveTimelineSegmentAt(timeline, elapsed);
      if (!activeState) return;

      const {segmentIndex, segment, segmentElapsedSec, segmentProgress} = activeState;

      const isCrossDissolving =
        segmentIndex > 0 &&
        segmentElapsedSec < TRANSITION_SEC &&
        Boolean(outgoingCtx) &&
        Boolean(incomingCtx);

      if (isCrossDissolving && outgoingCtx && incomingCtx) {
        const mix = smootherstep(segmentElapsedSec / TRANSITION_SEC);
        const prevSeg = timeline.segments[segmentIndex - 1];
        renderSegmentVisual(outgoingCtx, prevSeg, 1, elapsed, 1 + mix * 0.04, -mix * 10);
        renderSegmentVisual(
          incomingCtx,
          segment,
          segmentProgress,
          elapsed,
          1.032 - mix * 0.032,
          (1 - mix) * 10,
        );

        resetCanvasState(canvasCtx);
        canvasCtx.globalAlpha = 1;
        canvasCtx.drawImage(outgoingCanvas, 0, 0, width, height);
        canvasCtx.globalAlpha = mix;
        canvasCtx.drawImage(incomingCanvas, 0, 0, width, height);
        canvasCtx.globalAlpha = 1;
      } else {
        renderSegmentVisual(canvasCtx, segment, segmentProgress, elapsed, 1, 0);
      }

      // Gentle opening fade-in and closing fade-out
      if (segmentIndex === 0 && segmentElapsedSec < 0.75) {
        const introAlpha = 1 - smootherstep(segmentElapsedSec / 0.75);
        canvasCtx.fillStyle = isDarkTheme
          ? `rgba(20, 19, 18, ${introAlpha * 0.85})`
          : `rgba(243, 239, 228, ${introAlpha * 0.85})`;
        canvasCtx.fillRect(0, 0, width, height);
      } else if (totalDuration - elapsed < 1.0) {
        const outroAlpha = 1 - smootherstep((totalDuration - elapsed) / 1.0);
        canvasCtx.fillStyle = isDarkTheme
          ? `rgba(20, 19, 18, ${outroAlpha * 0.88})`
          : `rgba(243, 239, 228, ${outroAlpha * 0.88})`;
        canvasCtx.fillRect(0, 0, width, height);
      }

      // Draw scene captions ONLY on story scene segments (intro/outro render their own full brand layout)
      if (showCaptions && segment.kind === 'scene' && segment.sceneIndex !== undefined) {
        const scene = scenes[segment.sceneIndex];
        const sceneAudioBuf =
          voiceMode === 'ai' ? sceneBuffers[segment.sceneIndex] : null;
        const speechProgress = sceneAudioBuf
          ? Math.max(
              0,
              Math.min(
                1,
                (segmentElapsedSec - 0.25) / Math.max(0.5, sceneAudioBuf.duration),
              ),
            )
          : segmentProgress;

        const textZoneTopY = Math.round(height * REELS_FRAME_LAYOUT.TEXT_ZONE_TOP_RATIO);
        const textMaxBottomY = getTextZoneMaxBottomY(height);
        const shortChapter = videoTitle.split(':')[0].trim();
        const syncedNarrationText =
          (scene.voiceover && scene.voiceover.trim()) || scene.caption;
        const sceneWordTimeline = sceneWordTimings[segment.sceneIndex] ?? null;
        const audioElapsedSec = sceneAudioBuf
          ? Math.max(0, segmentElapsedSec - 0.25)
          : undefined;
        const secondaryText = scene.captionSecondary?.trim() || '';

        // Pre-measure chapter & active subtitle chunk so scrim and font size stay strictly inside the text zone
        let chapterLines: WrappedWordLine[] = [];
        let chapterFontPx = 20;
        let chapterLineH = 26;
        let chapterStartY = textZoneTopY + 6;
        let chapterBottomY = textZoneTopY + 32;

        if (shortChapter) {
          canvasCtx.save();
          chapterFontPx = shortChapter.length > 28 ? 18 : 20;
          chapterLineH = chapterFontPx + 6;
          canvasCtx.font = `italic 500 ${chapterFontPx}px "Fraunces", Georgia, serif`;
          chapterLines = wrapWordsIntoLines(
            canvasCtx,
            shortChapter,
            width - 140,
          ).slice(0, 2);
          chapterStartY =
            chapterLines.length > 1 ? textZoneTopY + 2 : textZoneTopY + 8;
          chapterBottomY = chapterStartY + chapterLines.length * chapterLineH;
          canvasCtx.restore();
        }

        const headlineY = Math.max(textZoneTopY + 50, chapterBottomY + 18);
        const activeChunk = getActiveSubtitleState(
          syncedNarrationText.trim(),
          speechProgress,
          10,
          {audioTimeline: sceneWordTimeline, audioElapsedSec},
        );
        const activeChunkText = activeChunk.words.join(' ');
        const subtitleMaxWidth = width - 128;
        const secondaryMaxWidth = width - 144;

        const fittedLayout = computeBoundedSubtitleLayout({
          startY: headlineY,
          maxBottomY: textMaxBottomY,
          hasSecondary: Boolean(secondaryText),
          measureMainLineCount: (fontPx) => {
            if (!activeChunkText) return 1;
            canvasCtx.save();
            canvasCtx.font = `700 ${fontPx}px "Fraunces", Georgia, serif`;
            const count = wrapWordsIntoLines(
              canvasCtx,
              activeChunkText,
              subtitleMaxWidth,
            ).length;
            canvasCtx.restore();
            return count;
          },
          measureSecondaryLineCount: (fontPx) => {
            if (!secondaryText) return 0;
            canvasCtx.save();
            canvasCtx.font = `500 ${fontPx}px "Plus Jakarta Sans", sans-serif`;
            const count = wrapWordsIntoLines(
              canvasCtx,
              secondaryText,
              secondaryMaxWidth,
            ).length;
            canvasCtx.restore();
            return count;
          },
        });

        // Soft top readability scrim using theme-matched transparent endpoints (prevents dark gray gradient bands)
        const scrimRgb = isDarkTheme ? '20, 19, 18' : '245, 240, 230';
        const scrimTopY = Math.max(148, textZoneTopY - 34);
        const scrimBottomY = Math.min(
          textMaxBottomY + 28,
          Math.max(headlineY + 96, fittedLayout.bottomY + 24),
        );
        const topScrim = canvasCtx.createLinearGradient(0, scrimTopY, 0, scrimBottomY);
        topScrim.addColorStop(0, `rgba(${scrimRgb}, 0)`);
        topScrim.addColorStop(
          0.22,
          `rgba(${scrimRgb}, ${isDarkTheme ? 0.68 : 0.72})`,
        );
        topScrim.addColorStop(
          0.74,
          `rgba(${scrimRgb}, ${isDarkTheme ? 0.42 : 0.44})`,
        );
        topScrim.addColorStop(1, `rgba(${scrimRgb}, 0)`);
        canvasCtx.fillStyle = topScrim;
        canvasCtx.fillRect(0, scrimTopY, width, scrimBottomY - scrimTopY);

        if (shortChapter && chapterLines.length > 0) {
          canvasCtx.save();
          canvasCtx.font = `italic 500 ${chapterFontPx}px "Fraunces", Georgia, serif`;
          canvasCtx.textBaseline = 'top';
          canvasCtx.textAlign = 'center';
          const titleAlpha = Math.min(1, segmentElapsedSec / 0.55);
          canvasCtx.globalAlpha = titleAlpha;
          canvasCtx.fillStyle = isDarkTheme
            ? 'rgba(245, 240, 230, 0.72)'
            : '#3D3832';

          chapterLines.forEach((ln, idx) => {
            canvasCtx.fillText(
              ln.words.join(' '),
              width / 2,
              chapterStartY + idx * chapterLineH,
            );
          });

          if (chapterLines.length === 1 && chapterLines[0].width < width - 220) {
            const lineMidY = chapterStartY + chapterFontPx * 0.55;
            const textW = chapterLines[0].width;
            canvasCtx.strokeStyle = isDarkTheme
              ? 'rgba(184, 137, 58, 0.55)'
              : 'rgba(184, 137, 58, 0.45)';
            canvasCtx.lineWidth = 1.5;
            const lineGap = 14;
            const lineLen = 20;
            canvasCtx.beginPath();
            canvasCtx.moveTo(width / 2 - textW / 2 - lineGap - lineLen, lineMidY);
            canvasCtx.lineTo(width / 2 - textW / 2 - lineGap, lineMidY);
            canvasCtx.moveTo(width / 2 + textW / 2 + lineGap, lineMidY);
            canvasCtx.lineTo(width / 2 + textW / 2 + lineGap + lineLen, lineMidY);
            canvasCtx.stroke();
          }

          canvasCtx.restore();
        }

        const usedH = drawSyncedGoldSubtitleBlock({
          ctx: canvasCtx,
          text: syncedNarrationText,
          centerX: width / 2,
          startY: headlineY,
          maxWidth: subtitleMaxWidth,
          lineHeight: fittedLayout.lineHeight,
          font: `700 ${fittedLayout.fontPx}px "Fraunces", Georgia, serif`,
          speechProgress,
          audioElapsedSec,
          audioTimeline: sceneWordTimeline,
          sceneElapsed: segmentElapsedSec,
          isDarkBg: isDarkTheme,
          maxLines: fittedLayout.maxMainLines,
        });

        if (secondaryText && fittedLayout.maxSecondaryLines > 0) {
          canvasCtx.save();
          canvasCtx.font = `500 ${fittedLayout.secondaryFontPx}px "Plus Jakarta Sans", sans-serif`;
          canvasCtx.fillStyle = isDarkTheme ? '#D6D3D1' : '#3D3832';
          canvasCtx.textAlign = 'center';
          canvasCtx.textBaseline = 'top';
          const secLines = wrapWordsIntoLines(
            canvasCtx,
            secondaryText,
            secondaryMaxWidth,
          ).slice(0, fittedLayout.maxSecondaryLines);
          secLines.forEach((ln, idx) => {
            const lineY =
              headlineY +
              usedH +
              fittedLayout.secondaryGapPx +
              idx * fittedLayout.secondaryLineHeight;
            if (lineY + fittedLayout.secondaryFontPx <= textMaxBottomY + 2) {
              canvasCtx.fillText(ln.words.join(' '), width / 2, lineY);
            }
          });
          canvasCtx.restore();
        }

        canvasCtx.save();
        canvasCtx.font = '500 17px "IBM Plex Mono", monospace';
        canvasCtx.fillStyle = isDarkTheme
          ? 'rgba(245, 240, 230, 0.58)'
          : 'rgba(61, 56, 50, 0.72)';
        canvasCtx.shadowColor = isDarkTheme
          ? 'rgba(0, 0, 0, 0.5)'
          : 'rgba(245, 240, 230, 0.75)';
        canvasCtx.shadowBlur = 6;
        canvasCtx.textAlign = 'center';
        canvasCtx.textBaseline = 'middle';
        canvasCtx.fillText(
          brandHandle.toLowerCase(),
          width / 2,
          Math.round(height * REELS_FRAME_LAYOUT.BRAND_HANDLE_Y_RATIO),
        );
        canvasCtx.restore();
      }
    };

    // PRIMARY DETERMINISTIC PATH:
    // OfflineAudioContext (exact 48kHz stereo WAV) + WebCodecs VideoEncoder (locked frame timestamps frameIdx / 30)
    // Eliminates wall-clock drift, tab-sleep duration stretching (6-minute bug), and A/V epoch mismatch forever.
    const EXPORT_FPS = 30;
    const yieldToEventLoop = (): Promise<void> =>
      new Promise((resolve) => {
        if (typeof MessageChannel !== 'undefined') {
          const ch = new MessageChannel();
          ch.port1.onmessage = () => resolve();
          ch.port2.postMessage(null);
        } else {
          setTimeout(resolve, 0);
        }
      });

    const canTryDeterministicOffline =
      typeof OfflineAudioContext !== 'undefined' &&
      typeof VideoEncoder !== 'undefined' &&
      typeof VideoFrame !== 'undefined';

    // Dynamically size bitrate so 1080x1920 30fps Reels stay crisp (~3.5-5.2 Mbps)
    // while keeping total MP4 size fast for Instagram publishing & Drive backup.
    const targetVideoBitrate = Math.round(
      Math.max(
        3_400_000,
        Math.min(5_200_000, (22 * 8 * 1024 * 1024) / Math.max(10, totalDuration)),
      ),
    );

    if (canTryDeterministicOffline) {
      try {
        const codecCandidates: Array<{
          container: 'mp4' | 'webm';
          webCodecsCodec: string;
          muxCodec: string;
        }> = [
          {container: 'mp4', webCodecsCodec: 'avc1.64002a', muxCodec: 'avc'},
          {container: 'mp4', webCodecsCodec: 'avc1.4d002a', muxCodec: 'avc'},
          {container: 'mp4', webCodecsCodec: 'avc1.42e02a', muxCodec: 'avc'},
          {container: 'webm', webCodecsCodec: 'vp09.00.41.08', muxCodec: 'V_VP9'},
          {container: 'webm', webCodecsCodec: 'vp8', muxCodec: 'V_VP8'},
        ];

        let chosenCodec: (typeof codecCandidates)[number] | null = null;
        let chosenHwAccel: HardwareAcceleration = 'prefer-hardware';
        for (const candidate of codecCandidates) {
          for (const hwAccel of [
            'prefer-hardware',
            'no-preference',
          ] as HardwareAcceleration[]) {
            try {
              const videoCfg = {
                codec: candidate.webCodecsCodec,
                width: pixelWidth,
                height: pixelHeight,
                bitrate: targetVideoBitrate,
                framerate: EXPORT_FPS,
                latencyMode: 'realtime',
                hardwareAcceleration: hwAccel,
                ...(candidate.container === 'mp4'
                  ? {avc: {format: 'avc' as const}}
                  : {}),
              } as VideoEncoderConfig;
              const support = await VideoEncoder.isConfigSupported(videoCfg);
              if (support.supported) {
                chosenCodec = candidate;
                chosenHwAccel = hwAccel;
                break;
              }
            } catch {
              // probe next codec/accel
            }
          }
          if (chosenCodec) break;
        }

        if (chosenCodec) {
          onProgress?.(5);
          const sampleRate = 48000;
          const offlineCtx = new OfflineAudioContext(
            2,
            Math.max(sampleRate, Math.ceil(totalDuration * sampleRate)),
            sampleRate,
          );
          scheduleExportAudioGraph(offlineCtx, offlineCtx.destination, 0);
          const renderedAudio = await offlineCtx.startRendering();

          const renderedChannels: Float32Array[] = [];
          for (let ch = 0; ch < renderedAudio.numberOfChannels; ch++) {
            renderedChannels.push(renderedAudio.getChannelData(ch));
          }
          const renderedPeak = measurePeak(renderedChannels);
          const expectsAudio =
            sceneBuffers.some(Boolean) ||
            Boolean(ownBuffer) ||
            (musicEnabled && musicVolume > 0);
          if (expectsAudio && renderedPeak < SILENCE_PEAK_THRESHOLD) {
            throw new SilentExportError(
              'Videonun sesi boş oluştu (seslendirme ve müzik duyulmuyor); sessiz video indirilmesin diye işlem durduruldu. Sayfayı yenileyip tekrar deneyin.',
            );
          }

          // If H.264 MP4 is selected, try encoding AAC-LC right in the browser so we can
          // produce the final Instagram-ready faststart MP4 with ZERO server upload.
          // Phones skip this: their hardware AAC encoders produced silent MP4s, so the
          // mixed WAV goes to the server's ffmpeg instead (same as the fallback below).
          let directAac =
            chosenCodec.container === 'mp4' && !isMobileWebBrowserNow()
              ? await tryEncodeAudioBufferToAacChunks(renderedAudio)
              : null;
          if (directAac) {
            const aacBytes = directAac.chunks.reduce((sum, c) => sum + c.chunk.byteLength, 0);
            if (!isAacOutputPlausible(aacBytes, totalDuration, renderedPeak)) {
              console.warn('In-browser AAC output looks silent; muxing audio on the server instead.');
              directAac = null;
            }
          }
          onProgress?.(10);

          const totalFrames = Math.max(1, Math.ceil(totalDuration * EXPORT_FPS));
          const frameDurationUs = Math.round(1_000_000 / EXPORT_FPS);

          let videoBytes: Uint8Array;
          if (chosenCodec.container === 'mp4') {
            const target = new Mp4Muxer.ArrayBufferTarget();
            const muxer = new Mp4Muxer.Muxer({
              target,
              video: {
                codec: 'avc',
                width: pixelWidth,
                height: pixelHeight,
                frameRate: EXPORT_FPS,
              },
              ...(directAac
                ? {
                    audio: {
                      codec: 'aac',
                      numberOfChannels: directAac.numberOfChannels,
                      sampleRate: directAac.sampleRate,
                    },
                  }
                : {}),
              fastStart: 'in-memory',
              firstTimestampBehavior: 'offset',
            });

            if (directAac) {
              for (const item of directAac.chunks) {
                muxer.addAudioChunk(item.chunk, item.meta);
              }
            }

            let encodeErr: unknown = null;
            let hasVideoDescription = false;
            const encoder = new VideoEncoder({
              output: (chunk, meta) => {
                if (
                  meta?.decoderConfig?.description &&
                  meta.decoderConfig.description.byteLength > 0
                ) {
                  hasVideoDescription = true;
                }
                muxer.addVideoChunk(chunk, meta);
              },
              error: (err) => {
                encodeErr = err;
              },
            });
            encoder.configure({
              codec: chosenCodec.webCodecsCodec,
              width: pixelWidth,
              height: pixelHeight,
              bitrate: targetVideoBitrate,
              framerate: EXPORT_FPS,
              latencyMode: 'realtime',
              hardwareAcceleration: chosenHwAccel,
              avc: {format: 'avc' as const},
            } as VideoEncoderConfig);

            for (let frameIdx = 0; frameIdx < totalFrames; frameIdx++) {
              if (encodeErr) throw encodeErr;
              while (encoder.encodeQueueSize > 12) {
                await new Promise((r) => setTimeout(r, 4));
              }
              const elapsed = frameIdx / EXPORT_FPS;
              renderVideoFrameAtTime(elapsed);

              const timestampUs = Math.round((frameIdx * 1_000_000) / EXPORT_FPS);
              const frame = new VideoFrame(canvas, {
                timestamp: timestampUs,
                duration: frameDurationUs,
              });
              encoder.encode(frame, {keyFrame: frameIdx % EXPORT_FPS === 0});
              frame.close();

              if (frameIdx % 12 === 0) {
                onProgress?.(
                  10 + Math.round((frameIdx / totalFrames) * (directAac ? 86 : 78)),
                );
                await yieldToEventLoop();
              }
            }

            await encoder.flush();
            encoder.close();
            if (encodeErr) throw encodeErr;
            muxer.finalize();

            // Direct in-browser H.264 + AAC faststart MP4 complete (verified avcC + esds headers)!
            if (directAac && hasVideoDescription && target.buffer.byteLength >= 1024) {
              onProgress?.(100);
              return new Blob([target.buffer], {type: 'video/mp4'});
            }
            videoBytes = new Uint8Array(target.buffer);
          } else {
            const target = new WebmMuxer.ArrayBufferTarget();
            const muxer = new WebmMuxer.Muxer({
              target,
              video: {
                codec: chosenCodec.muxCodec,
                width: pixelWidth,
                height: pixelHeight,
                frameRate: EXPORT_FPS,
              },
              firstTimestampBehavior: 'offset',
            });

            let encodeErr: unknown = null;
            const encoder = new VideoEncoder({
              output: (chunk, meta) => muxer.addVideoChunk(chunk, meta),
              error: (err) => {
                encodeErr = err;
              },
            });
            encoder.configure({
              codec: chosenCodec.webCodecsCodec,
              width: pixelWidth,
              height: pixelHeight,
              bitrate: targetVideoBitrate,
              framerate: EXPORT_FPS,
              latencyMode: 'realtime',
              hardwareAcceleration: chosenHwAccel,
            });

            for (let frameIdx = 0; frameIdx < totalFrames; frameIdx++) {
              if (encodeErr) throw encodeErr;
              while (encoder.encodeQueueSize > 12) {
                await new Promise((r) => setTimeout(r, 4));
              }
              const elapsed = frameIdx / EXPORT_FPS;
              renderVideoFrameAtTime(elapsed);

              const timestampUs = Math.round((frameIdx * 1_000_000) / EXPORT_FPS);
              const frame = new VideoFrame(canvas, {
                timestamp: timestampUs,
                duration: frameDurationUs,
              });
              encoder.encode(frame, {keyFrame: frameIdx % EXPORT_FPS === 0});
              frame.close();

              if (frameIdx % 12 === 0) {
                onProgress?.(10 + Math.round((frameIdx / totalFrames) * 78));
                await yieldToEventLoop();
              }
            }

            await encoder.flush();
            encoder.close();
            if (encodeErr) throw encodeErr;
            muxer.finalize();
            videoBytes = new Uint8Array(target.buffer);
          }

          onProgress?.(90);
          const audioWavBytes = encodeAudioBufferToWavBytes(renderedAudio);
          const avBundle = packDeterministicAvBundle({
            videoExt: chosenCodec.container,
            videoBytes,
            audioBytes: audioWavBytes,
            durationSec: totalDuration,
          });
          const mp4Blob = await transcodeVideoBlobToMp4(avBundle, totalDuration);
          onProgress?.(100);
          return mp4Blob;
        }
      } catch (offlineErr) {
        // A silent mix is a real problem, not a codec gap: don't retry into another silent file
        if (offlineErr instanceof SilentExportError) throw offlineErr;
        console.warn(
          'Deterministic WebCodecs export unavailable, falling back to clamped MediaRecorder:',
          offlineErr,
        );
      }
    }

    // FALLBACK PATH (older browsers without VideoEncoder): MediaRecorder with strict FFmpeg duration clamping
    if (decodeCtx.state !== 'running') {
      await Promise.race([
        decodeCtx.resume().catch(() => {}),
        new Promise((r) => setTimeout(r, 1500)),
      ]);
    }
    // A real-time recording from a stopped AudioContext would be silent
    if (decodeCtx.state !== 'running') {
      throw new Error(
        'Tarayıcı ses motorunu başlatmadı; video sessiz çıkacağı için indirme durduruldu. Sayfaya bir kez dokunup "Videoyu İndir"e tekrar basın.',
      );
    }
    const dest = decodeCtx.createMediaStreamDestination();
    const startTime = decodeCtx.currentTime + 0.12;
    scheduleExportAudioGraph(decodeCtx, dest, startTime);

    const videoStream = canvas.captureStream(EXPORT_FPS);
    const combinedStream = new MediaStream([
      ...videoStream.getVideoTracks(),
      ...dest.stream.getAudioTracks(),
    ]);

    const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp9,opus')
      ? 'video/webm;codecs=vp9,opus'
      : 'video/webm';

    const recorder = new MediaRecorder(combinedStream, {
      mimeType,
      videoBitsPerSecond: targetVideoBitrate,
    });

    const chunks: Blob[] = [];
    recorder.ondataavailable = (event) => {
      if (event.data.size > 0) {
        chunks.push(event.data);
      }
    };

    const rawWebmBlob = await new Promise<Blob>((resolve, reject) => {
      let rafId = 0;

      recorder.onerror = () => {
        window.cancelAnimationFrame(rafId);
        reject(new Error('Video kaydı sırasında bir hata oluştu.'));
      };

      recorder.onstop = () => {
        window.cancelAnimationFrame(rafId);
        resolve(new Blob(chunks, {type: 'video/webm'}));
      };

      recorder.start(250);

      const renderFrame = () => {
        const elapsed = Math.max(0, decodeCtx.currentTime - startTime);
        onProgress?.(Math.min(85, Math.round((elapsed / totalDuration) * 85)));

        if (elapsed >= totalDuration) {
          onProgress?.(88);
          recorder.stop();
          return;
        }

        renderVideoFrameAtTime(elapsed);
        rafId = window.requestAnimationFrame(renderFrame);
      };

      rafId = window.requestAnimationFrame(renderFrame);
    });

    onProgress?.(92);
    const mp4Blob = await transcodeVideoBlobToMp4(rawWebmBlob, totalDuration);
    onProgress?.(100);
    return mp4Blob;
  } finally {
    await decodeCtx.close().catch(() => {});
  }
}

export const exportVerticalWebmVideo = exportVerticalMp4Video;
