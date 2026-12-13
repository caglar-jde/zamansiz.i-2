import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ELEVENLABS_VOICE_SETTINGS,
  buildElevenLabsSceneText,
  describeElevenLabsError,
  estimateElevenLabsCredits,
  normalizeElevenLabsApiKey,
  resolveElevenLabsLanguageCode,
  resolveElevenLabsVoice,
} from './elevenLabsTts';

test('final scene gets the native whisper tag before the closing clause', () => {
  assert.equal(
    buildElevenLabsSceneText('Belki de geç kalmadın; sadece unuttun.', {
      leadText: 'Belki de geç kalmadın;',
      whisperText: 'sadece unuttun.',
    }),
    'Belki de geç kalmadın; [whispers] sadece unuttun.',
  );
  assert.equal(
    buildElevenLabsSceneText('Sadece unuttun.', {leadText: '', whisperText: 'Sadece unuttun.'}),
    '[whispers] Sadece unuttun.',
  );
  assert.equal(buildElevenLabsSceneText('  Normal   sahne. ', null), 'Normal sahne.');
});

test('credit estimate counts spoken characters only', () => {
  assert.equal(estimateElevenLabsCredits(['abc [whispers] de']), 6);
  assert.equal(estimateElevenLabsCredits(['ab', 'cd']), 4);
});

test('unknown or removed preset falls back to Adam and distinct male voices resolve', () => {
  assert.equal(resolveElevenLabsVoice('nope').name, 'Adam');
  assert.equal(resolveElevenLabsVoice('eleven_george').name, 'Adam');
  assert.equal(resolveElevenLabsVoice('eleven_adam').name, 'Adam');
  assert.equal(resolveElevenLabsVoice('eleven_brian').name, 'Brian');
  assert.equal(resolveElevenLabsVoice('eleven_daniel').name, 'Daniel');
  assert.equal(resolveElevenLabsVoice('eleven_liam').name, 'Liam');
  assert.equal(resolveElevenLabsVoice('eleven_callum').name, 'Callum');
  assert.equal(resolveElevenLabsVoice('eleven_bill').name, 'Bill');
});

test('voice settings keep Turkish pronunciation stable and bilingual maps to tr', () => {
  // 0.8 gave Adam a foreign accent in Turkish; the voices' default 0.5 did not
  assert.equal(ELEVENLABS_VOICE_SETTINGS.stability, 0.5);
  assert.ok(ELEVENLABS_VOICE_SETTINGS.similarity_boost >= 0 && ELEVENLABS_VOICE_SETTINGS.similarity_boost <= 1);
  assert.equal(resolveElevenLabsLanguageCode('tr'), 'tr');
  assert.equal(resolveElevenLabsLanguageCode('bilingual'), 'tr');
  assert.equal(resolveElevenLabsLanguageCode('en'), 'en');
});

test('API key normalization strips quotes, Bearer prefix, and env assignment', () => {
  assert.equal(normalizeElevenLabsApiKey(' "sk_abc123" '), 'sk_abc123');
  assert.equal(normalizeElevenLabsApiKey("Bearer sk_abc123"), 'sk_abc123');
  assert.equal(normalizeElevenLabsApiKey('ELEVENLABS_API_KEY="sk_abc123"'), 'sk_abc123');
});

test('errors become clear Turkish messages for each ElevenLabs 401 reason', () => {
  assert.match(
    describeElevenLabsError(401, '{"detail":{"status":"quota_exceeded"}}'),
    /kredin bu ay için bitti/,
  );
  assert.match(
    describeElevenLabsError(
      401,
      '{"detail":{"status":"missing_permissions","message":"The API key you used is missing the permission user_read to execute this operation."}}',
    ),
    /User: Read/,
  );
  assert.match(
    describeElevenLabsError(
      401,
      '{"detail":{"status":"detected_unusual_activity","message":"Unusual activity detected. Free Tier usage disabled."}}',
    ),
    /Unusual activity/,
  );
  assert.match(
    describeElevenLabsError(402, '{"detail":{"code":"paid_plan_required"}}'),
    /ücretsiz planda/,
  );
  assert.match(describeElevenLabsError(401, 'x'), /anahtarı geçersiz/);
  assert.match(describeElevenLabsError(429, ''), /yoğun/);
});
