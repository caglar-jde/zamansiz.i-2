/**
 * ElevenLabs text-to-speech helpers (pure, no network): voice table, request text
 * with the native whisper tag, credit estimate and Turkish error messages.
 */

/** Eleven v4 follows inline audio tags such as [whispers] (v3 ignored them in Turkish tests). */
export const ELEVENLABS_MODEL_ID = 'eleven_v4';
export const ELEVENLABS_OUTPUT_FORMAT = 'mp3_44100_128';

/**
 * The voices' own defaults (stability 0.5). Raising stability to 0.8 (12 Dec) made the
 * English-native premade voices (Adam) read Turkish with an audible foreign accent; with
 * 0.5 Adam read Turkish accent-free and still followed [whispers] (checked against the
 * account's generation history).
 */
export const ELEVENLABS_VOICE_SETTINGS = {
  stability: 0.5,
  similarity_boost: 0.75,
} as const;

/**
 * Used only in the cache key. Not sent to ElevenLabs any more: forcing language_code
 * arrived together with the accent; the model detects Turkish from the text by itself.
 */
export function resolveElevenLabsLanguageCode(
  language?: 'tr' | 'en' | 'bilingual',
): 'tr' | 'en' {
  return language === 'en' ? 'en' : 'tr';
}

export interface ElevenLabsVoice {
  voiceId: string;
  name: string;
}

/**
 * ElevenLabs premade male voices (free-plan API compatible, each with a distinct
 * vocal archetype so none sound like clones of one another).
 */
export const ELEVENLABS_VOICES: Record<string, ElevenLabsVoice> = {
  eleven_adam: {voiceId: 'pNInz6obpgDQGcFmaJgB', name: 'Adam'},
  eleven_brian: {voiceId: 'nPczCjzI2devNBz1zQrb', name: 'Brian'},
  eleven_daniel: {voiceId: 'onwK4e9ZLuTAKqWW03F9', name: 'Daniel'},
  eleven_liam: {voiceId: 'TX3LPaxmHKxFdv7VOQHJ', name: 'Liam'},
  eleven_callum: {voiceId: 'N2lVS1w4EtoT3dr4eOWO', name: 'Callum'},
  eleven_bill: {voiceId: 'pqHfZKP75CvOlQylNhV4', name: 'Bill'},
};

export const DEFAULT_ELEVENLABS_PRESET_ID = 'eleven_adam';

export function resolveElevenLabsVoice(presetId?: string): ElevenLabsVoice {
  return (
    (presetId && ELEVENLABS_VOICES[presetId]) ||
    ELEVENLABS_VOICES[DEFAULT_ELEVENLABS_PRESET_ID]
  );
}

/**
 * Text sent to ElevenLabs for one scene. For the final punch the closing clause gets the
 * native [whispers] tag, so the model itself turns the end of the sentence into a whisper.
 */
export function buildElevenLabsSceneText(
  text: string,
  whisperSplit?: {leadText: string; whisperText: string} | null,
): string {
  const clean = String(text ?? '').replace(/\s+/g, ' ').trim();
  if (!whisperSplit || !whisperSplit.whisperText.trim()) return clean;
  const lead = whisperSplit.leadText.trim();
  const whisper = whisperSplit.whisperText.trim();
  return lead ? `${lead} [whispers] ${whisper}` : `[whispers] ${whisper}`;
}

/** Credits are charged per spoken character; [tags] were not charged in tests. */
export function estimateElevenLabsCredits(texts: string[]): number {
  return texts.reduce(
    (sum, t) =>
      sum +
      String(t ?? '')
        .replace(/\[[^\]]*\]/g, '')
        .replace(/\s+/g, ' ')
        .trim().length,
    0,
  );
}

export function formatElevenLabsCredits(n: number): string {
  return Math.max(0, Math.round(n)).toLocaleString('tr-TR');
}

/** Strips accidental quotes, Bearer prefix, or key= prefix from pasted API keys. */
export function normalizeElevenLabsApiKey(raw: unknown): string {
  let key = String(raw ?? '').trim();
  if (/^ELEVENLABS_API_KEY\s*=/i.test(key)) {
    key = key.replace(/^ELEVENLABS_API_KEY\s*=/i, '').trim();
  }
  key = key.replace(/^["'`]+|["'`]+$/g, '').trim();
  if (/^Bearer\s+/i.test(key)) {
    key = key.replace(/^Bearer\s+/i, '').trim();
  }
  return key.replace(/[\u200B-\u200D\uFEFF\r\n]/g, '').trim();
}

/** Turns an ElevenLabs error reply into a clear Turkish message for the user. */
export function describeElevenLabsError(status: number, bodyText: string): string {
  let code = '';
  let message = '';
  try {
    const parsed = JSON.parse(bodyText) as {
      detail?: {status?: string; code?: string; type?: string; message?: string} | string;
    };
    if (parsed.detail && typeof parsed.detail === 'object') {
      code = String(parsed.detail.code || parsed.detail.status || parsed.detail.type || '');
      message = String(parsed.detail.message || '');
    } else if (typeof parsed.detail === 'string') {
      message = parsed.detail;
    }
  } catch {
    // not JSON
  }
  const c = code.toLowerCase();
  const m = message.toLowerCase();

  if (c.includes('quota_exceeded') || c.includes('insufficient') || c.includes('credit')) {
    return 'ElevenLabs kredin bu ay için bitti. Kotasız sesle devam edebilir ya da ayın yenilenmesini bekleyebilirsin.';
  }
  if (
    c.includes('missing_permissions') ||
    m.includes('missing the permission') ||
    m.includes('missing_permissions')
  ) {
    if (m.includes('user_read') || m.includes('subscription')) {
      return "ElevenLabs anahtarında 'User: Read' izni kapalı olduğu için kredi okunamıyor. ElevenLabs > API Keys ayarından 'User: Read' iznini açabilir veya 'Text to Speech' iznin açıksa doğrudan 'Onayla ve Seslendir' ile devam edebilirsin.";
    }
    if (m.includes('text_to_speech')) {
      return "ElevenLabs anahtarında 'Text to Speech' izni kapalı. ElevenLabs > API Keys panelinden 'Text to Speech' iznini açıp tekrar dene.";
    }
    return "ElevenLabs anahtarının gerekli izni kapalı. ElevenLabs > API Keys panelinden 'Text to Speech' ve 'User: Read' izinlerini açıp tekrar dene.";
  }
  if (
    c.includes('unusual_activity') ||
    m.includes('unusual activity') ||
    m.includes('free tier usage disabled')
  ) {
    return "ElevenLabs ücretsiz planı bulut sunucu IP'lerini (AI Studio / Render) güvenlik nedeniyle engelliyor (Unusual activity). Ücretli ElevenLabs planı kullanabilir veya 'Kotasız Sesle Devam Et' seçeneğiyle devam edebilirsin.";
  }
  if (c.includes('paid_plan_required') || status === 402) {
    return 'Bu ElevenLabs sesi ücretsiz planda kullanılamıyor. Listeden başka bir ElevenLabs sesi seç.';
  }
  if (status === 401 || c.includes('invalid_api_key') || c.includes('unauthorized')) {
    const detailHint = code ? ` (${code})` : '';
    return `ElevenLabs anahtarı geçersiz${detailHint}. Settings > Secrets (veya .env) içindeki ELEVENLABS_API_KEY değerinin 'sk_...' ile başlayan geçerli anahtar olduğunu kontrol et.`;
  }
  if (status === 429 || c.includes('too_many') || c.includes('concurrent')) {
    return 'ElevenLabs şu an yoğun. Birkaç saniye sonra tekrar dene.';
  }
  return `ElevenLabs sesi üretemedi (hata ${status}). Biraz sonra tekrar dene.`;
}
