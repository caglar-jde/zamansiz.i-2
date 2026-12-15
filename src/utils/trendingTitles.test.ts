import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CONTENT_MAIN_TOPICS,
  DEFAULT_MAIN_TOPIC,
  MAIN_TOPICS,
  formatConciseTrendSummary,
  getCuratedStoryTopics,
  getMainTopic,
  isContentMainTopicId,
  isMainTopicId,
  normalizeStoryKey,
} from './trendingTitles';

const THEMES = new Set([
  "hayat_dersi", "filozof", "psikoloji", "iliskiler", "stoacilik", "varolus",
  "sosyal_deneyler", "yalnizlik", "aile", "japon", "dogu", "tarih",
]);

test('every main topic has a unique id, a valid visual theme and prompt focus', () => {
  const ids = MAIN_TOPICS.map((m) => m.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const m of MAIN_TOPICS) {
    assert.ok(THEMES.has(m.theme), `${m.id} theme`);
    assert.ok(m.labelTr && m.labelEn && m.hintTr && m.promptFocus, `${m.id} texts`);
  }
  assert.ok(isMainTopicId(DEFAULT_MAIN_TOPIC));
});

test('isMainTopicId rejects unknown values and old category filters', () => {
  assert.equal(isMainTopicId('felsefe'), true);
  assert.equal(isMainTopicId('all'), false);
  assert.equal(isMainTopicId('filozof'), false);
  assert.equal(isMainTopicId(undefined), false);
  assert.equal(getMainTopic('bilinmeyen' as never).id, DEFAULT_MAIN_TOPIC);
});

test('"Popüler" comes first, is the default and is the only mixed main topic', () => {
  assert.equal(MAIN_TOPICS[0].id, 'populer');
  assert.equal(DEFAULT_MAIN_TOPIC, 'populer');
  assert.deepEqual(
    MAIN_TOPICS.filter((m) => m.mixed).map((m) => m.id),
    ['populer'],
  );
  assert.equal(isContentMainTopicId('populer'), false);
  assert.equal(isContentMainTopicId('stoacilik'), true);
});

test('curated popular picks come from several real main topics, each with its own theme', () => {
  const picks = getCuratedStoryTopics({mainTopic: 'populer', languageMode: 'tr'});
  assert.ok(picks.length >= 4 && picks.length <= 6);
  assert.ok(new Set(picks.map((p) => p.mainTopic)).size >= 4);
  for (const p of picks) {
    assert.ok(isContentMainTopicId(p.mainTopic));
    assert.equal(p.category, getMainTopic(p.mainTopic).theme);
  }
  assert.equal(new Set(picks.map((p) => p.id)).size, picks.length);
  const en = getCuratedStoryTopics({mainTopic: 'populer', languageMode: 'en'});
  assert.ok(en.length > 0 && en.every((p) => isContentMainTopicId(p.mainTopic)));
});

test('curated Turkish stories exist for every main topic, carry only that main topic and its theme', () => {
  for (const m of CONTENT_MAIN_TOPICS) {
    const stories = getCuratedStoryTopics({mainTopic: m.id, languageMode: 'tr'});
    assert.ok(stories.length >= 4, `${m.id} has stories`);
    for (const s of stories) {
      assert.equal(s.mainTopic, m.id);
      assert.equal(s.category, m.theme);
      assert.ok(s.topic.length <= 70, `${s.topic} length`);
      assert.ok(s.trendReason.length <= 64, `${s.trendReason} summary length`);
    }
  }
});

test('curated stories are unique across all main topics', () => {
  const keys = CONTENT_MAIN_TOPICS.flatMap((m) =>
    getCuratedStoryTopics({mainTopic: m.id, languageMode: 'tr'}).map((s) =>
      normalizeStoryKey(s.topic),
    ),
  );
  assert.equal(new Set(keys).size, keys.length);
});

test('archived stories are left out', () => {
  const all = getCuratedStoryTopics({mainTopic: 'japon', languageMode: 'tr'});
  const excluded = new Set([normalizeStoryKey(all[0].topic)]);
  const filtered = getCuratedStoryTopics({
    mainTopic: 'japon',
    languageMode: 'tr',
    excludedTopicKeys: excluded,
  });
  assert.equal(filtered.length, all.length - 1);
  assert.ok(filtered.every((s) => s.topic !== all[0].topic));
});

test('English mode returns English seeds or nothing, never Turkish ones', () => {
  const en = getCuratedStoryTopics({mainTopic: 'japon', languageMode: 'en'});
  assert.ok(en.length > 0);
  assert.ok(en.every((s) => /^[\x20-\x7E]+$/.test(s.topic)));
  assert.deepEqual(getCuratedStoryTopics({mainTopic: 'tarih', languageMode: 'en'}), []);
});

test('formatConciseTrendSummary condenses verbose AI descriptions to one crisp line', () => {
  const short = formatConciseTrendSummary('Zihnin neden sürekli senaryo ürettiği.');
  assert.equal(short, 'Zihnin neden sürekli senaryo ürettiği.');

  const multiSentence = formatConciseTrendSummary(
    'Zihinsel yorgunluğun görünmeyen sebebi. Bu yüzden sosyal medyada çok kaydediliyor ve paylaşılıyor.',
  );
  assert.equal(multiSentence, 'Zihinsel yorgunluğun görünmeyen sebebi.');

  const veryLong = formatConciseTrendSummary(
    'Zihinsel yorgunluk yaşayan modern bireylerin sosyal medyada sıkça aradığı ve yüksek kaydetme alan bir aşırı düşünme hikâyesi',
    60,
  );
  assert.ok(veryLong.length <= 60);
  assert.ok(veryLong.endsWith('…'));
});
