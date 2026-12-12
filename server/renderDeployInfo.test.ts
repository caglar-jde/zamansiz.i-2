import assert from 'node:assert/strict';
import test from 'node:test';
import {fetchRenderDeployInfo} from './renderDeployInfo.ts';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {'Content-Type': 'application/json'},
  });
}

test('reads the service updatedAt and the live deploy from the Render API', async () => {
  const calls: Array<{url: string; auth: string | null}> = [];
  const fakeFetch = async (url: string, init?: RequestInit) => {
    calls.push({url, auth: new Headers(init?.headers).get('Authorization')});
    if (url.endsWith('/services/srv-abc')) {
      return jsonResponse({id: 'srv-abc', updatedAt: '2026-12-12T22:28:22.000Z'});
    }
    return jsonResponse([
      {deploy: {id: 'dep-2', status: 'build_in_progress', commit: {id: 'ffff000', message: 'wip'}}, cursor: 'a'},
      {
        deploy: {
          id: 'dep-1',
          status: 'live',
          finishedAt: '2026-12-12T22:28:20.000Z',
          commit: {id: '7f5c034c19de7d0306db', message: 'feat(music): topic music\n\nbody'},
        },
        cursor: 'b',
      },
    ]);
  };

  const info = await fetchRenderDeployInfo(
    {RENDER_SERVICE_ID: 'srv-abc', RENDER_API_KEY: 'rnd_test'},
    fakeFetch,
  );

  assert.equal(info.source, 'render');
  if (info.source !== 'render') return;
  assert.equal(info.updatedAt, '2026-12-12T22:28:22.000Z');
  assert.equal(info.deploy?.id, 'dep-1');
  assert.equal(info.deploy?.commit, '7f5c034');
  assert.equal(info.deploy?.commitMessage, 'feat(music): topic music');
  assert.ok(calls.every((c) => c.auth === 'Bearer rnd_test'));
  assert.ok(calls.some((c) => c.url === 'https://api.render.com/v1/services/srv-abc/deploys?limit=10'));
});

test('falls back to the live deploy finish time when the service has no updatedAt', async () => {
  const fakeFetch = async (url: string) =>
    url.includes('/deploys')
      ? jsonResponse([{deploy: {id: 'd', status: 'live', finishedAt: '2026-12-12T20:00:00Z', commit: {id: 'abc'}}}])
      : jsonResponse({id: 'srv-abc'});
  const info = await fetchRenderDeployInfo({RENDER_SERVICE_ID: 'srv-abc', RENDER_API_KEY: 'k'}, fakeFetch);
  assert.equal(info.source, 'render');
  if (info.source === 'render') assert.equal(info.updatedAt, '2026-12-12T20:00:00Z');
});

test('reports why the Render date is unavailable instead of inventing one', async () => {
  const neverCalled = async () => {
    throw new Error('fetch should not be called');
  };
  const local = await fetchRenderDeployInfo({}, neverCalled);
  assert.equal(local.source, 'unavailable');
  if (local.source === 'unavailable') assert.equal(local.reason, 'not_on_render');

  const noKey = await fetchRenderDeployInfo({RENDER_SERVICE_ID: 'srv-abc'}, neverCalled);
  assert.equal(noKey.source, 'unavailable');
  if (noKey.source === 'unavailable') assert.equal(noKey.reason, 'missing_api_key');

  const badKey = await fetchRenderDeployInfo(
    {RENDER_SERVICE_ID: 'srv-abc', RENDER_API_KEY: 'wrong'},
    async () => jsonResponse({message: 'unauthorized'}, 401),
  );
  assert.equal(badKey.source, 'unavailable');
  if (badKey.source === 'unavailable') {
    assert.equal(badKey.reason, 'render_error');
    assert.match(badKey.message, /anahtarı geçersiz/);
  }
});
