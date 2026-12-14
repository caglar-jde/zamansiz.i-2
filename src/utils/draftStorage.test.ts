import test from 'node:test';
import assert from 'node:assert/strict';
import {
  hasCustomDraftContent,
  parseStudioDraft,
  type StudioDraftState,
} from './draftStorage';

test('parseStudioDraft validates and sanitizes saved studio draft payloads', () => {
  const raw = {
    version: 1,
    savedAt: '2026-12-12T10:00:00.000Z',
    topicInput: 'Yalnızlık ve İçsel Huzur',
    videoTitle: 'Yalnızlık Bir Ceza Değil',
    videoSubtitle: 'Sessizlikte kendini bulmak',
    category: 'psikoloji',
    visualDensity: 'dynamic',
    languageMode: 'tr',
    wizardStep: 3,
    includeIntroOutro: true,
    outroDurationSec: 8.5,
    musicGenre: 'ambient_pad',
    musicEnabled: true,
    musicVolume: 0.22,
    scenePauseSec: 0.95,
    synthBpm: 72,
    synthCutoff: 1100,
    includeDrums: false,
    selectedPresetId: 'elevenlabs-adam',
    voiceEnabled: true,
    voiceVolume: 1,
    whisperFinalScene: true,
    customReelsCaption: 'Özel açıklama',
    customCarouselCaption: '',
    customHashtagsText: '#psikoloji',
    customReflectionQuestion: 'Sen sessizlikte ne duyuyorsun?',
    carouselAngle: 'deep_dive',
    carouselCoverOverride: {title: 'Kapak', subtitle: 'Alt'},
    scenes: [
      {
        id: 1,
        code: '01/05',
        title: 'Sessiz Oda',
        timecode: '00:00-00:06',
        durationSec: 6,
        caption: 'Kalabalık susunca sesin başlar.',
        voiceover: 'Kalabalık susunca kendi sesin başlar.',
        motionNote: 'Yavaş yakınlaşma',
        moodColor: '#B8893A',
      },
    ],
  };

  const parsed = parseStudioDraft(raw);
  assert.ok(parsed);
  assert.equal(parsed.videoTitle, 'Yalnızlık Bir Ceza Değil');
  assert.equal(parsed.wizardStep, 3);
  assert.equal(parsed.scenePauseSec, 0.95);
  assert.equal(parsed.musicVolume, 0.22);
  assert.equal(parsed.scenes.length, 1);
  assert.equal(parsed.carouselCoverOverride?.title, 'Kapak');
  assert.equal(parsed.includeIntro, true);
  assert.equal(parsed.includeOutro, true);

  const directHookParsed = parseStudioDraft({
    ...raw,
    includeIntroOutro: false,
    includeIntro: false,
    includeOutro: true,
  });
  assert.ok(directHookParsed);
  assert.equal(directHookParsed.includeIntro, false);
  assert.equal(directHookParsed.includeOutro, true);
});

test('parseStudioDraft rejects invalid or empty payloads cleanly', () => {
  assert.equal(parseStudioDraft(null), null);
  assert.equal(parseStudioDraft({version: 2, scenes: []}), null);
  assert.equal(parseStudioDraft({version: 1, scenes: []}), null);
});

test('hasCustomDraftContent detects non-default user progress accurately', () => {
  const baseDraft: StudioDraftState = {
    version: 1,
    savedAt: '2026-12-12T10:00:00.000Z',
    topicInput: 'Kintsugi',
    videoTitle: 'Kintsugi',
    videoSubtitle: '',
    category: 'hayat_dersi',
    visualDensity: 'dynamic',
    languageMode: 'tr',
    wizardStep: 1,
    includeIntroOutro: true,
    outroDurationSec: 8.5,
    musicGenre: 'ambient_pad',
    musicEnabled: true,
    musicVolume: 0.13,
    scenePauseSec: 0.55,
    synthBpm: 76,
    synthCutoff: 1200,
    includeDrums: false,
    selectedPresetId: '',
    voiceEnabled: true,
    voiceVolume: 1,
    whisperFinalScene: true,
    customReelsCaption: '',
    customCarouselCaption: '',
    customHashtagsText: '',
    customReflectionQuestion: '',
    carouselAngle: 'deep_dive',
    carouselCoverOverride: null,
    scenes: [
      {
        id: 1,
        code: '01/05',
        title: 'S1',
        timecode: '',
        durationSec: 6,
        caption: 'İlk sahne',
        voiceover: 'Varsayılan ilk cümle',
        motionNote: '',
        moodColor: '#B8893A',
      },
    ],
  };

  assert.equal(
    hasCustomDraftContent(baseDraft, 'Kintsugi', 'Varsayılan ilk cümle'),
    false,
  );
  assert.equal(
    hasCustomDraftContent(
      {...baseDraft, topicInput: 'Yeni Felsefe Konusu'},
      'Kintsugi',
      'Varsayılan ilk cümle',
    ),
    true,
  );
  assert.equal(
    hasCustomDraftContent(
      {...baseDraft, wizardStep: 2},
      'Kintsugi',
      'Varsayılan ilk cümle',
    ),
    true,
  );
});
