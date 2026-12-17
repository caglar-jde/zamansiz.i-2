import test from 'node:test';
import assert from 'node:assert/strict';
import {
  YouTubeInsufficientScopeError,
  YouTubeUnauthorizedError,
  buildDefaultYouTubeShortsTitle,
  buildYouTubeShortsMetadata,
  mapYouTubeApiError,
} from './youtubeShortsUpload';

test('buildDefaultYouTubeShortsTitle appends #Shorts and enforces 100-char YouTube limit', () => {
  assert.equal(
    buildDefaultYouTubeShortsTitle('Sessiz Çürüme'),
    'Sessiz Çürüme #Shorts',
  );
  assert.equal(
    buildDefaultYouTubeShortsTitle('Zaten etiketli #shorts'),
    'Zaten etiketli #shorts',
  );
  const longTitle = 'A'.repeat(130);
  const formatted = buildDefaultYouTubeShortsTitle(longTitle);
  assert.ok(formatted.length <= 100);
  assert.ok(formatted.endsWith('#Shorts'));
});

test('buildYouTubeShortsMetadata enforces #Shorts tag, deduplicates tags, and forces private for future publishAt', () => {
  const futureIso = new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString();
  const payload = buildYouTubeShortsMetadata({
    title: 'Nietzsche ve Acı #Shorts',
    description: 'Her acı seni güçlendirmez.\n\n#nietzsche #felsefe',
    hashtags: ['#nietzsche', '#psikoloji'],
    privacyStatus: 'public',
    publishAtIso: futureIso,
    madeForKids: false,
    language: 'tr',
  });

  assert.equal(payload.snippet.categoryId, '27');
  assert.equal(payload.snippet.defaultLanguage, 'tr');
  assert.ok(payload.snippet.description.includes('#Shorts'));
  assert.ok(payload.snippet.tags.includes('Shorts'));
  assert.ok(payload.snippet.tags.includes('nietzsche'));
  assert.ok(payload.snippet.tags.includes('psikoloji'));
  assert.equal(
    payload.snippet.tags.filter((t) => t.toLowerCase() === 'nietzsche').length,
    1,
  );
  // Scheduled publish requires private status per YouTube Data API v3 spec
  assert.equal(payload.status.privacyStatus, 'private');
  assert.ok(payload.status.publishAt);
  assert.equal(payload.status.selfDeclaredMadeForKids, false);
});

test('mapYouTubeApiError distinguishes expired token, missing scope, and disabled API cleanly', () => {
  assert.ok(mapYouTubeApiError(401, null) instanceof YouTubeUnauthorizedError);
  assert.ok(
    mapYouTubeApiError(403, {
      error: {
        message: 'Request had insufficient authentication scopes.',
        errors: [{reason: 'insufficientPermissions'}],
      },
    }) instanceof YouTubeInsufficientScopeError,
  );
  const apiDisabled = mapYouTubeApiError(403, {
    error: {
      message: 'YouTube Data API v3 has not been used in project before or it is disabled.',
      errors: [{reason: 'accessNotConfigured'}],
    },
  });
  assert.ok(apiDisabled.message.includes('YouTube Data API v3'));
});
