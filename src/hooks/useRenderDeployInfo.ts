import {useEffect, useState} from 'react';

/** Shape of GET /api/deploy-info (server/renderDeployInfo.ts) */
export type DeployInfo =
  | {
      source: 'render';
      updatedAt: string;
      deploy: {
        id: string;
        status: string;
        finishedAt: string | null;
        commit: string;
        commitMessage: string;
      } | null;
      fetchedAt: string;
    }
  | {
      source: 'unavailable';
      reason: 'not_on_render' | 'missing_api_key' | 'render_error';
      message: string;
      fetchedAt: string;
    };

const REFRESH_MS = 5 * 60_000;

/** "13 Ara 2026 01:28" in Istanbul time ('' if the date is unusable) */
export function formatDeployTime(iso: string, withSeconds = false): string {
  const date = new Date(iso);
  if (!iso || Number.isNaN(date.getTime())) return '';
  return date.toLocaleString('tr-TR', {
    timeZone: 'Europe/Istanbul',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    ...(withSeconds ? {second: '2-digit'} : {}),
  });
}

/** Last-update info read live from Render through the app's own server */
export function useRenderDeployInfo(): DeployInfo | null {
  const [info, setInfo] = useState<DeployInfo | null>(null);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      try {
        const res = await fetch('/api/deploy-info', {cache: 'no-store'});
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = (await res.json()) as DeployInfo;
        if (!cancelled) setInfo(data);
      } catch (err) {
        if (!cancelled) {
          setInfo({
            source: 'unavailable',
            reason: 'render_error',
            message: `Render verisi alınamadı: ${err instanceof Error ? err.message : String(err)}`,
            fetchedAt: new Date().toISOString(),
          });
        }
      }
    };
    void load();
    const timer = window.setInterval(() => void load(), REFRESH_MS);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, []);

  return info;
}
