import test from 'node:test';
import assert from 'node:assert/strict';
import {
  filterAndRankJamendoTracks,
  getJamendoMood,
  isValidJamendoId,
  normalizeJamendoTrack,
  parseCcLicense,
  JAMENDO_THEME_TAGS,
  RECOMMENDED_JAMENDO_MOOD,
  resolveJamendoSpeedParam,
  resolveJamendoTags,
} from './jamendo';

const base = {
  id: '1848357',
  name: 'Gece Treni',
  duration: 212,
  artist_name: 'Soğuk Dalga',
  license_ccurl: 'http://creativecommons.org/licenses/by/4.0/',
  audio: 'https://prod-1.storage.jamendo.com/?trackid=1848357&format=mp32',
  audiodownload_allowed: true,
  shareurl: 'https://www.jamendo.com/track/1848357',
  musicinfo: {
    speed: 'low',
    vocalinstrumental: 'instrumental',
    tags: {genres: ['darkwave'], instruments: ['synthesizer'], vartags: ['dark', 'melancholic']},
  },
};

test('parseCcLicense reads label and permissions', () => {
  assert.deepEqual(parseCcLicense('http://creativecommons.org/licenses/by-nc-sa/3.0/'), {
    label: 'CC BY-NC-SA 3.0',
    url: 'https://creativecommons.org/licenses/by-nc-sa/3.0/',
    commercialOk: false,
    derivativesOk: true,
    shareAlike: true,
  });
  assert.equal(parseCcLicense('http://creativecommons.org/licenses/by-nd/4.0/')?.derivativesOk, false);
  assert.equal(parseCcLicense('https://example.com/license'), null);
  assert.equal(parseCcLicense(undefined), null);
});

test('a CC BY track becomes a proxied app track with a credit line', () => {
  const t = normalizeJamendoTrack(base, {allowNonCommercial: false});
  assert.ok(t);
  assert.equal(t.id, 'jamendo-1848357');
  assert.equal(t.proxyUrl, '/api/audio-proxy?jamendo=1848357');
  assert.equal(t.durationLabel, '3:32');
  assert.equal(t.license, 'CC BY 4.0');
  assert.equal(t.speedLabel, 'Yavaş');
  assert.match(t.attribution, /Gece Treni.*Soğuk Dalga.*CC BY 4\.0/);
});

test('tracks that may not go under a video are dropped', () => {
  const nd = {...base, license_ccurl: 'http://creativecommons.org/licenses/by-nc-nd/3.0/'};
  assert.equal(normalizeJamendoTrack(nd, {allowNonCommercial: true}), null);
  const noDownload = {...base, audiodownload_allowed: false};
  assert.equal(normalizeJamendoTrack(noDownload, {allowNonCommercial: true}), null);
  const cover = {...base, name: 'A line in the sand (Linkin Park cover)'};
  assert.equal(normalizeJamendoTrack(cover, {allowNonCommercial: true}), null);
  const badId = {...base, id: '12; rm -rf'};
  assert.equal(normalizeJamendoTrack(badId, {allowNonCommercial: true}), null);
});

test('non-commercial tracks only when allowed', () => {
  const nc = {...base, license_ccurl: 'http://creativecommons.org/licenses/by-nc/4.0/'};
  assert.equal(normalizeJamendoTrack(nc, {allowNonCommercial: false}), null);
  assert.equal(normalizeJamendoTrack(nc, {allowNonCommercial: true})?.licenseInfo.commercialOk, false);
});

test('ids, moods, and speed params are validated', () => {
  assert.equal(isValidJamendoId('123456'), true);
  assert.equal(isValidJamendoId('../etc'), false);
  assert.equal(getJamendoMood('strings').id, 'strings');
  assert.equal(getJamendoMood('yok').id, 'piano');
  assert.equal(resolveJamendoSpeedParam(RECOMMENDED_JAMENDO_MOOD), 'verylow+low+medium');
  assert.equal(resolveJamendoSpeedParam('dark_ambient'), 'verylow+low');
});

test('Önerilen follows the video theme; genre chips keep their own tags', () => {
  assert.deepEqual(resolveJamendoTags(RECOMMENDED_JAMENDO_MOOD, 'stoacilik'), JAMENDO_THEME_TAGS.stoacilik);
  assert.deepEqual(resolveJamendoTags(RECOMMENDED_JAMENDO_MOOD, 'bilinmeyen'), JAMENDO_THEME_TAGS.hayat_dersi);
  assert.deepEqual(resolveJamendoTags('strings', 'stoacilik'), ['cello', 'strings', 'classical', 'emotional']);
  assert.equal(Object.keys(JAMENDO_THEME_TAGS).length, 12);
});

test('filterAndRankJamendoTracks drops off-concept genres, fast tracks, and vocals, and ranks topic fits highest', () => {
  const stoicCello = {
    ...base,
    id: '2001',
    name: 'Meditations in Stone',
    musicinfo: {
      speed: 'low',
      vocalinstrumental: 'instrumental',
      tags: {genres: ['classical'], instruments: ['cello', 'strings'], vartags: ['minimal', 'calm']},
    },
  };
  const softPiano = {
    ...base,
    id: '2002',
    name: 'Quiet Rain',
    musicinfo: {
      speed: 'medium',
      vocalinstrumental: 'instrumental',
      tags: {genres: ['ambient'], instruments: ['piano'], vartags: ['melancholic']},
    },
  };
  const metalTrack = {
    ...base,
    id: '2003',
    name: 'Iron Thunder',
    musicinfo: {
      speed: 'low',
      vocalinstrumental: 'instrumental',
      tags: {genres: ['metal', 'classical'], instruments: ['cello'], vartags: ['aggressive']},
    },
  };
  const fastTrack = {
    ...base,
    id: '2004',
    name: 'Running Piano',
    musicinfo: {
      speed: 'high',
      vocalinstrumental: 'instrumental',
      tags: {genres: ['classical'], instruments: ['piano'], vartags: ['calm']},
    },
  };
  const vocalTrack = {
    ...base,
    id: '2005',
    name: 'Midnight Voice',
    musicinfo: {
      speed: 'low',
      vocalinstrumental: 'vocal',
      tags: {genres: ['classical'], instruments: ['cello'], vartags: ['melancholic']},
    },
  };
  const partyTitle = {
    ...base,
    id: '2006',
    name: 'Happy Corporate Party',
    musicinfo: {
      speed: 'low',
      vocalinstrumental: 'instrumental',
      tags: {genres: ['classical'], instruments: ['piano'], vartags: ['calm']},
    },
  };

  const results = filterAndRankJamendoTracks(
    [softPiano, metalTrack, fastTrack, vocalTrack, partyTitle, stoicCello],
    {
      allowNonCommercial: false,
      instrumentalOnly: true,
      targetTags: JAMENDO_THEME_TAGS.stoacilik,
      isCustomQuery: false,
    },
  );

  assert.deepEqual(
    results.map((r) => r.jamendoId),
    ['2001', '2002'],
  );
});
