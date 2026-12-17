import fs from 'node:fs';
import path from 'node:path';
import { Router } from 'express';
import { getDb } from '../db.js';
import { DIRS } from '../paths.js';
import { getFfmpegDiagnostics } from '../services/ffmpeg.js';
import { jobEvents, jobQueue } from '../services/jobs.js';
import { getAppVersion } from '../version.js';
import { cleanVideoMp4File } from './videos.js';

export const systemRouter = Router();

function dirSizeBytes(dirPath: string): number {
  if (!fs.existsSync(dirPath)) return 0;
  let total = 0;
  for (const entry of fs.readdirSync(dirPath, { withFileTypes: true })) {
    const full = path.join(dirPath, entry.name);
    if (entry.isDirectory()) total += dirSizeBytes(full);
    else if (entry.isFile()) total += fs.statSync(full).size;
  }
  return total;
}

systemRouter.get('/system/status', async (_req, res) => {
  const db = getDb();
  const diag = await getFfmpegDiagnostics();

  const counts = {
    channels: (db.prepare('SELECT COUNT(*) as c FROM channels').get() as { c: number }).c,
    tracks: (db.prepare('SELECT COUNT(*) as c FROM tracks').get() as { c: number }).c,
    media: (db.prepare('SELECT COUNT(*) as c FROM media_assets').get() as { c: number }).c,
    videos: (db.prepare('SELECT COUNT(*) as c FROM videos').get() as { c: number }).c,
    uncleanedPublished: (
      db.prepare(`SELECT COUNT(*) as c FROM videos WHERE status = 'published' AND output_video_path IS NOT NULL`).get() as {
        c: number;
      }
    ).c,
  };

  const storage = {
    dataDir: DIRS.data,
    packsBytes: dirSizeBytes(DIRS.packs),
    tracksBytes: dirSizeBytes(DIRS.tracks),
    mediaBytes: dirSizeBytes(DIRS.media) + dirSizeBytes(DIRS.overlays) + dirSizeBytes(DIRS.ambient),
    rendersBytes: dirSizeBytes(DIRS.renders),
    tmpBytes: dirSizeBytes(DIRS.tmp),
  };

  res.json({
    ok: true,
    version: getAppVersion(),
    ffmpeg: diag,
    counts,
    storage,
  });
});

systemRouter.post('/system/cleanup-published', (_req, res) => {
  const db = getDb();
  const rows = db
    .prepare(`SELECT id FROM videos WHERE status = 'published' AND output_video_path IS NOT NULL`)
    .all() as Array<{ id: string }>;

  let freedBytes = 0;
  let cleanedCount = 0;
  for (const row of rows) {
    const resClean = cleanVideoMp4File(row.id);
    if (resClean.freedBytes > 0) {
      freedBytes += resClean.freedBytes;
      cleanedCount++;
    }
  }

  res.json({ cleanedCount, freedBytes });
});

systemRouter.get('/jobs/events', (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders();

  const onJob = (job: unknown) => {
    res.write(`event: job\ndata: ${JSON.stringify(job)}\n\n`);
  };

  jobEvents.on('job', onJob);
  const keepAlive = setInterval(() => {
    res.write(': ping\n\n');
  }, 20000);

  req.on('close', () => {
    clearInterval(keepAlive);
    jobEvents.off('job', onJob);
  });
});

systemRouter.get('/jobs/:id', (req, res) => {
  const job = jobQueue.getJob(req.params.id);
  if (!job) {
    res.status(404).json({ error: 'Job não encontrado.' });
    return;
  }
  res.json({ job });
});
