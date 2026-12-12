import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import express, {type Express} from 'express';
import {
  transcodeVideoBufferToInstagramMp4,
  unpackDeterministicAvBundle,
} from './mp4Transcoder.ts';

export function registerVideoExportRoutes(app: Express): void {
  // Studio WebM / Deterministic A+V Bundle -> High-Resolution MP4 Transcode
  const MP4_UPLOAD_DIR = path.resolve(os.tmpdir(), 'zamansiz-mp4-uploads');
  const MAX_MP4_UPLOAD_BYTES = 160 * 1024 * 1024;
  const MP4_UPLOAD_TTL_MS = 10 * 60 * 1000;
  const MAX_ACTIVE_MP4_UPLOADS = 12;

  interface ChunkedMp4UploadSession {
    uploadId: string;
    filePath: string;
    contentType: string;
    durationSec?: number;
    receivedBytes: number;
    expiresAt: number;
  }

  const chunkedMp4Uploads = new Map<string, ChunkedMp4UploadSession>();

  const removeChunkedMp4Upload = (uploadId: string): void => {
    const entry = chunkedMp4Uploads.get(uploadId);
    chunkedMp4Uploads.delete(uploadId);
    const candidatePath =
      entry?.filePath ?? path.resolve(MP4_UPLOAD_DIR, `${uploadId}.part`);
    if (candidatePath.startsWith(MP4_UPLOAD_DIR + path.sep)) {
      try {
        if (fs.existsSync(candidatePath)) fs.unlinkSync(candidatePath);
      } catch {
        // ignore cleanup error
      }
    }
  };

  const pruneChunkedMp4Uploads = (): void => {
    const now = Date.now();
    for (const [id, session] of chunkedMp4Uploads.entries()) {
      if (session.expiresAt <= now) {
        removeChunkedMp4Upload(id);
      }
    }
    while (chunkedMp4Uploads.size >= MAX_ACTIVE_MP4_UPLOADS) {
      const oldestId = chunkedMp4Uploads.keys().next().value;
      if (!oldestId) break;
      removeChunkedMp4Upload(oldestId);
    }
  };

  const transcodeRawPayloadToMp4 = async (
    rawBody: Buffer,
    contentType: string,
    headerDurationSec?: number,
  ): Promise<Buffer> => {
    const lowerType = contentType.toLowerCase();
    if (lowerType.includes('application/x-zamansiz-av')) {
      const bundle = unpackDeterministicAvBundle(rawBody);
      return transcodeVideoBufferToInstagramMp4({
        inputBuffer: bundle.videoBuffer,
        inputExt: bundle.meta.videoExt,
        audioBuffer: bundle.audioBuffer,
        durationSec: bundle.meta.durationSec ?? headerDurationSec,
      });
    }
    const inputExt = lowerType.includes('mp4') ? 'mp4' : 'webm';
    return transcodeVideoBufferToInstagramMp4({
      inputBuffer: rawBody,
      inputExt,
      durationSec: headerDurationSec,
    });
  };

  app.post('/api/export-mp4/init', (req, res) => {
    pruneChunkedMp4Uploads();
    const body = (req.body ?? {}) as {
      contentType?: string;
      totalBytes?: number;
      durationSec?: number;
    };
    const totalBytes = Number(body.totalBytes ?? 0);
    if (
      !Number.isFinite(totalBytes) ||
      totalBytes < 1024 ||
      totalBytes > MAX_MP4_UPLOAD_BYTES
    ) {
      res.status(400).json({error: 'Geçersiz veya limit üstü video boyutu.'});
      return;
    }
    const contentType = String(body.contentType ?? 'video/webm').trim() || 'video/webm';
    const rawDur = Number(body.durationSec ?? 0);
    const durationSec = Number.isFinite(rawDur) && rawDur > 0 ? rawDur : undefined;

    fs.mkdirSync(MP4_UPLOAD_DIR, {recursive: true});
    const uploadId = crypto.randomBytes(24).toString('hex');
    const filePath = path.resolve(MP4_UPLOAD_DIR, `${uploadId}.part`);
    if (!filePath.startsWith(MP4_UPLOAD_DIR + path.sep)) {
      res.status(500).json({error: 'Geçici yükleme dizini doğrulanamadı.'});
      return;
    }

    fs.writeFileSync(filePath, Buffer.alloc(0));
    chunkedMp4Uploads.set(uploadId, {
      uploadId,
      filePath,
      contentType,
      durationSec,
      receivedBytes: 0,
      expiresAt: Date.now() + MP4_UPLOAD_TTL_MS,
    });
    res.json({uploadId});
  });

  app.post(
    '/api/export-mp4/chunk/:uploadId',
    express.raw({
      type: ['application/octet-stream'],
      limit: '8mb',
    }),
    (req, res) => {
      const uploadId = String(req.params['uploadId'] ?? '');
      if (!/^[a-f0-9]{48}$/.test(uploadId)) {
        res.status(400).json({error: 'Geçersiz yükleme kimliği.'});
        return;
      }
      const session = chunkedMp4Uploads.get(uploadId);
      if (!session || session.expiresAt <= Date.now()) {
        removeChunkedMp4Upload(uploadId);
        res.status(404).json({error: 'Video yükleme oturumu bulunamadı veya süresi doldu.'});
        return;
      }
      const chunk = req.body;
      if (!Buffer.isBuffer(chunk) || chunk.length === 0) {
        res.status(400).json({error: 'Geçersiz video parçası.'});
        return;
      }
      if (session.receivedBytes + chunk.length > MAX_MP4_UPLOAD_BYTES) {
        removeChunkedMp4Upload(uploadId);
        res.status(413).json({error: 'Video boyutu izin verilen üst sınırı aşıyor.'});
        return;
      }
      try {
        fs.appendFileSync(session.filePath, chunk);
        session.receivedBytes += chunk.length;
        session.expiresAt = Date.now() + MP4_UPLOAD_TTL_MS;
        res.json({ok: true, receivedBytes: session.receivedBytes});
      } catch (err) {
        removeChunkedMp4Upload(uploadId);
        console.error('MP4 chunk write error:', err);
        res.status(500).json({error: 'Video parçası geçici diske yazılamadı.'});
      }
    },
  );

  app.post('/api/export-mp4/finalize/:uploadId', async (req, res) => {
    const uploadId = String(req.params['uploadId'] ?? '');
    if (!/^[a-f0-9]{48}$/.test(uploadId)) {
      res.status(400).json({error: 'Geçersiz yükleme kimliği.'});
      return;
    }
    const session = chunkedMp4Uploads.get(uploadId);
    if (!session || session.expiresAt <= Date.now()) {
      removeChunkedMp4Upload(uploadId);
      res.status(404).json({error: 'Video yükleme oturumu bulunamadı veya süresi doldu.'});
      return;
    }

    try {
      const rawBody = fs.readFileSync(session.filePath);
      if (rawBody.length < 1024) {
        res.status(400).json({error: 'Geçerli bir video verisi alınamadı.'});
        return;
      }
      const mp4Buffer = await transcodeRawPayloadToMp4(
        rawBody,
        session.contentType,
        session.durationSec,
      );
      res.setHeader('Content-Type', 'video/mp4');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Content-Length', String(mp4Buffer.length));
      res.send(mp4Buffer);
    } catch (err) {
      console.error('MP4 chunked export transcode error:', err);
      res.status(500).json({
        error:
          'Video yüksek çözünürlüklü MP4 formatına dönüştürülürken bir hata oluştu.',
      });
    } finally {
      removeChunkedMp4Upload(uploadId);
    }
  });

  // Ephemeral HTTP 206 Byte-Range Preview Endpoint (fixes iOS Safari/WKWebView blob: <video> failures)
  const PREVIEW_VIDEO_DIR = path.resolve(os.tmpdir(), 'zamansiz-preview-videos');
  const PREVIEW_VIDEO_TTL_MS = 15 * 60 * 1000;
  const MAX_PREVIEW_VIDEOS = 20;

  interface StagedPreviewVideo {
    filename: string;
    filePath: string;
    expiresAt: number;
  }

  const stagedPreviewVideos = new Map<string, StagedPreviewVideo>();

  const removeStagedPreviewVideo = (filename: string): void => {
    const entry = stagedPreviewVideos.get(filename);
    stagedPreviewVideos.delete(filename);
    const candidatePath =
      entry?.filePath ?? path.resolve(PREVIEW_VIDEO_DIR, filename);
    if (candidatePath.startsWith(PREVIEW_VIDEO_DIR + path.sep)) {
      try {
        if (fs.existsSync(candidatePath)) fs.unlinkSync(candidatePath);
      } catch {
        // ignore cleanup error
      }
    }
  };

  const pruneStagedPreviewVideos = (): void => {
    const now = Date.now();
    for (const [fn, entry] of stagedPreviewVideos.entries()) {
      if (entry.expiresAt <= now) {
        removeStagedPreviewVideo(fn);
      }
    }
    while (stagedPreviewVideos.size >= MAX_PREVIEW_VIDEOS) {
      const oldest = stagedPreviewVideos.keys().next().value;
      if (!oldest) break;
      removeStagedPreviewVideo(oldest);
    }
  };

  app.post('/api/preview-video/finalize/:uploadId', async (req, res) => {
    const uploadId = String(req.params['uploadId'] ?? '');
    if (!/^[a-f0-9]{48}$/.test(uploadId)) {
      res.status(400).json({error: 'Geçersiz yükleme kimliği.'});
      return;
    }
    const session = chunkedMp4Uploads.get(uploadId);
    if (!session || session.expiresAt <= Date.now()) {
      removeChunkedMp4Upload(uploadId);
      res.status(404).json({error: 'Video önizleme oturumu bulunamadı veya süresi doldu.'});
      return;
    }

    const forceNormalize = Boolean((req.body as {normalize?: boolean} | undefined)?.normalize);

    try {
      pruneStagedPreviewVideos();
      fs.mkdirSync(PREVIEW_VIDEO_DIR, {recursive: true});

      const rawBody = fs.readFileSync(session.filePath);
      if (rawBody.length < 1024) {
        res.status(400).json({error: 'Geçerli bir video verisi alınamadı.'});
        return;
      }

      const lowerType = session.contentType.toLowerCase();
      const needsTranscode =
        forceNormalize ||
        !lowerType.includes('mp4') ||
        lowerType.includes('webm');

      const finalBuffer = needsTranscode
        ? await transcodeVideoBufferToInstagramMp4({
            inputBuffer: rawBody,
            inputExt: lowerType.includes('webm') ? 'webm' : 'mp4',
            durationSec: session.durationSec,
            forceReencode: forceNormalize,
          })
        : rawBody;

      const filename = `${crypto.randomBytes(24).toString('hex')}.mp4`;
      const outPath = path.resolve(PREVIEW_VIDEO_DIR, filename);
      if (!outPath.startsWith(PREVIEW_VIDEO_DIR + path.sep)) {
        res.status(500).json({error: 'Geçici önizleme dizini doğrulanamadı.'});
        return;
      }

      fs.writeFileSync(outPath, finalBuffer);
      stagedPreviewVideos.set(filename, {
        filename,
        filePath: outPath,
        expiresAt: Date.now() + PREVIEW_VIDEO_TTL_MS,
      });

      res.json({url: `/api/preview-video/${filename}`});
    } catch (err) {
      console.error('Preview video finalize error:', err);
      res.status(500).json({
        error: 'Video önizleme için hazırlanamadı.',
      });
    } finally {
      removeChunkedMp4Upload(uploadId);
    }
  });

  app.get('/api/preview-video/:filename', (req, res) => {
    const filename = String(req.params['filename'] ?? '');
    if (!/^[a-f0-9]{48}\.mp4$/.test(filename)) {
      res.status(400).end();
      return;
    }
    const entry = stagedPreviewVideos.get(filename);
    if (!entry || entry.expiresAt <= Date.now()) {
      removeStagedPreviewVideo(filename);
      res.status(404).end();
      return;
    }
    const resolvedPath = path.resolve(PREVIEW_VIDEO_DIR, filename);
    if (
      !resolvedPath.startsWith(PREVIEW_VIDEO_DIR + path.sep) ||
      !fs.existsSync(resolvedPath)
    ) {
      res.status(404).end();
      return;
    }

    const stat = fs.statSync(resolvedPath);
    const total = stat.size;
    res.setHeader('Content-Type', 'video/mp4');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('Cache-Control', 'private, max-age=300');

    const range = req.headers.range;
    if (range) {
      const match = /^bytes=(\d+)-(\d*)$/.exec(range);
      if (match) {
        const start = Number(match[1]);
        const end = match[2] ? Math.min(Number(match[2]), total - 1) : total - 1;
        if (start >= 0 && start <= end && end < total) {
          res.status(206);
          res.setHeader('Content-Range', `bytes ${start}-${end}/${total}`);
          res.setHeader('Content-Length', String(end - start + 1));
          fs.createReadStream(resolvedPath, {start, end}).pipe(res);
          return;
        }
        res.status(416);
        res.setHeader('Content-Range', `bytes */${total}`);
        res.end();
        return;
      }
    }

    res.setHeader('Content-Length', String(total));
    fs.createReadStream(resolvedPath).pipe(res);
  });

  app.post(
    '/api/export-mp4',
    express.raw({
      type: [
        'video/webm',
        'video/mp4',
        'application/x-zamansiz-av',
        'application/octet-stream',
      ],
      limit: '160mb',
    }),
    async (req, res) => {
      const rawBody = req.body;
      if (!Buffer.isBuffer(rawBody) || rawBody.length < 1024) {
        res.status(400).json({error: 'Geçerli bir video verisi alınamadı.'});
        return;
      }

      const contentType = String(req.headers['content-type'] ?? '');
      const rawDurHeader = Number(req.headers['x-video-duration-sec'] ?? 0);
      const headerDurationSec =
        Number.isFinite(rawDurHeader) && rawDurHeader > 0 ? rawDurHeader : undefined;

      try {
        const mp4Buffer = await transcodeRawPayloadToMp4(
          rawBody,
          contentType,
          headerDurationSec,
        );
        res.setHeader('Content-Type', 'video/mp4');
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.setHeader('Content-Length', String(mp4Buffer.length));
        res.send(mp4Buffer);
      } catch (err) {
        console.error('MP4 export transcode error:', err);
        res.status(500).json({
          error:
            'Video yüksek çözünürlüklü MP4 formatına dönüştürülürken bir hata oluştu.',
        });
      }
    },
  );
}
