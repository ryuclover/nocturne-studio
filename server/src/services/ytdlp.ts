import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import { v4 as uuidv4 } from 'uuid';
import { DIRS, toDataRelPath } from '../paths.js';
import { probeMedia, runCommand, sliceAudioPack, type SliceOptions } from './ffmpeg.js';

export type ImportDestination = 'track' | 'track_slice' | 'video_loop' | 'overlay' | 'ambient' | 'image';

export interface YoutubeProbeInfo {
  title: string;
  uploader: string;
  durationSec: number;
  thumbnailUrl: string;
  webpageUrl: string;
  license: string;
}

export interface YoutubeImportParams {
  url: string;
  channelId: string;
  destination: ImportDestination;
  customName?: string;
  tags?: string;
  trimStart?: string;
  trimEnd?: string;
  sliceOptions?: Partial<SliceOptions>;
}

const WIDE_STUDIO_YTDLP = 'C:\\Users\\gabri\\Documentos\\Pessoal\\Wide Studio\\companion\\.venv\\Scripts\\yt-dlp.exe';

export function resolveYtDlpBin(): string {
  const candidates = [
    process.env.YTDLP_BIN?.trim(),
    '/home/daytona/.local/bin/yt-dlp',
    WIDE_STUDIO_YTDLP,
  ].filter((v): v is string => Boolean(v));

  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }
  return 'yt-dlp';
}

export function getCookiesPath(): string {
  return path.join(DIRS.data, 'yt-cookies.txt');
}

export function hasCookiesFile(): boolean {
  const p = getCookiesPath();
  return fs.existsSync(p) && fs.statSync(p).size > 10;
}

export function canonicalizeYoutubeUrl(raw: string): string {
  if (typeof raw !== 'string' || !raw.trim() || raw.length > 2048) {
    throw new Error('Informe um link válido do YouTube.');
  }
  let parsed: URL;
  try {
    parsed = new URL(raw.trim());
  } catch {
    throw new Error('URL inválida. Cole um link https:// do YouTube.');
  }

  if (parsed.protocol !== 'https:' || parsed.username || parsed.password || (parsed.port && parsed.port !== '443')) {
    throw new Error('Use um link HTTPS válido do YouTube.');
  }

  const host = parsed.hostname.toLowerCase().replace(/^www\./, '').replace(/^m\./, '');
  let videoId = '';

  if (host === 'youtu.be') {
    videoId = parsed.pathname.replace(/^\/+/, '').split('/')[0] ?? '';
  } else if (host === 'youtube.com' || host === 'music.youtube.com') {
    if (parsed.pathname === '/watch') {
      videoId = parsed.searchParams.get('v') ?? '';
    } else if (
      parsed.pathname.startsWith('/shorts/') ||
      parsed.pathname.startsWith('/live/') ||
      parsed.pathname.startsWith('/embed/')
    ) {
      videoId = parsed.pathname.replace(/^\/+/, '').split('/')[1] ?? '';
    }
  } else {
    throw new Error('Apenas links do YouTube (youtube.com, music.youtube.com ou youtu.be) são suportados.');
  }

  if (!/^[\w-]{11}$/.test(videoId)) {
    throw new Error('Não foi possível identificar o ID do vídeo do YouTube neste link.');
  }

  return `https://www.youtube.com/watch?v=${videoId}`;
}

function buildCommonArgs(): string[] {
  const args = ['--no-playlist', '--no-warnings', '--js-runtimes', 'node'];
  if (hasCookiesFile()) {
    args.push('--cookies', getCookiesPath());
  }
  return args;
}

function normalizeTimeToken(raw?: string): string {
  if (!raw) return '';
  const cleaned = raw.trim();
  if (!cleaned) return '';
  if (!/^(\d{1,2}:)?\d{1,2}:\d{2}$/.test(cleaned) && !/^\d+(\.\d+)?$/.test(cleaned)) {
    throw new Error(`Tempo de recorte inválido: "${cleaned}". Use formato MM:SS ou HH:MM:SS.`);
  }
  return cleaned;
}

export async function getYtDlpStatus(): Promise<{ available: boolean; version: string; hasCookies: boolean }> {
  const bin = resolveYtDlpBin();
  try {
    const { stdout } = await runCommand(bin, ['--version']);
    return {
      available: true,
      version: stdout.trim(),
      hasCookies: hasCookiesFile(),
    };
  } catch {
    return {
      available: false,
      version: '',
      hasCookies: hasCookiesFile(),
    };
  }
}

export async function probeYoutubeUrl(rawUrl: string): Promise<YoutubeProbeInfo> {
  const url = canonicalizeYoutubeUrl(rawUrl);
  const bin = resolveYtDlpBin();
  const args = [...buildCommonArgs(), '--dump-single-json', '--', url];

  const { stdout } = await runCommand(bin, args);
  const json = JSON.parse(stdout) as {
    title?: string;
    uploader?: string;
    channel?: string;
    duration?: number;
    thumbnail?: string;
    webpage_url?: string;
    license?: string;
  };

  return {
    title: json.title ?? 'Vídeo do YouTube',
    uploader: json.uploader ?? json.channel ?? '',
    durationSec: Number(json.duration) || 0,
    thumbnailUrl: json.thumbnail ?? '',
    webpageUrl: json.webpage_url ?? url,
    license: json.license ?? '',
  };
}

function runYtDlpWithProgress(
  args: string[],
  onPct: (pct: number) => void
): Promise<{ stdout: string; stderr: string }> {
  const bin = resolveYtDlpBin();
  return new Promise((resolve, reject) => {
    const child = spawn(bin, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    let buf = '';

    const handleChunk = (text: string) => {
      buf += text;
      const lines = buf.split(/\r?\n/);
      buf = lines.pop() ?? '';
      for (const line of lines) {
        const m = line.match(/\[download\]\s+(\d+(?:\.\d+)?)%/);
        if (m) {
          onPct(Number(m[1]));
        }
      }
    };

    child.stdout.on('data', (c: Buffer) => {
      const t = c.toString('utf-8');
      stdout += t;
      handleChunk(t);
    });

    child.stderr.on('data', (c: Buffer) => {
      const t = c.toString('utf-8');
      stderr += t;
      handleChunk(t);
    });

    child.on('error', (err) => reject(new Error(`Falha ao executar yt-dlp: ${err.message}`)));
    child.on('close', (code) => {
      if (code === 0) {
        resolve({ stdout, stderr });
      } else {
        const tail = (stderr || stdout).slice(-1200);
        reject(new Error(`yt-dlp encerrou com código ${code}:\n${tail}`));
      }
    });
  });
}

export async function downloadYoutubeToLibrary(
  db: DatabaseSync,
  params: YoutubeImportParams,
  onProgress: (progress: number, message: string) => void
): Promise<Record<string, unknown>> {
  const url = canonicalizeYoutubeUrl(params.url);
  const trimStart = normalizeTimeToken(params.trimStart);
  const trimEnd = normalizeTimeToken(params.trimEnd);

  onProgress(4, 'Obtendo informações do vídeo no YouTube...');
  const info = await probeYoutubeUrl(url);
  const displayName = (params.customName?.trim() || info.title || 'YouTube Import').slice(0, 140);

  const workId = uuidv4();
  const workDir = path.join(DIRS.tmp, `yt_${workId}`);
  fs.mkdirSync(workDir, { recursive: true });

  try {
    const common = [...buildCommonArgs(), '--newline'];
    if (trimStart || trimEnd) {
      const startTok = trimStart || '0:00';
      const endTok = trimEnd || 'inf';
      common.push('--download-sections', `*${startTok}-${endTok}`);
    }

    const outTemplate = path.join(workDir, 'download.%(ext)s');
    const isAudioOnly =
      params.destination === 'track' || params.destination === 'track_slice' || params.destination === 'ambient';

    if (params.destination === 'image') {
      onProgress(20, 'Baixando capa / thumbnail...');
      await runYtDlpWithProgress(
        [...common, '--skip-download', '--write-thumbnail', '--convert-thumbnails', 'jpg', '-o', outTemplate, '--', url],
        () => {}
      );
    } else if (isAudioOnly) {
      onProgress(12, `Baixando áudio: "${displayName}"...`);
      await runYtDlpWithProgress(
        [...common, '-x', '--audio-format', 'mp3', '--audio-quality', '192K', '-o', outTemplate, '--', url],
        (pct) => {
          const maxPct = params.destination === 'track_slice' ? 50 : 85;
          onProgress(12 + Math.round((pct / 100) * (maxPct - 12)), `Baixando áudio (${pct.toFixed(0)}%)...`);
        }
      );
    } else {
      onProgress(12, `Baixando vídeo 1080p: "${displayName}"...`);
      await runYtDlpWithProgress(
        [
          ...common,
          '-f',
          'bv*[height<=1080][ext=mp4]+ba[ext=m4a]/b[height<=1080][ext=mp4]/bv*[height<=1080]+ba/b',
          '--merge-output-format',
          'mp4',
          '-o',
          outTemplate,
          '--',
          url,
        ],
        (pct) => {
          onProgress(12 + Math.round((pct / 100) * 72), `Baixando vídeo (${pct.toFixed(0)}%)...`);
        }
      );
    }

    const producedFiles = fs
      .readdirSync(workDir)
      .filter((name) => !name.endsWith('.part') && !name.endsWith('.ytdl'))
      .map((name) => path.join(workDir, name));

    if (producedFiles.length === 0) {
      throw new Error('Nenhum arquivo de mídia foi gerado pelo yt-dlp.');
    }

    const downloadedAbs = producedFiles[0];
    const ext = path.extname(downloadedAbs).toLowerCase() || (isAudioOnly ? '.mp3' : '.mp4');
    const now = new Date().toISOString();

    if (params.destination === 'track_slice') {
      const packAbs = path.join(DIRS.packs, `${workId}${ext}`);
      fs.renameSync(downloadedAbs, packAbs);
      try {
        const sliced = await sliceAudioPack(
          packAbs,
          {
            mode: params.sliceOptions?.mode ?? 'hybrid',
            noiseDb: params.sliceOptions?.noiseDb ?? -35,
            minSilenceSec: params.sliceOptions?.minSilenceSec ?? 1.5,
            minTrackSec: params.sliceOptions?.minTrackSec ?? 25,
            maxTrackSec: params.sliceOptions?.maxTrackSec ?? 240,
            namePrefix: displayName,
          },
          (slicePct, sliceMsg) => {
            onProgress(50 + Math.round((slicePct / 100) * 48), sliceMsg);
          }
        );

        const insertTrack = db.prepare(`
          INSERT INTO tracks (id, channel_id, title, file_path, duration_sec, source_pack_name, tags, energy, usage_count, created_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, 'medium', 0, ?)
        `);

        for (const tr of sliced) {
          insertTrack.run(
            tr.id,
            params.channelId,
            tr.title,
            tr.filePath,
            tr.durationSec,
            `YouTube: ${info.title}`,
            params.tags ?? '',
            now
          );
        }

        return {
          destination: 'track_slice',
          slicedCount: sliced.length,
          trackIds: sliced.map((s) => s.id),
          title: displayName,
        };
      } finally {
        fs.rmSync(packAbs, { force: true });
      }
    }

    if (params.destination === 'track') {
      onProgress(90, 'Catalogando faixa no banco de músicas...');
      const id = uuidv4();
      const targetAbs = path.join(DIRS.tracks, `${id}${ext}`);
      fs.renameSync(downloadedAbs, targetAbs);
      const probed = await probeMedia(targetAbs);
      const relPath = toDataRelPath(targetAbs);

      db.prepare(`
        INSERT INTO tracks (id, channel_id, title, file_path, duration_sec, source_pack_name, tags, energy, usage_count, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, 'medium', 0, ?)
      `).run(id, params.channelId, displayName, relPath, probed.duration, `YouTube: ${info.title}`, params.tags ?? '', now);

      return { destination: 'track', trackId: id, title: displayName, durationSec: probed.duration };
    }

    // Media library destinations: video_loop, overlay, ambient, image
    onProgress(90, 'Catalogando mídia na biblioteca...');
    const id = uuidv4();
    const targetDir =
      params.destination === 'overlay'
        ? DIRS.overlays
        : params.destination === 'ambient'
          ? DIRS.ambient
          : DIRS.media;
    const targetAbs = path.join(targetDir, `${id}${ext}`);
    fs.renameSync(downloadedAbs, targetAbs);

    let durationSec = 0;
    let width = 0;
    let height = 0;
    try {
      const probed = await probeMedia(targetAbs);
      durationSec = probed.duration;
      width = probed.width;
      height = probed.height;
    } catch {
      // Static thumbnails may not report duration
    }

    const relPath = toDataRelPath(targetAbs);
    db.prepare(`
      INSERT INTO media_assets (id, channel_id, kind, name, file_path, duration_sec, width, height, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(id, params.channelId, params.destination, displayName, relPath, durationSec, width, height, now);

    return {
      destination: params.destination,
      mediaId: id,
      title: displayName,
      durationSec,
      width,
      height,
    };
  } finally {
    fs.rmSync(workDir, { recursive: true, force: true });
  }
}
