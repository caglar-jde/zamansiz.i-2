/**
 * Guards that keep the MP4 export from ever producing a silent video without
 * telling the user (seen on phones: preview had sound, the downloaded/Drive MP4 not).
 */

/** Below this peak (~ -50 dBFS) a rendered mix counts as silence */
export const SILENCE_PEAK_THRESHOLD = 0.003;

/**
 * Phones and tablets (Android, iPhone, iPad incl. iPadOS desktop UA). Their
 * WebCodecs AAC encoders are the platform's hardware ones and are not
 * trustworthy, so the export sends the mixed WAV to the server's ffmpeg instead.
 */
export function isMobileWebBrowser(
  ua: string,
  platform = '',
  maxTouchPoints = 0,
): boolean {
  if (/Android|iPhone|iPad|iPod|Mobile/i.test(ua)) return true;
  return platform === 'MacIntel' && maxTouchPoints > 1;
}

export function isMobileWebBrowserNow(): boolean {
  if (typeof navigator === 'undefined') return false;
  return isMobileWebBrowser(
    navigator.userAgent || '',
    navigator.platform || '',
    navigator.maxTouchPoints ?? 0,
  );
}

/** Largest absolute sample across channels (strided for long buffers) */
export function measurePeak(channels: ArrayLike<number>[], maxSamplesPerChannel = 400_000): number {
  let peak = 0;
  for (const data of channels) {
    const stride = Math.max(1, Math.floor(data.length / maxSamplesPerChannel));
    for (let i = 0; i < data.length; i += stride) {
      const v = Math.abs(data[i]);
      if (v > peak) peak = v;
    }
  }
  return peak;
}

/**
 * Sanity check on an in-browser AAC encode: real programme material at
 * 128-192 kbps never comes out below ~32 kbps, while a broken encoder that
 * emits silent frames does.
 */
export function isAacOutputPlausible(
  totalAacBytes: number,
  durationSec: number,
  sourcePeak: number,
): boolean {
  if (sourcePeak < SILENCE_PEAK_THRESHOLD) return true;
  return totalAacBytes >= Math.max(1, durationSec) * 4000;
}

export interface SceneAudioDecodeReport {
  /** 1-based scene numbers whose voice clip existed but could not be decoded */
  failedScenes: number[];
}

export function findUndecodedScenes(
  urls: Array<string | undefined>,
  buffers: Array<unknown | null>,
): SceneAudioDecodeReport {
  const failedScenes: number[] = [];
  urls.forEach((url, idx) => {
    if (url && !buffers[idx]) failedScenes.push(idx + 1);
  });
  return {failedScenes};
}
