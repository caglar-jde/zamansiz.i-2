import crypto from 'crypto';
import express from 'express';

// Single-password gate for the hosted site. Active only when SITE_PASSWORD is set,
// so local development (no SITE_PASSWORD) is unchanged.

const COOKIE_NAME = 'zamansiz_gate';
const COOKIE_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;
const MAX_FAILURES = 10;
const FAILURE_WINDOW_MS = 15 * 60 * 1000;

// Paths that must stay reachable without the password:
// - the login page itself
// - PWA manifest and icons: browsers fetch the manifest without cookies
const PUBLIC_PATH_PREFIXES: string[] = [];
const PUBLIC_EXACT_PATHS = new Set([
  '/manifest.webmanifest',
  '/sw.js',
  '/dev-sw.js',
  '/registerSW.js',
  '/icon.svg',
  '/favicon.ico',
  '/apple-touch-icon.png',
  '/pwa-192x192.png',
  '/pwa-512x512.png',
  '/pwa-maskable-512x512.png',
]);
const WORKBOX_SCRIPT_RE = /^\/workbox-[a-zA-Z0-9_-]+\.js$/;

function isScriptAssetRequest(req: express.Request): boolean {
  const dest = (req.get('sec-fetch-dest') ?? '').toLowerCase();
  if (dest === 'script' || dest === 'worker' || dest === 'sharedworker') {
    return true;
  }
  if (dest === 'document' || dest === 'iframe') {
    return false;
  }
  return (
    req.path.startsWith('/@vite/') ||
    req.path.startsWith('/@react-refresh') ||
    /\.(?:m?js|tsx?)$/i.test(req.path)
  );
}

// Sent with the gate's 401 so the frontend can tell it apart from other 401s
// (e.g. Instagram auth) and send the user to /login.
export const GATE_HEADER = 'X-Zamansiz-Gate';

function gateToken(password: string): string {
  return crypto.createHmac('sha256', password).update('zamansiz-gate-v1').digest('hex');
}

function safeEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  return ab.length === bb.length && crypto.timingSafeEqual(ab, bb);
}

function safeNextPath(raw: unknown): string {
  const next = typeof raw === 'string' ? raw : '';
  return next.startsWith('/') && !next.startsWith('//') && !next.startsWith('/\\') ? next : '/';
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

const GATE_CHECK_PARAM = '_gc';

function isHttpsRequest(req: express.Request): boolean {
  if (req.secure) return true;
  const forwarded = req.get('x-forwarded-proto');
  if (forwarded && forwarded.split(',')[0]?.trim().toLowerCase() === 'https') {
    return true;
  }
  const appUrl = process.env.APP_URL ?? process.env.RENDER_EXTERNAL_URL ?? '';
  if (appUrl.startsWith('https://')) {
    return true;
  }
  return process.env.NODE_ENV === 'production';
}

function gateCookieOptions(req: express.Request): express.CookieOptions {
  const https = isHttpsRequest(req);
  return {
    httpOnly: true,
    sameSite: https ? 'none' : 'lax',
    secure: https,
    ...(https ? {partitioned: true} : {}),
    maxAge: COOKIE_MAX_AGE_MS,
    path: '/',
  };
}

function getAllowedOriginHosts(req: express.Request): Set<string> {
  const hosts = new Set<string>();
  const forwarded = req.get('x-forwarded-host');
  if (forwarded) {
    const first = forwarded.split(',')[0]?.trim().toLowerCase();
    if (first) hosts.add(first);
  }
  const host = req.get('host')?.trim().toLowerCase();
  if (host) hosts.add(host);
  for (const envUrl of [process.env.APP_URL, process.env.RENDER_EXTERNAL_URL]) {
    if (!envUrl) continue;
    try {
      hosts.add(new URL(envUrl).host.toLowerCase());
    } catch {
      // ignore malformed env URL
    }
  }
  return hosts;
}

function isSameOriginMutation(req: express.Request): boolean {
  const method = req.method.toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
    return true;
  }
  if (req.get('x-requested-with')) {
    return true;
  }
  const allowedHosts = getAllowedOriginHosts(req);
  const origin = req.get('origin');
  if (origin) {
    try {
      return allowedHosts.has(new URL(origin).host.toLowerCase());
    } catch {
      return false;
    }
  }
  const referer = req.get('referer');
  if (referer) {
    try {
      return allowedHosts.has(new URL(referer).host.toLowerCase());
    } catch {
      return false;
    }
  }
  return true;
}

function withGateCheckParam(nextPath: string): string {
  const url = new URL(nextPath, 'http://localhost');
  url.searchParams.set(GATE_CHECK_PARAM, '1');
  return `${url.pathname}${url.search}`;
}

function stripGateCheckParam(rawUrl: string): {cleanUrl: string; hadGateCheck: boolean} {
  const url = new URL(safeNextPath(rawUrl), 'http://localhost');
  const hadGateCheck = url.searchParams.has(GATE_CHECK_PARAM);
  url.searchParams.delete(GATE_CHECK_PARAM);
  return {
    cleanUrl: `${url.pathname}${url.search}`,
    hadGateCheck,
  };
}

function loginPage(
  nextPath: string,
  options?: {error?: string; cookieBlocked?: boolean},
): string {
  const error = options?.error;
  const cookieBlocked = Boolean(options?.cookieBlocked);
  const newTabHref = `/login?next=${encodeURIComponent(nextPath)}`;
  return `<!DOCTYPE html>
<html lang="tr">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>Zamansız'ı — Giriş</title>
<style>
  * { box-sizing: border-box; }
  body { margin: 0; min-height: 100vh; display: grid; place-items: center;
    background: #f6f1e9; color: #1c1917; font-family: system-ui, -apple-system, "Segoe UI", sans-serif; }
  form { width: min(360px, 90vw); background: #fffdf9; border: 1px solid #e7dfd2;
    border-radius: 16px; padding: 32px 28px; box-shadow: 0 8px 30px rgba(60, 40, 20, 0.06); }
  h1 { margin: 0 0 4px; font-family: Georgia, "Times New Roman", serif; font-size: 28px; }
  p { margin: 0 0 20px; color: #78716c; font-size: 14px; }
  label { display: block; font-size: 13px; font-weight: 600; margin-bottom: 6px; }
  input { width: 100%; padding: 11px 12px; border: 1px solid #d6cdbf; border-radius: 10px;
    font-size: 15px; background: #faf7f2; }
  input:focus { outline: 2px solid #b08a4a; outline-offset: 1px; }
  button { width: 100%; margin-top: 16px; padding: 11px; border: 0; border-radius: 10px;
    background: #1c1917; color: #fff; font-size: 15px; font-weight: 600; cursor: pointer; }
  .err { color: #b42318; font-size: 13px; margin-top: 10px; line-height: 1.45; }
  .alt { display: block; width: 100%; margin-top: 12px; padding: 10px; border: 1px solid #d6cdbf;
    border-radius: 10px; text-align: center; text-decoration: none; color: #1c1917;
    background: #faf7f2; font-size: 14px; font-weight: 600; }
</style>
</head>
<body>
<form method="post" action="/login">
  <h1>Zamansız'ı</h1>
  <p>Video stüdyosuna girmek için şifreyi yaz.</p>
  <input type="hidden" name="next" value="${escapeHtml(nextPath)}" />
  <label for="password">Şifre</label>
  <input id="password" name="password" type="password" autocomplete="current-password" autofocus required />
  <button type="submit">Giriş yap</button>
  ${error ? `<div class="err">${escapeHtml(error)}</div>` : ''}
  ${
    cookieBlocked
      ? `<div class="err">Tarayıcın bu gömülü pencerede oturum çerezini engelledi. Uygulamayı yeni sekmede açarak giriş yapabilirsin.</div>
  <a class="alt" href="${escapeHtml(newTabHref)}" target="_blank" rel="noopener noreferrer">Yeni sekmede aç</a>`
      : ''
  }
</form>
</body>
</html>`;
}

export function registerPasswordGate(app: express.Express): void {
  const password = process.env.SITE_PASSWORD ?? '';
  if (!password.trim()) {
    return;
  }

  const expected = gateToken(password);
  const failures = new Map<string, {count: number; firstAt: number}>();

  const isLocked = (ip: string): boolean => {
    const entry = failures.get(ip);
    if (!entry) return false;
    if (Date.now() - entry.firstAt > FAILURE_WINDOW_MS) {
      failures.delete(ip);
      return false;
    }
    return entry.count >= MAX_FAILURES;
  };

  const recordFailure = (ip: string): void => {
    const entry = failures.get(ip);
    if (!entry || Date.now() - entry.firstAt > FAILURE_WINDOW_MS) {
      failures.set(ip, {count: 1, firstAt: Date.now()});
    } else {
      entry.count += 1;
    }
  };

  app.get('/login', (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.type('html').send(
      loginPage(safeNextPath(req.query['next']), {
        cookieBlocked: req.query['cookie_blocked'] === '1',
      }),
    );
  });

  app.post('/login', express.urlencoded({extended: false, limit: '4kb'}), (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const ip = req.ip ?? 'unknown';
    const nextPath = safeNextPath(req.body?.next);
    if (!isSameOriginMutation(req)) {
      res.status(403).type('html').send(loginPage(nextPath, {error: 'Geçersiz istek kaynağı.'}));
      return;
    }
    if (isLocked(ip)) {
      res
        .status(429)
        .type('html')
        .send(loginPage(nextPath, {error: 'Çok fazla hatalı deneme. 15 dakika sonra tekrar dene.'}));
      return;
    }
    const given = typeof req.body?.password === 'string' ? req.body.password : '';
    if (!safeEqual(gateToken(given), expected)) {
      recordFailure(ip);
      res.status(401).type('html').send(loginPage(nextPath, {error: 'Şifre yanlış.'}));
      return;
    }
    failures.delete(ip);
    res.cookie(COOKIE_NAME, expected, gateCookieOptions(req));
    res.redirect(303, withGateCheckParam(nextPath));
  });

  app.get('/logout', (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const opts = gateCookieOptions(req);
    res.clearCookie(COOKIE_NAME, {
      httpOnly: opts.httpOnly,
      sameSite: opts.sameSite,
      secure: opts.secure,
      ...(opts.partitioned ? {partitioned: true} : {}),
      path: '/',
    });
    res.clearCookie(COOKIE_NAME, {path: '/'});
    res.redirect(303, '/login');
  });

  app.use((req, res, next) => {
    if (
      PUBLIC_EXACT_PATHS.has(req.path) ||
      WORKBOX_SCRIPT_RE.test(req.path) ||
      PUBLIC_PATH_PREFIXES.some((prefix) => req.path.startsWith(prefix))
    ) {
      next();
      return;
    }
    const cookie = req.cookies?.[COOKIE_NAME];
    const {cleanUrl, hadGateCheck} = stripGateCheckParam(req.originalUrl);
    if (typeof cookie === 'string' && safeEqual(cookie, expected)) {
      if (!isSameOriginMutation(req)) {
        res.status(403).json({error: 'Geçersiz istek kaynağı.'});
        return;
      }
      if (hadGateCheck && req.method.toUpperCase() === 'GET') {
        res.setHeader('Cache-Control', 'no-store');
        res.redirect(302, cleanUrl);
        return;
      }
      next();
      return;
    }
    if (req.path.startsWith('/api/')) {
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader(GATE_HEADER, 'login-required');
      res.status(401).json({error: 'Oturum süresi doldu. Sayfayı yenileyip şifreyle tekrar giriş yap.'});
      return;
    }
    if (isScriptAssetRequest(req)) {
      // A cached HTML shell (e.g. from a PWA service worker) may still request
      // JS modules while unauthenticated. Returning HTML via 302 triggers a
      // MIME error and leaves a blank white screen; return a JS redirect instead.
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader(GATE_HEADER, 'login-required');
      res
        .status(200)
        .type('application/javascript; charset=utf-8')
        .send(
          "if (typeof window !== 'undefined' && window.location) { window.location.replace('/login?next=' + encodeURIComponent(window.location.pathname + window.location.search)); }\n",
        );
      return;
    }
    res.setHeader('Cache-Control', 'no-store');
    const loginUrl = hadGateCheck
      ? `/login?cookie_blocked=1&next=${encodeURIComponent(cleanUrl)}`
      : `/login?next=${encodeURIComponent(cleanUrl)}`;
    res.redirect(302, loginUrl);
  });
}
