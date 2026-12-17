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
    .prepare(`SELECT * FROM jobs WHERE type = 'import' ORDER BY created_at DESC LIMIT 50`)
    .all() as unknown as JobRow[];
  res.json({ jobs });
});

function splitGluedUrls(text: string): string[] {
  return text
    .replace(/(https?:\/\/)/gi, '\n$1')
    .split(/[\s,;]+/)
    .map((t) => t.trim())
    .filter(Boolean);
}

function extractRawUrls(input: unknown, inputList: unknown): string[] {
  const rawTokens: string[] = [];
  if (Array.isArray(inputList)) {
    for (const item of inputList) {
      if (typeof item === 'string' && item.trim()) {
        rawTokens.push(...splitGluedUrls(item));
      }
    }
  }
  if (typeof input === 'string' && input.trim()) {
    rawTokens.push(...splitGluedUrls(input));
  }
  return rawTokens;
}

function sleepMs(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

importsRouter.post('/import/youtube/batch', (req, res) => {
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

  const rawTokens = extractRawUrls(body.urlsText, body.urls);
  if (rawTokens.length === 0) {
    res.status(400).json({ error: 'Cole ao menos um link do YouTube.' });
    return;
  }

  const seen = new Set<string>();
  const validUrls: string[] = [];
  const invalidUrls: Array<{ url: string; error: string }> = [];
  let skippedDuplicates = 0;

  for (const token of rawTokens) {
    try {
      const clean = canonicalizeYoutubeUrl(token);
      if (seen.has(clean)) {
        skippedDuplicates++;
        continue;
      }
      seen.add(clean);
      validUrls.push(clean);
    } catch (err) {
      invalidUrls.push({ url: token, error: err instanceof Error ? err.message : 'URL inválida.' });
    }
  }

  if (validUrls.length === 0) {
    res.status(400).json({
      error: invalidUrls[0]?.error || 'Nenhum link válido do YouTube foi reconhecido.',
      invalidUrls,
    });
    return;
  }

  const delaySec = Math.max(0, Math.min(60, Number(body.delaySec ?? 5) || 0));
  const jobs: JobRow[] = [];

  validUrls.forEach((cleanUrl, idx) => {
    const job = jobQueue.enqueue(
      'import',
      channelId,
      `Na fila (${idx + 1}/${validUrls.length}): ${cleanUrl}`,
      async (updateProgress) => {
        if (idx > 0 && delaySec > 0) {
          updateProgress(2, `Aguardando ${delaySec}s antes do próximo download...`);
          await sleepMs(delaySec * 1000);
        }
        return downloadYoutubeToLibrary(
          db,
          {
            url: cleanUrl,
            channelId,
            destination,
            customName:
              validUrls.length === 1 && typeof body.customName === 'string'
                ? body.customName
                : undefined,
            tags: typeof body.tags === 'string' ? body.tags : undefined,
            trimStart: typeof body.trimStart === 'string' ? body.trimStart : undefined,
            trimEnd: typeof body.trimEnd === 'string' ? body.trimEnd : undefined,
            sliceOptions: body.sliceOptions,
          },
          updateProgress
        );
      }
    );
    jobs.push(job);
  });

  res.status(202).json({
    jobs,
    acceptedCount: validUrls.length,
    skippedDuplicates,
    invalidUrls,
  });
});
