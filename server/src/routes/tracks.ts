import fs from 'node:fs';
import path from 'node:path';
import { Router } from 'express';
import multer from 'multer';
import { v4 as uuidv4 } from 'uuid';
import { getDb } from '../db.js';
import { DIRS, safeResolveDataPath, toDataRelPath } from '../paths.js';
import { probeMedia, sliceAudioPack } from '../services/ffmpeg.js';
import { jobQueue } from '../services/jobs.js';
import type { TrackRow } from '../types.js';

export const tracksRouter = Router();

const trackStorage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, DIRS.tracks),
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname) || '.mp3';
    cb(null, `${uuidv4()}${ext.toLowerCase()}`);
  },
});

const packStorage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, DIRS.packs),
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname) || '.mp3';
    cb(null, `${uuidv4()}${ext.toLowerCase()}`);
  },
});

const uploadTracks = multer({
  storage: trackStorage,
  limits: { fileSize: 500 * 1024 * 1024 },
});

const uploadPack = multer({
  storage: packStorage,
  limits: { fileSize: 4 * 1024 * 1024 * 1024 }, // Up to 4 GB for 3-hour WAV/MP3 packs
});

function toDto(row: TrackRow) {
  return {
    id: row.id,
    channelId: row.channel_id,
    title: row.title,
    filePath: row.file_path,
    durationSec: row.duration_sec,
    sourcePackName: row.source_pack_name,
    tags: row.tags,
    energy: row.energy,
    usageCount: row.usage_count,
    lastUsedAt: row.last_used_at,
    createdAt: row.created_at,
  };
}

tracksRouter.get('/tracks', (req, res) => {
  const db = getDb();
  const channelId = typeof req.query.channelId === 'string' ? req.query.channelId : '';
  const rows = channelId
    ? (db.prepare('SELECT * FROM tracks WHERE channel_id = ? ORDER BY created_at DESC').all(channelId) as unknown as TrackRow[])
    : (db.prepare('SELECT * FROM tracks ORDER BY created_at DESC').all() as unknown as TrackRow[]);
  res.json({ tracks: rows.map(toDto) });
});

tracksRouter.post('/tracks/upload', uploadTracks.array('files', 100), async (req, res) => {
  const db = getDb();
  const channelId = typeof req.body?.channelId === 'string' ? req.body.channelId : '';
  if (!channelId) {
    res.status(400).json({ error: 'channelId é obrigatório.' });
    return;
  }

  const files = (req.files as Express.Multer.File[]) ?? [];
  if (files.length === 0) {
    res.status(400).json({ error: 'Nenhum arquivo enviado.' });
    return;
  }

  const tags = typeof req.body?.tags === 'string' ? req.body.tags : '';
  const now = new Date().toISOString();
  const created: ReturnType<typeof toDto>[] = [];

  const insert = db.prepare(`
    INSERT INTO tracks (id, channel_id, title, file_path, duration_sec, source_pack_name, tags, energy, usage_count, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, 'medium', 0, ?)
  `);

  for (const file of files) {
    try {
      const probe = await probeMedia(file.path);
      const id = uuidv4();
      const baseTitle = path.basename(file.originalname, path.extname(file.originalname)).replace(/[_-]+/g, ' ').trim();
      const rel = toDataRelPath(file.path);
      insert.run(id, channelId, baseTitle || 'Faixa sem nome', rel, probe.duration, 'Upload direto', tags, now);
      const row = db.prepare('SELECT * FROM tracks WHERE id = ?').get(id) as unknown as TrackRow;
      created.push(toDto(row));
    } catch (err) {
      fs.rmSync(file.path, { force: true });
      const msg = err instanceof Error ? err.message : String(err);
      res.status(400).json({ error: `Falha ao processar áudio ${file.originalname}: ${msg}` });
      return;
    }
  }

  res.status(201).json({ tracks: created });
});

tracksRouter.post('/tracks/slice', uploadPack.single('file'), (req, res) => {
  const db = getDb();
  const file = req.file;
  const channelId = typeof req.body?.channelId === 'string' ? req.body.channelId : '';

  if (!channelId) {
    if (file) fs.rmSync(file.path, { force: true });
    res.status(400).json({ error: 'channelId é obrigatório.' });
    return;
  }
  if (!file) {
    res.status(400).json({ error: 'Arquivo de pack de áudio é obrigatório.' });
    return;
  }

  const channelExists = db.prepare('SELECT id FROM channels WHERE id = ?').get(channelId);
  if (!channelExists) {
    fs.rmSync(file.path, { force: true });
    res.status(404).json({ error: 'Canal não encontrado.' });
    return;
  }

  const modeRaw = req.body?.mode;
  const mode: 'hybrid' | 'silence' | 'fixed' =
    modeRaw === 'silence' || modeRaw === 'fixed' ? modeRaw : 'hybrid';
  const noiseDb = Number(req.body?.noiseDb) || -35;
  const minSilenceSec = Math.max(0.3, Number(req.body?.minSilenceSec) || 1.5);
  const minTrackSec = Math.max(3, Number(req.body?.minTrackSec) || 25);
  const maxTrackSec = Math.max(minTrackSec + 5, Number(req.body?.maxTrackSec) || 300);
  const packBase = path.basename(file.originalname, path.extname(file.originalname)).replace(/[_-]+/g, ' ').trim();
  const namePrefix =
    typeof req.body?.namePrefix === 'string' && req.body.namePrefix.trim()
      ? req.body.namePrefix.trim()
      : packBase || 'Faixa IA';
  const tags = typeof req.body?.tags === 'string' ? req.body.tags : '';
  const deletePackAfter = req.body?.deletePackAfter !== 'false';

  const job = jobQueue.enqueue('slice', channelId, `Fatiando "${file.originalname}"...`, async (updateProgress) => {
    try {
      const sliced = await sliceAudioPack(
        file.path,
        { mode, noiseDb, minSilenceSec, minTrackSec, maxTrackSec, namePrefix },
        updateProgress
      );

      const now = new Date().toISOString();
      const insert = db.prepare(`
        INSERT INTO tracks (id, channel_id, title, file_path, duration_sec, source_pack_name, tags, energy, usage_count, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, 'medium', 0, ?)
      `);

      const savedIds: string[] = [];
      for (const s of sliced) {
        insert.run(s.id, channelId, s.title, s.filePath, s.durationSec, file.originalname, tags, now);
        savedIds.push(s.id);
      }

      return { slicedCount: savedIds.length, trackIds: savedIds };
    } finally {
      if (deletePackAfter && fs.existsSync(file.path)) {
        fs.rmSync(file.path, { force: true });
      }
    }
  });

  res.status(202).json({ job });
});

tracksRouter.patch('/tracks/:id', (req, res) => {
  const db = getDb();
  const existing = db.prepare('SELECT * FROM tracks WHERE id = ?').get(req.params.id) as unknown as TrackRow | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Faixa não encontrada.' });
    return;
  }

  const body = req.body ?? {};
  const title = typeof body.title === 'string' && body.title.trim() ? body.title.trim() : existing.title;
  const tags = typeof body.tags === 'string' ? body.tags : existing.tags;
  const channelId = typeof body.channelId === 'string' && body.channelId ? body.channelId : existing.channel_id;
  const energy = typeof body.energy === 'string' && body.energy ? body.energy : existing.energy;

  db.prepare('UPDATE tracks SET title = ?, tags = ?, channel_id = ?, energy = ? WHERE id = ?').run(
    title,
    tags,
    channelId,
    energy,
    req.params.id
  );

  const updated = db.prepare('SELECT * FROM tracks WHERE id = ?').get(req.params.id) as unknown as TrackRow;
  res.json({ track: toDto(updated) });
});

tracksRouter.delete('/tracks/:id', (req, res) => {
  const db = getDb();
  const existing = db.prepare('SELECT * FROM tracks WHERE id = ?').get(req.params.id) as unknown as TrackRow | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Faixa não encontrada.' });
    return;
  }

  db.prepare('DELETE FROM tracks WHERE id = ?').run(req.params.id);
  try {
    const abs = safeResolveDataPath(existing.file_path);
    if (fs.existsSync(abs)) fs.rmSync(abs, { force: true });
  } catch {
    // ignore missing/invalid file
  }
  res.json({ ok: true });
});
