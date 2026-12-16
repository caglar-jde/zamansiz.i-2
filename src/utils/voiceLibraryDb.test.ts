import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildVoiceClipKey,
  buildVoiceSampleKey,
  clearMemoryVoiceLibraryForTests,
  deleteVoiceSampleRecord,
  getVoiceSampleRecord,
  listVoiceSampleRecords,
  lookupSavedVoiceClipsForScenes,
  saveVoiceClipsBatch,
  saveVoiceSampleRecord,
} from './voiceLibraryDb';

test('saves, lists, retrieves, and deletes voice preview samples persistently', async () => {
  clearMemoryVoiceLibraryForTests();
  const key = buildVoiceSampleKey({
    engine: 'elevenlabs',
    language: 'tr',
    presetId: 'eleven_adam',
    voiceName: 'Charon',
    sampleText: 'Korktuğun şey, çoğu zaman büyüdüğün yerdir.',
  });

  await saveVoiceSampleRecord({
    key,
    presetId: 'eleven_adam',
    presetLabel: 'Adam · Sert & Kararlı',
    voiceName: 'Charon',
    engine: 'elevenlabs',
    language: 'tr',
    sampleText: 'Korktuğun şey, çoğu zaman büyüdüğün yerdir.',
    audioDataUrl: 'data:audio/mpeg;base64,SUQzBAAAAAA=',
    mimeType: 'audio/mpeg',
    savedAt: '2026-12-16T10:00:00.000Z',
  });

  const fetched = await getVoiceSampleRecord(key);
  assert.ok(fetched);
  assert.equal(fetched.presetId, 'eleven_adam');
  assert.equal(fetched.audioDataUrl, 'data:audio/mpeg;base64,SUQzBAAAAAA=');

  const listed = await listVoiceSampleRecords();
  assert.equal(listed.length, 1);
  assert.equal(listed[0].key, key);

  await deleteVoiceSampleRecord(key);
  assert.equal(await getVoiceSampleRecord(key), null);
});

test('lookupSavedVoiceClipsForScenes restores previously voiced ElevenLabs scenes and only reports missing ones', async () => {
  clearMemoryVoiceLibraryForTests();
  const key1 = buildVoiceClipKey({
    engine: 'elevenlabs',
    language: 'tr',
    presetId: 'eleven_brian',
    voiceName: 'Enceladus',
    isFinalPunch: false,
    text: 'Birinci sahne metni.',
  });

  await saveVoiceClipsBatch([
    {
      key: key1,
      presetId: 'eleven_brian',
      engine: 'elevenlabs',
      language: 'tr',
      isFinalPunch: false,
      text: 'Birinci sahne metni.',
      audioDataUrl: 'data:audio/mpeg;base64,AAA=',
      mimeType: 'audio/mpeg',
      savedAt: '2026-12-16T10:05:00.000Z',
    },
  ]);

  const result = await lookupSavedVoiceClipsForScenes({
    scenes: [
      {id: 1, text: '  Birinci   sahne metni. ', isFinalPunch: false},
      {id: 2, text: 'Yeni eklenen ikinci sahne.', isFinalPunch: true},
    ],
    engine: 'elevenlabs',
    language: 'tr',
    presetId: 'eleven_brian',
    voiceName: 'Enceladus',
  });

  assert.equal(result.cachedAudioById[1], 'data:audio/mpeg;base64,AAA=');
  assert.equal(result.cachedTextById[1], 'Birinci   sahne metni.');
  assert.deepEqual(result.missingSceneIds, [2]);
});
