import fs from 'node:fs';
import { Router } from 'express';
import { getDb } from '../db.js';
import { jobQueue } from '../services/jobs.js';
import {
  canonicalizeYoutubeUrl,
  downloadYoutubeToLibrary,
  getCookiesPath,
  getYtDlpStatus,
  probeYoutubeUrl,
  type ImportDestination,
} from '../services/ytdlp.js';
import type { JobRow } from '../types.js';

export const importsRouter = Router();

const VALID_DESTINATIONS: ReadonlySet<ImportDestination> = new Set([
  'track',
  'track_slice',
  'video_loop',
  'overlay',
  'ambient',
  'image',
]);

importsRouter.get('/import/youtube/status', async (_req, res) => {
  const status = await getYtDlpStatus();
  res.json(status);
});

importsRouter.post('/import/youtube/probe', async (req, res) => {
  const rawUrl = req.body?.url;
  try {
    const cleanUrl = canonicalizeYoutubeUrl(rawUrl);
    const info = await probeYoutubeUrl(cleanUrl);
    res.json({ info });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    res.status(400).json({ error: msg });
  }
});

importsRouter.post('/import/youtube', (req, res) => {
  const db = getDb();
  const body = req.body ?? {};
  const channelId = typeof body.channelId === 'string' ? body.channelId : '';
  const destination = body.destination as ImportDestination;

  if (!channelId) {
    res.status(400).json({ error: 'channelId é obrigatório.' });
    return;
  }
  const channelExists = db.prepare('SELECT id FROM channels WHERE id = ?').get(channelId);
  if (!channelExists) {
    res.status(404).json({ error: 'Canal não encontrado.' });
    return;
  }
  if (!VALID_DESTINATIONS.has(destination)) {
    res.status(400).json({ error: 'Destino de biblioteca inválido.' });
    return;
  }

  let cleanUrl: string;
  try {
    cleanUrl = canonicalizeYoutubeUrl(body.url);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'URL inválida.' });
    return;
  }

  const job = jobQueue.enqueue('import', channelId, `Importando do YouTube (${destination})...`, (updateProgress) =>
    downloadYoutubeToLibrary(
      db,
      {
        url: cleanUrl,
        channelId,
        destination,
        customName: typeof body.customName === 'string' ? body.customName : undefined,
        tags: typeof body.tags === 'string' ? body.tags : undefined,
        trimStart: typeof body.trimStart === 'string' ? body.trimStart : undefined,
        trimEnd: typeof body.trimEnd === 'string' ? body.trimEnd : undefined,
        sliceOptions: body.sliceOptions,
      },
      updateProgress
    )
  );

  res.status(202).json({ job });
});

importsRouter.post('/import/youtube/cookies', (req, res) => {
  const content = typeof req.body?.content === 'string' ? req.body.content.trim() : '';
  const cookiesPath = getCookiesPath();

  if (!content) {
    fs.rmSync(cookiesPath, { force: true });
    res.json({ ok: true, hasCookies: false });
    return;
  }

  fs.writeFileSync(cookiesPath, content + '\n', { encoding: 'utf-8', mode: 0o600 });
  res.json({ ok: true, hasCookies: true });
});

importsRouter.get('/import/jobs', (_req, res) => {
  const db = getDb();
  const jobs = db
    .prepare(`SELECT * FROM jobs WHERE type = 'import' ORDER BY created_at DESC LIMIT 20`)
    .all() as unknown as JobRow[];
  res.json({ jobs });
});
