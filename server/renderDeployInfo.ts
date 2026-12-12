import type {Express} from 'express';

/**
 * "Son güncelleme" straight from Render: the service's last update time, the
 * same value the Render dashboard's service list shows, plus the live deploy.
 *
 * Needs on the Render service:
 *  - RENDER_API_KEY: an API key (Render > Account Settings > API Keys), added
 *    to the service's Environment as a secret.
 *  - RENDER_SERVICE_ID: set by Render on every service automatically
 *    (srv-...). Can be put in a local .env to test from a laptop.
 */

const RENDER_API_BASE = 'https://api.render.com/v1';
const SUCCESS_CACHE_MS = 60_000;
const ERROR_CACHE_MS = 20_000;
const REQUEST_TIMEOUT_MS = 6_000;

export type DeployInfoUnavailableReason =
  | 'not_on_render'
  | 'missing_api_key'
  | 'render_error';

export interface RenderDeployInfo {
  source: 'render';
  /** Service updatedAt: what the dashboard's service list shows */
  updatedAt: string;
  /** Latest live deploy (may be missing if Render returns none) */
  deploy: {
    id: string;
    status: string;
    finishedAt: string | null;
    commit: string;
    commitMessage: string;
  } | null;
  fetchedAt: string;
}

export interface UnavailableDeployInfo {
  source: 'unavailable';
  reason: DeployInfoUnavailableReason;
  message: string;
  fetchedAt: string;
}

export type DeployInfo = RenderDeployInfo | UnavailableDeployInfo;

type FetchLike = (url: string, init?: RequestInit) => Promise<Response>;

function unavailable(reason: DeployInfoUnavailableReason, message: string): UnavailableDeployInfo {
  return {source: 'unavailable', reason, message, fetchedAt: new Date().toISOString()};
}

function asString(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

/** Render list endpoints wrap each item as {deploy: {...}, cursor}; accept both shapes */
function pickDeploy(item: unknown): Record<string, unknown> | null {
  if (!item || typeof item !== 'object') return null;
  const wrapped = (item as {deploy?: unknown}).deploy;
  if (wrapped && typeof wrapped === 'object') return wrapped as Record<string, unknown>;
  return item as Record<string, unknown>;
}

export async function fetchRenderDeployInfo(
  env: NodeJS.ProcessEnv = process.env,
  fetchImpl: FetchLike = fetch,
): Promise<DeployInfo> {
  const serviceId = (env.RENDER_SERVICE_ID || '').trim();
  const apiKey = (env.RENDER_API_KEY || '').trim();

  if (!serviceId) {
    return unavailable(
      'not_on_render',
      'Bu sunucu Render üzerinde çalışmıyor (RENDER_SERVICE_ID yok).',
    );
  }
  if (!apiKey) {
    return unavailable(
      'missing_api_key',
      'Render tarihini okumak için sunucuda RENDER_API_KEY tanımlı olmalı.',
    );
  }

  const headers = {Accept: 'application/json', Authorization: `Bearer ${apiKey}`};
  const get = async (pathname: string): Promise<unknown> => {
    const res = await fetchImpl(`${RENDER_API_BASE}${pathname}`, {
      headers,
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    if (!res.ok) {
      throw new Error(
        res.status === 401 || res.status === 403
          ? 'Render API anahtarı geçersiz ya da bu servise erişimi yok.'
          : `Render API ${res.status} döndürdü.`,
      );
    }
    return res.json();
  };

  try {
    const id = encodeURIComponent(serviceId);
    const [service, deploys] = await Promise.all([
      get(`/services/${id}`),
      get(`/services/${id}/deploys?limit=10`),
    ]);

    const updatedAt = asString((service as {updatedAt?: unknown})?.updatedAt);
    const deployList = Array.isArray(deploys) ? deploys.map(pickDeploy).filter(Boolean) : [];
    const live =
      (deployList.find((d) => asString(d!.status) === 'live') as Record<string, unknown> | undefined) ??
      (deployList[0] as Record<string, unknown> | undefined);

    const deploy = live
      ? {
          id: asString(live.id),
          status: asString(live.status),
          finishedAt: asString(live.finishedAt) || null,
          commit: asString((live.commit as {id?: unknown} | undefined)?.id).slice(0, 7),
          commitMessage: asString((live.commit as {message?: unknown} | undefined)?.message)
            .split('\n')[0]
            .slice(0, 140),
        }
      : null;

    const when = updatedAt || deploy?.finishedAt || '';
    if (!when) {
      return unavailable('render_error', 'Render yanıtında güncelleme tarihi yok.');
    }
    return {source: 'render', updatedAt: when, deploy, fetchedAt: new Date().toISOString()};
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return unavailable('render_error', `Render verisi alınamadı: ${message}`);
  }
}

export function registerRenderDeployInfoRoute(
  app: Express,
  fetchImpl: FetchLike = fetch,
): void {
  let cached: {value: DeployInfo; expiresAt: number} | null = null;
  let inFlight: Promise<DeployInfo> | null = null;

  app.get('/api/deploy-info', async (_req, res) => {
    res.setHeader('Cache-Control', 'no-store, max-age=0');
    const now = Date.now();
    if (cached && cached.expiresAt > now) {
      res.json(cached.value);
      return;
    }
    inFlight ??= fetchRenderDeployInfo(process.env, fetchImpl).finally(() => {
      inFlight = null;
    });
    const value = await inFlight;
    cached = {
      value,
      expiresAt: now + (value.source === 'render' ? SUCCESS_CACHE_MS : ERROR_CACHE_MS),
    };
    res.json(value);
  });
}
