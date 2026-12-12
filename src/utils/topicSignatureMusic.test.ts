import test from 'node:test';
import assert from 'node:assert/strict';
import type {JamendoTrack} from './jamendo';
import type {OnlineMusicTrack} from './onlineMusicCatalog';
import {
  buildSignatureEntryFromSynth,
  buildSignatureEntryFromTrack,
  clearSignatureMusicForTopic,
  createEmptyTopicSignatureMusicStore,
  isTrackPinnedForTopic,
  parseTopicSignatureMusicStore,
  setSignatureMusicForTopic,
} from './topicSignatureMusic';

const sampleOnlineTrack: OnlineMusicTrack = {
  id: 'incompetech-heartbreaking',
  title: 'Heartbreaking',
  subtitle: 'Melankolik Piyano',
  artist: 'Kevin MacLeod',
  filename: 'Heartbreaking.mp3',
  proxyUrl: '/api/audio-proxy?track=incompetech-heartbreaking',
  durationLabel: '3:02',
  category: 'piano',
  moodTags: 'melancholic, piano',
  instruments: 'Piyano',
  license: 'CC-BY 4.0',
};

const sampleJamendoTrack: JamendoTrack = {
  id: 'jamendo-998877',
  source: 'jamendo',
  jamendoId: '998877',
  title: 'Nocturne in Ash',
  subtitle: 'Yavaş · classical · melancholic',
  artist: 'Sora',
  filename: 'jamendo-998877.mp3',
  proxyUrl: '/api/audio-proxy?jamendo=998877',
  durationLabel: '2:45',
  category: 'synth',
  moodTags: 'melancholic',
  instruments: 'cello',
  license: 'CC BY 4.0',
  licenseInfo: {
    label: 'CC BY 4.0',
    url: 'https://creativecommons.org/licenses/by/4.0/',
    commercialOk: true,
    derivativesOk: true,
    shareAlike: false,
  },
  shareUrl: 'https://www.jamendo.com/track/998877',
  imageUrl: '',
  attribution: 'Müzik: "Nocturne in Ash" — Sora (CC BY 4.0)',
};

test('pinning and clearing per-topic signature music works for Jamendo, Online, and Synth', () => {
  let store = createEmptyTopicSignatureMusicStore();
  assert.equal(store.autoApplyOnTopicChange, true);

  const stoicEntry = buildSignatureEntryFromTrack({
    topic: 'stoacilik',
    track: sampleJamendoTrack,
    clipStartSec: 42,
  });
  store = setSignatureMusicForTopic(store, stoicEntry);
  assert.equal(isTrackPinnedForTopic(store, 'stoacilik', 'jamendo-998877'), true);
  assert.equal(isTrackPinnedForTopic(store, 'filozof', 'jamendo-998877'), false);
  assert.equal(store.byTopic.stoacilik?.source, 'jamendo');
  assert.equal(store.byTopic.stoacilik?.clipStartSec, 42);

  const filozofEntry = buildSignatureEntryFromTrack({
    topic: 'filozof',
    track: sampleOnlineTrack,
  });
  store = setSignatureMusicForTopic(store, filozofEntry);
  assert.equal(store.byTopic.filozof?.source, 'online');

  const varolusEntry = buildSignatureEntryFromSynth({
    topic: 'varolus',
    genre: 'darkwave',
    label: 'Jakuzi Darkwave',
    artistOrStyle: 'Analog Synth',
  });
  store = setSignatureMusicForTopic(store, varolusEntry);
  assert.equal(store.byTopic.varolus?.source, 'synth');
  assert.equal(store.byTopic.varolus?.genre, 'darkwave');

  store = clearSignatureMusicForTopic(store, 'stoacilik');
  assert.equal(store.byTopic.stoacilik, undefined);
  assert.equal(isTrackPinnedForTopic(store, 'stoacilik', 'jamendo-998877'), false);
  assert.ok(store.byTopic.filozof);
});

test('parseTopicSignatureMusicStore drops invalid topics, untrusted URLs, and malformed entries', () => {
  const parsed = parseTopicSignatureMusicStore({
    version: 1,
    autoApplyOnTopicChange: false,
    byTopic: {
      stoacilik: {
        topic: 'stoacilik',
        source: 'jamendo',
        savedAt: '2026-12-12T00:00:00.000Z',
        label: 'Nocturne in Ash',
        artistOrStyle: 'Sora',
        track: sampleJamendoTrack,
        clipStartSec: 15,
      },
      invalid_topic: {
        topic: 'invalid_topic',
        source: 'synth',
        label: 'Bad Topic',
        genre: 'darkwave',
      },
      filozof: {
        topic: 'filozof',
        source: 'online',
        label: 'Evil URL',
        track: {...sampleOnlineTrack, proxyUrl: 'https://evil.example/audio.mp3'},
      },
      aile: {
        topic: 'aile',
        source: 'synth',
        label: 'Missing Genre',
      },
    },
  });

  assert.equal(parsed.autoApplyOnTopicChange, false);
  assert.deepEqual(Object.keys(parsed.byTopic), ['stoacilik']);
  assert.equal(parsed.byTopic.stoacilik?.clipStartSec, 15);
  assert.deepEqual(parseTopicSignatureMusicStore(null), createEmptyTopicSignatureMusicStore());
});
