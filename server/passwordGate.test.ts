import assert from 'node:assert/strict';
import http from 'node:http';
import test from 'node:test';
import cookieParser from 'cookie-parser';
import express from 'express';
import {registerPasswordGate} from './passwordGate.ts';

async function withGateServer(
  envOverrides: Record<string, string | undefined>,
  fn: (baseUrl: string) => Promise<void>,
): Promise<void> {
  const prev: Record<string, string | undefined> = {};
  for (const [k, v] of Object.entries(envOverrides)) {
    prev[k] = process.env[k];
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }

  const app = express();
  app.set('trust proxy', 1);
  app.use(cookieParser());
  registerPasswordGate(app);
  app.get('/', (_req, res) => res.type('text').send('ok-home'));
  app.post('/api/action', (_req, res) => res.json({ok: true}));

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const {port} = server.address() as {port: number};
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    await fn(baseUrl);
  } finally {
    server.close();
    for (const [k, v] of Object.entries(prev)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  }
}

test('HTTPS login sets SameSite=None; Secure; Partitioned cookie for cross-site iframes', async () => {
  await withGateServer(
    {
      SITE_PASSWORD: 'test-secret-password',
      NODE_ENV: 'development',
      APP_URL: 'https://ais-dev-example.run.app',
    },
    async (baseUrl) => {
      // Unauthenticated GET / redirects to /login with no-store
      const r0 = await fetch(`${baseUrl}/`, {redirect: 'manual'});
      assert.equal(r0.status, 302);
      assert.equal(r0.headers.get('location'), '/login?next=%2F');
      assert.equal(r0.headers.get('cache-control'), 'no-store');

      // Valid POST /login over HTTPS sets HttpOnly; Secure; Partitioned; SameSite=None
      const loginRes = await fetch(`${baseUrl}/login`, {
        method: 'POST',
        redirect: 'manual',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          'X-Forwarded-Proto': 'https',
          'X-Forwarded-Host': 'ais-dev-example.run.app',
          Origin: 'https://ais-dev-example.run.app',
        },
        body: 'password=test-secret-password&next=%2F',
      });
      assert.equal(loginRes.status, 303);
      assert.equal(loginRes.headers.get('location'), '/?_gc=1');
      const setCookie = loginRes.headers.get('set-cookie') ?? '';
      assert.match(setCookie, /zamansiz_gate=/);
      assert.match(setCookie, /HttpOnly/i);
      assert.match(setCookie, /Secure/i);
      assert.match(setCookie, /SameSite=None/i);
      assert.match(setCookie, /Partitioned/i);

      const cookiePair = setCookie.split(';')[0];

      // Following redirect WITH cookie strips _gc and reaches protected route
      const step2 = await fetch(`${baseUrl}/?_gc=1`, {
        redirect: 'manual',
        headers: {Cookie: cookiePair},
      });
      assert.equal(step2.status, 302);
      assert.equal(step2.headers.get('location'), '/');

      const home = await fetch(`${baseUrl}/`, {
        redirect: 'manual',
        headers: {Cookie: cookiePair},
      });
      assert.equal(home.status, 200);
      assert.equal(await home.text(), 'ok-home');

      // Following redirect WITHOUT cookie detects blocked iframe cookie
      const blocked = await fetch(`${baseUrl}/?_gc=1`, {redirect: 'manual'});
      assert.equal(blocked.status, 302);
      assert.equal(blocked.headers.get('location'), '/login?cookie_blocked=1&next=%2F');

      // Cross-origin POST with valid cookie is rejected
      const csrf = await fetch(`${baseUrl}/api/action`, {
        method: 'POST',
        headers: {
          Cookie: cookiePair,
          Origin: 'https://evil.example',
        },
      });
      assert.equal(csrf.status, 403);

      // Same-origin POST with valid cookie succeeds
      const sameOrigin = await fetch(`${baseUrl}/api/action`, {
        method: 'POST',
        headers: {
          Cookie: cookiePair,
          Origin: 'https://ais-dev-example.run.app',
        },
      });
      assert.equal(sameOrigin.status, 200);
    },
  );
});

test('Plain HTTP localhost login sets SameSite=Lax without Secure', async () => {
  await withGateServer(
    {
      SITE_PASSWORD: 'local-password',
      NODE_ENV: 'development',
      APP_URL: undefined,
      RENDER_EXTERNAL_URL: undefined,
    },
    async (baseUrl) => {
      const loginRes = await fetch(`${baseUrl}/login`, {
        method: 'POST',
        redirect: 'manual',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          Origin: baseUrl,
        },
        body: 'password=local-password&next=%2F',
      });
      assert.equal(loginRes.status, 303);
      const setCookie = loginRes.headers.get('set-cookie') ?? '';
      assert.match(setCookie, /SameSite=Lax/i);
      assert.doesNotMatch(setCookie, /;\s*Secure/i);
    },
  );
});

test('Unauthenticated script requests return JS login redirect and SW assets pass through', async () => {
  await withGateServer(
    {
      SITE_PASSWORD: 'test-secret-password',
      NODE_ENV: 'development',
    },
    async (baseUrl) => {
      const scriptRes = await fetch(`${baseUrl}/src/main.tsx`, {
        redirect: 'manual',
        headers: {'Sec-Fetch-Dest': 'script'},
      });
      assert.equal(scriptRes.status, 200);
      assert.match(scriptRes.headers.get('content-type') ?? '', /javascript/i);
      assert.equal(scriptRes.headers.get('x-zamansiz-gate'), 'login-required');
      assert.match(await scriptRes.text(), /window\.location\.replace\('\/login\?next='/);

      // Service worker files are not redirected to HTML /login
      for (const swPath of ['/sw.js', '/dev-sw.js', '/registerSW.js', '/workbox-afac4cd2.js']) {
        const swRes = await fetch(`${baseUrl}${swPath}`, {redirect: 'manual'});
        assert.notEqual(swRes.status, 302, `${swPath} should not redirect to /login`);
      }
    },
  );
});
