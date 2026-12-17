import fs from 'node:fs';
import path from 'node:path';
import { Router } from 'express';
import multer from 'multer';
import { v4 as uuidv4 } from 'uuid';
import { getDb } from '../db.js';
import { DIRS, safeResolveDataPath, toDataRelPath } from '../paths.js';
import { probeMedia } from '../services/ffmpeg.js';
import type { MediaAssetRow, MediaKind } from '../types.js';

export const mediaRouter = Router();

const mediaStorage = multer.diskStorage({
  destination: (req, _file, cb) => {
    const kind = req.body?.kind;
    if (kind === 'overlay') cb(null, DIRS.overlays);
    else if (kind === 'ambient') cb(null, DIRS.ambient);
    else cb(null, DIRS.media);
  },
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname) || '.bin';
    cb(null, `${uuidv4()}${ext.toLowerCase()}`);
  },
});

const uploadMedia = multer({
  storage: mediaStorage,
  limits: { fileSize: 1024 * 1024 * 1024 },
});

function toDto(row: MediaAssetRow) {
  return {
    id: row.id,
    channelId: row.channel_id,
    kind: row.kind,
    name: row.name,
    filePath: row.file_path,
    durationSec: row.duration_sec,
    width: row.width,
    height: row.height,
    createdAt: row.created_at,
  };
}

mediaRouter.get('/media', (req, res) => {
  const db = getDb();
  const channelId = typeof req.query.channelId === 'string' ? req.query.channelId : '';
  const kind = typeof req.query.kind === 'string' ? req.query.kind : '';

  let rows: MediaAssetRow[];
  if (channelId && kind) {
    rows = db
      .prepare('SELECT * FROM media_assets WHERE channel_id = ? AND kind = ? ORDER BY created_at DESC')
      .all(channelId, kind) as unknown as MediaAssetRow[];
  } else if (channelId) {
    rows = db
      .prepare('SELECT * FROM media_assets WHERE channel_id = ? ORDER BY created_at DESC')
      .all(channelId) as unknown as MediaAssetRow[];
  } else {
    rows = db.prepare('SELECT * FROM media_assets ORDER BY created_at DESC').all() as unknown as MediaAssetRow[];
  }

  res.json({ media: rows.map(toDto) });
});

mediaRouter.post('/media/upload', uploadMedia.array('files', 30), async (req, res) => {
  const db = getDb();
  const channelId = typeof req.body?.channelId === 'string' ? req.body.channelId : '';
  const kindRaw = req.body?.kind;
  const kind: MediaKind =
    kindRaw === 'video_loop' || kindRaw === 'overlay' || kindRaw === 'ambient' ? kindRaw : 'image';

  if (!channelId) {
    res.status(400).json({ error: 'channelId é obrigatório.' });
    return;
  }

  const files = (req.files as Express.Multer.File[]) ?? [];
  if (files.length === 0) {
    res.status(400).json({ error: 'Nenhum arquivo enviado.' });
    return;
  }

  const insert = db.prepare(`
    INSERT INTO media_assets (id, channel_id, kind, name, file_path, duration_sec, width, height, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const now = new Date().toISOString();
  const created: ReturnType<typeof toDto>[] = [];

  for (const file of files) {
    let duration = 0;
    let width = 0;
    let height = 0;

    try {
      const probed = await probeMedia(file.path);
      duration = probed.duration;
      width = probed.width;
      height = probed.height;
    } catch {
      // Static images sometimes lack format duration; ignore error if readable
    }

    const id = uuidv4();
    const cleanName = path.basename(file.originalname, path.extname(file.originalname)).replace(/[_-]+/g, ' ').trim();
    const rel = toDataRelPath(file.path);

    insert.run(id, channelId, kind, cleanName || file.originalname, rel, duration, width, height, now);
    const row = db.prepare('SELECT * FROM media_assets WHERE id = ?').get(id) as unknown as MediaAssetRow;
    created.push(toDto(row));
  }

  res.status(201).json({ media: created });
});

mediaRouter.delete('/media/:id', (req, res) => {
  const db = getDb();
  const existing = db.prepare('SELECT * FROM media_assets WHERE id = ?').get(req.params.id) as unknown as MediaAssetRow | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Mídia não encontrada.' });
    return;
  }

  db.prepare('DELETE FROM media_assets WHERE id = ?').run(req.params.id);
  try {
    const abs = safeResolveDataPath(existing.file_path);
    if (fs.existsSync(abs)) fs.rmSync(abs, { force: true });
  } catch {
    // ignore
  }
  res.json({ ok: true });
});

const MIME_MAP: Record<string, string> = {
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.mov': 'video/quicktime',
  '.mp3': 'audio/mpeg',
  '.m4a': 'audio/mp4',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.txt': 'text/plain; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
};

/**
 * Serves files inside DATA_DIR with full HTTP Range (206 Partial Content) support
 * so 1h-3h MP4 videos and audio files stream and seek instantly in the browser.
 */
mediaRouter.get('/files/*filePath', (req, res) => {
  const param = (req.params as Record<string, string | string[]>).filePath;
  const relPath = Array.isArray(param) ? param.join('/') : param;
  if (!relPath) {
    res.status(400).json({ error: 'Caminho ausente.' });
    return;
  }

  let absPath: string;
  try {
    absPath = safeResolveDataPath(relPath);
  } catch {
    res.status(403).json({ error: 'Acesso negado.' });
    return;
  }

  if (!fs.existsSync(absPath) || !fs.statSync(absPath).isFile()) {
    res.status(404).json({ error: 'Arquivo não encontrado.' });
    return;
  }

  const stat = fs.statSync(absPath);
  const ext = path.extname(absPath).toLowerCase();
  const contentType = MIME_MAP[ext] ?? 'application/octet-stream';

  if (req.query.download === '1') {
    res.setHeader('Content-Disposition', `attachment; filename="${path.basename(absPath)}"`);
  }

  const rangeHeader = req.headers.range;
  if (rangeHeader) {
    const match = rangeHeader.match(/bytes=(\d+)-(\d*)/);
    if (!match) {
      res.status(416).setHeader('Content-Range', `bytes */${stat.size}`).end();
      return;
    }
    const start = Number(match[1]);
    const end = match[2] ? Math.min(Number(match[2]), stat.size - 1) : stat.size - 1;
    if (start >= stat.size || end < start) {
      res.status(416).setHeader('Content-Range', `bytes */${stat.size}`).end();
      return;
    }

    const chunkSize = end - start + 1;
    res.status(206);
    res.setHeader('Content-Range', `bytes ${start}-${end}/${stat.size}`);
    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('Content-Length', chunkSize);
    res.setHeader('Content-Type', contentType);
    fs.createReadStream(absPath, { start, end }).pipe(res);
    return;
  }

  res.status(200);
  res.setHeader('Accept-Ranges', 'bytes');
  res.setHeader('Content-Length', stat.size);
  res.setHeader('Content-Type', contentType);
  fs.createReadStream(absPath).pipe(res);
});
