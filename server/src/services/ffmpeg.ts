import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { v4 as uuidv4 } from 'uuid';
import { DIRS, safeResolveDataPath, toDataRelPath } from '../paths.js';
import type { AudioSettingsConfig, MediaAssetRow, TrackRow, VideoRow, VisualEffectsConfig } from '../types.js';
import { buildChaptersText } from './mixer.js';

export interface ProbeResult {
  duration: number;
  width: number;
  height: number;
  hasVideo: boolean;
  hasAudio: boolean;
}

export interface SliceOptions {
  mode: 'hybrid' | 'silence' | 'fixed';
  noiseDb: number;
  minSilenceSec: number;
  minTrackSec: number;
  maxTrackSec: number;
  namePrefix: string;
}

export interface SlicedTrackResult {
  id: string;
  title: string;
  filePath: string;
  durationSec: number;
}

export function runCommand(
  bin: string,
  args: string[],
  onStderrLine?: (line: string) => void
): Promise<{ stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    const child = spawn(bin, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    let stderrBuf = '';

    child.stdout.on('data', (chunk: Buffer) => {
      stdout += chunk.toString('utf-8');
    });

    child.stderr.on('data', (chunk: Buffer) => {
      const text = chunk.toString('utf-8');
      stderr += text;
      if (onStderrLine) {
        stderrBuf += text;
        const lines = stderrBuf.split(/\r?\n/);
        stderrBuf = lines.pop() ?? '';
        for (const line of lines) {
          onStderrLine(line);
        }
      }
    });

    child.on('error', (err) => {
      reject(new Error(`Falha ao executar ${bin}: ${err.message}`));
    });

    child.on('close', (code) => {
      if (onStderrLine && stderrBuf.trim()) {
        onStderrLine(stderrBuf);
      }
      if (code === 0) {
        resolve({ stdout, stderr });
      } else {
        const tail = stderr.slice(-1200);
        reject(new Error(`${bin} encerrou com código ${code}:\n${tail}`));
      }
    });
  });
}

export async function getFfmpegDiagnostics(): Promise<{
  ffmpegVersion: string;
  ffprobeAvailable: boolean;
  encoders: string[];
}> {
  let ffmpegVersion = 'não encontrado';
  let ffprobeAvailable = false;
  const encoders: string[] = [];

  try {
    const res = await runCommand('ffmpeg', ['-hide_banner', '-version']);
    ffmpegVersion = res.stdout.split(/\r?\n/)[0] ?? 'ok';
    const encRes = await runCommand('ffmpeg', ['-hide_banner', '-encoders']);
    for (const candidate of ['libx264', 'h264_nvenc', 'h264_qsv', 'h264_amf']) {
      if (encRes.stdout.includes(candidate)) {
        encoders.push(candidate);
      }
    }
  } catch {
    // ignore
  }

  try {
    await runCommand('ffprobe', ['-hide_banner', '-version']);
    ffprobeAvailable = true;
  } catch {
    ffprobeAvailable = false;
  }

  return { ffmpegVersion, ffprobeAvailable, encoders };
}

export async function probeMedia(absPath: string): Promise<ProbeResult> {
  const { stdout } = await runCommand('ffprobe', [
    '-v',
    'error',
    '-print_format',
    'json',
    '-show_format',
    '-show_streams',
    absPath,
  ]);

  const parsed = JSON.parse(stdout) as {
    format?: { duration?: string };
    streams?: Array<{ codec_type?: string; width?: number; height?: number; duration?: string }>;
  };

  const streams = parsed.streams ?? [];
  const videoStream = streams.find((s) => s.codec_type === 'video');
  const audioStream = streams.find((s) => s.codec_type === 'audio');
  const duration = Number(parsed.format?.duration ?? videoStream?.duration ?? audioStream?.duration ?? 0) || 0;

  return {
    duration,
    width: videoStream?.width ?? 0,
    height: videoStream?.height ?? 0,
    hasVideo: Boolean(videoStream),
    hasAudio: Boolean(audioStream),
  };
}

interface Segment {
  start: number;
  end: number;
}

function subdivideSegment(seg: Segment, minTrackSec: number, maxTrackSec: number): Segment[] {
  const len = seg.end - seg.start;
  if (len <= maxTrackSec) return [seg];

  const chunkTarget = Math.max(minTrackSec, Math.min(maxTrackSec, 210));
  const out: Segment[] = [];
  let cursor = seg.start;

  while (cursor < seg.end) {
    const remaining = seg.end - cursor;
    if (remaining <= maxTrackSec) {
      if (remaining < minTrackSec && out.length > 0) {
        out[out.length - 1].end = seg.end;
      } else {
        out.push({ start: cursor, end: seg.end });
      }
      break;
    }
    const nextEnd = cursor + chunkTarget;
    out.push({ start: cursor, end: nextEnd });
    cursor = nextEnd;
  }
  return out;
}

export async function sliceAudioPack(
  packAbsPath: string,
  options: SliceOptions,
  onProgress: (progress: number, message: string) => void
): Promise<SlicedTrackResult[]> {
  onProgress(3, 'Analisando duração do pack de áudio...');
  const info = await probeMedia(packAbsPath);
  const totalDuration = info.duration;

  if (totalDuration <= 0) {
    throw new Error('Não foi possível ler a duração do arquivo de áudio.');
  }

  let rawSegments: Segment[] = [];

  if (options.mode === 'fixed') {
    rawSegments = subdivideSegment({ start: 0, end: totalDuration }, options.minTrackSec, options.maxTrackSec);
  } else {
    onProgress(10, `Detectando pausas e transições (silencedetect ${options.noiseDb}dB)...`);
    const { stderr } = await runCommand('ffmpeg', [
      '-hide_banner',
      '-i',
      packAbsPath,
      '-af',
      `silencedetect=noise=${options.noiseDb}dB:d=${options.minSilenceSec}`,
      '-f',
      'null',
      '-',
    ]);

    const silenceStarts: number[] = [];
    const silenceEnds: number[] = [];

    for (const line of stderr.split(/\r?\n/)) {
      const mStart = line.match(/silence_start:\s*([0-9.]+)/);
      if (mStart) silenceStarts.push(Number(mStart[1]));
      const mEnd = line.match(/silence_end:\s*([0-9.]+)/);
      if (mEnd) silenceEnds.push(Number(mEnd[1]));
    }

    let cursor = 0;
    for (let i = 0; i < silenceStarts.length; i++) {
      const sStart = silenceStarts[i];
      if (sStart - cursor >= options.minTrackSec) {
        rawSegments.push({ start: cursor, end: sStart });
      }
      cursor = silenceEnds[i] ?? sStart + options.minSilenceSec;
    }

    if (totalDuration - cursor >= options.minTrackSec) {
      rawSegments.push({ start: cursor, end: totalDuration });
    }

    // If no segments found (e.g. shorter than minTrackSec or all-in-one continuous audio)
    if (rawSegments.length === 0) {
      rawSegments.push({ start: 0, end: totalDuration });
    }

    if (options.mode === 'hybrid') {
      const subdivided: Segment[] = [];
      for (const seg of rawSegments) {
        subdivided.push(...subdivideSegment(seg, options.minTrackSec, options.maxTrackSec));
      }
      rawSegments = subdivided;
    }
  }

  const results: SlicedTrackResult[] = [];
  const total = rawSegments.length;

  for (let i = 0; i < total; i++) {
    const seg = rawSegments[i];
    const dur = Math.max(1, seg.end - seg.start);
    const trackId = uuidv4();
    const outAbs = path.join(DIRS.tracks, `${trackId}.mp3`);
    const fadeOutStart = Math.max(0, dur - 0.5);

    const pct = 20 + Math.round(((i + 1) / total) * 78);
    onProgress(pct, `Exportando faixa ${i + 1} de ${total}...`);

    const af =
      dur > 1.5
        ? `afade=t=in:st=0:d=0.35,afade=t=out:st=${fadeOutStart.toFixed(3)}:d=0.5`
        : 'anull';

    await runCommand('ffmpeg', [
      '-hide_banner',
      '-y',
      '-ss',
      seg.start.toFixed(3),
      '-t',
      dur.toFixed(3),
      '-i',
      packAbsPath,
      '-vn',
      '-af',
      af,
      '-c:a',
      'libmp3lame',
      '-b:a',
      '192k',
      '-ar',
      '44100',
      '-ac',
      '2',
      outAbs,
    ]);

    const probed = await probeMedia(outAbs);
    const numStr = String(i + 1).padStart(2, '0');
    const title = `${options.namePrefix.trim() || 'Faixa'} #${numStr}`;

    results.push({
      id: trackId,
      title,
      filePath: toDataRelPath(outAbs),
      durationSec: probed.duration || dur,
    });
  }

  return results;
}

function buildAudioFxFilter(audioSettings: AudioSettingsConfig): string {
  const filters: string[] = [];
  if (audioSettings.audioFx === 'lofi_warm') {
    filters.push('highpass=f=70', 'lowpass=f=4600');
  } else if (audioSettings.audioFx === 'slowed_reverb') {
    filters.push('asetrate=44100*0.92', 'aresample=44100', 'aecho=0.8:0.85:45:0.35');
  } else if (audioSettings.audioFx === 'vintage_50s') {
    filters.push('highpass=f=180', 'lowpass=f=5200', 'acompressor=threshold=-18dB:ratio=3:attack=20:release=250');
  }

  if (audioSettings.normalizeLoudness) {
    filters.push('dynaudnorm=f=150:g=15');
  }

  return filters.length > 0 ? filters.join(',') : 'anull';
}

async function crossfadePair(fileA: string, fileB: string, fadeSec: number, outFile: string): Promise<void> {
  await runCommand('ffmpeg', [
    '-hide_banner',
    '-y',
    '-i',
    fileA,
    '-i',
    fileB,
    '-filter_complex',
    `[0:a][1:a]acrossfade=d=${fadeSec.toFixed(2)}:c1=tri:c2=tri[aout]`,
    '-map',
    '[aout]',
    '-c:a',
    'aac',
    '-b:a',
    '256k',
    '-ar',
    '48000',
    '-ac',
    '2',
    outFile,
  ]);
}

function buildColorGradeFilter(grade: VisualEffectsConfig['colorGrade']): string | null {
  switch (grade) {
    case 'noir_90s':
      return 'eq=contrast=1.18:brightness=-0.04:saturation=0.58,colorbalance=rs=-0.04:bs=0.08:rm=-0.03:bm=0.05';
    case 'blue_hour':
      return 'eq=contrast=1.08:brightness=-0.05:saturation=0.82,colorbalance=rs=-0.06:gs=-0.01:bs=0.14:bm=0.10';
    case 'ps2_midnight':
      return 'eq=contrast=1.16:brightness=-0.02:saturation=1.22,colorbalance=bs=0.10:gs=0.02:rs=-0.03';
    case 'dark_fantasy_ps2':
      return 'eq=contrast=1.20:brightness=-0.06:saturation=0.85,colorbalance=rs=0.06:gs=-0.04:bs=0.08';
    case 'vintage_50s':
      return 'eq=contrast=1.08:brightness=0.01:saturation=0.92,colorbalance=rs=0.08:gs=0.03:bs=-0.08';
    case 'none':
    default:
      return null;
  }
}

export interface RenderResult {
  outputVideoPath: string;
  thumbnailPath: string;
  outputSizeBytes: number;
  actualDurationSec: number;
  chaptersText: string;
  chapterEntries: Array<{ trackId: string; startSec: number; durationSec: number }>;
}

export async function renderMusicVideo(
  video: VideoRow,
  tracks: TrackRow[],
  mediaAsset: MediaAssetRow,
  overlayAsset: MediaAssetRow | null,
  ambientAsset: MediaAssetRow | null,
  effects: VisualEffectsConfig,
  audioSettings: AudioSettingsConfig,
  onProgress: (progress: number, message: string) => void
): Promise<RenderResult> {
  if (tracks.length === 0) {
    throw new Error('Adicione ao menos 1 música ao card antes de renderizar.');
  }

  const jobTmpDir = path.join(DIRS.tmp, video.id);
  const renderOutDir = path.join(DIRS.renders, video.id);
  fs.rmSync(jobTmpDir, { recursive: true, force: true });
  fs.mkdirSync(jobTmpDir, { recursive: true });
  fs.mkdirSync(renderOutDir, { recursive: true });

  try {
    // 1. Prepare normalized tracks (cached per unique track ID inside jobTmpDir)
    const fxFilter = buildAudioFxFilter(audioSettings);
    const preparedMap = new Map<string, { file: string; duration: number }>();

    for (let i = 0; i < tracks.length; i++) {
      const tr = tracks[i];
      if (!preparedMap.has(tr.id)) {
        const srcAbs = safeResolveDataPath(tr.file_path);
        if (!fs.existsSync(srcAbs)) {
          throw new Error(`Arquivo de áudio ausente para faixa "${tr.title}": ${tr.file_path}`);
        }
        const prepOut = path.join(jobTmpDir, `prep_${preparedMap.size}.m4a`);
        onProgress(
          4 + Math.round((i / tracks.length) * 20),
          `Normalizando faixa ${i + 1}/${tracks.length}: ${tr.title}`
        );
        await runCommand('ffmpeg', [
          '-hide_banner',
          '-y',
          '-i',
          srcAbs,
          '-vn',
          '-af',
          fxFilter,
          '-c:a',
          'aac',
          '-b:a',
          '256k',
          '-ar',
          '48000',
          '-ac',
          '2',
          prepOut,
        ]);
        const probed = await probeMedia(prepOut);
        preparedMap.set(tr.id, { file: prepOut, duration: probed.duration || tr.duration_sec });
      }
    }

    // 2. Concatenate or crossfade tracks
    const crossfadeSec = Math.max(0, Math.min(8, audioSettings.crossfadeSec || 0));
    const chapterEntries: Array<{ trackId: string; title: string; startSec: number; durationSec: number }> = [];
    let mergedAudioAbs = '';

    let cursor = 0;
    for (let i = 0; i < tracks.length; i++) {
      const tr = tracks[i];
      const prep = preparedMap.get(tr.id)!;
      const prevDur = i > 0 ? preparedMap.get(tracks[i - 1].id)!.duration : 999;
      const safeFade = i > 0 && crossfadeSec > 0 ? Math.min(crossfadeSec, prep.duration / 3, prevDur / 3) : 0;
      const startSec = Math.max(0, cursor - safeFade);
      chapterEntries.push({
        trackId: tr.id,
        title: tr.title,
        startSec,
        durationSec: prep.duration,
      });
      cursor = startSec + prep.duration;
    }

    onProgress(28, 'Mixando faixas do vídeo...');

    if (tracks.length === 1) {
      mergedAudioAbs = preparedMap.get(tracks[0].id)!.file;
    } else if (crossfadeSec <= 0) {
      const listPath = path.join(jobTmpDir, 'concat_list.txt');
      const lines = tracks.map((t) => {
        const f = preparedMap.get(t.id)!.file.replace(/\\/g, '/').replace(/'/g, "'\\''");
        return `file '${f}'`;
      });
      fs.writeFileSync(listPath, lines.join('\n'), 'utf-8');
      mergedAudioAbs = path.join(jobTmpDir, 'merged_raw.m4a');
      await runCommand('ffmpeg', [
        '-hide_banner',
        '-y',
        '-f',
        'concat',
        '-safe',
        '0',
        '-i',
        listPath,
        '-c:a',
        'aac',
        '-b:a',
        '192k',
        '-ar',
        '48000',
        '-ac',
        '2',
        mergedAudioAbs,
      ]);
    } else {
      // Iterative pairwise crossfade keeps memory flat and avoids complex graph limits
      let currentFile = preparedMap.get(tracks[0].id)!.file;
      let currentDur = preparedMap.get(tracks[0].id)!.duration;
      for (let i = 1; i < tracks.length; i++) {
        const nextPrep = preparedMap.get(tracks[i].id)!;
        const safeFade = Math.max(0.2, Math.min(crossfadeSec, currentDur / 3, nextPrep.duration / 3));
        const stepOut = path.join(jobTmpDir, `xfade_${i}.m4a`);
        onProgress(
          28 + Math.round((i / tracks.length) * 12),
          `Aplicando crossfade (${i}/${tracks.length - 1})...`
        );
        await crossfadePair(currentFile, nextPrep.file, safeFade, stepOut);
        if (i > 1 && fs.existsSync(currentFile)) {
          fs.unlinkSync(currentFile);
        }
        currentFile = stepOut;
        currentDur = Math.max(1, currentDur + nextPrep.duration - safeFade);
      }
      mergedAudioAbs = currentFile;
    }

    // 3. Optional ambient bed mix
    const mixAudioAbs = path.join(jobTmpDir, 'mix.m4a');
    const mergedProbe = await probeMedia(mergedAudioAbs);
    const totalMixDur = mergedProbe.duration || cursor;
    const ambVol = Math.max(0.01, Math.min(1, audioSettings.ambientVolume || 0.14));

    if (ambientAsset) {
      onProgress(42, 'Aplicando camada ambiente personalizada...');
      const ambAbs = safeResolveDataPath(ambientAsset.file_path);
      await runCommand('ffmpeg', [
        '-hide_banner',
        '-y',
        '-i',
        mergedAudioAbs,
        '-stream_loop',
        '-1',
        '-i',
        ambAbs,
        '-filter_complex',
        `[1:a]aresample=48000,aformat=channel_layouts=stereo,volume=${ambVol.toFixed(2)}[amb];[0:a][amb]amix=inputs=2:duration=first:dropout_transition=2:normalize=0[aout]`,
        '-map',
        '[aout]',
        '-c:a',
        'aac',
        '-b:a',
        '192k',
        '-ar',
        '48000',
        '-ac',
        '2',
        mixAudioAbs,
      ]);
    } else if (audioSettings.proceduralAmbient && audioSettings.proceduralAmbient !== 'none') {
      onProgress(42, `Gerando ambiência (${audioSettings.proceduralAmbient})...`);
      const durStr = Math.ceil(totalMixDur + 2).toString();
      let ambChain = `anoisesrc=color=pink:duration=${durStr}:sample_rate=48000,highpass=f=350,lowpass=f=3600,aecho=0.6:0.4:25:0.2`;
      if (audioSettings.proceduralAmbient === 'vinyl_warm') {
        ambChain = `anoisesrc=color=brown:duration=${durStr}:sample_rate=48000,highpass=f=220,lowpass=f=2200`;
      } else if (audioSettings.proceduralAmbient === 'night_wind') {
        ambChain = `anoisesrc=color=brown:duration=${durStr}:sample_rate=48000,lowpass=f=600`;
      }

      await runCommand('ffmpeg', [
        '-hide_banner',
        '-y',
        '-i',
        mergedAudioAbs,
        '-filter_complex',
        `${ambChain},volume=${ambVol.toFixed(2)}[amb];[0:a][amb]amix=inputs=2:duration=first:dropout_transition=2:normalize=0[aout]`,
        '-map',
        '[aout]',
        '-c:a',
        'aac',
        '-b:a',
        '192k',
        '-ar',
        '48000',
        '-ac',
        '2',
        mixAudioAbs,
      ]);
    } else {
      fs.copyFileSync(mergedAudioAbs, mixAudioAbs);
    }

    // 4. Pre-render short seamless visual loop (1920x1080 @ 24fps)
    onProgress(52, 'Pré-renderizando loop visual com filtros FFmpeg...');
    const mediaAbs = safeResolveDataPath(mediaAsset.file_path);
    const loopDur = Math.max(6, Math.min(30, effects.loopDurationSec || 12));
    const fps = 24;
    const totalFrames = loopDur * fps;
    const visualLoopAbs = path.join(jobTmpDir, 'visual_loop.mp4');

    const vFilters: string[] = [];
    if (mediaAsset.kind === 'image') {
      if (effects.slowZoom) {
        // Breathing sine-wave zoom returns cleanly to exact 1.02 scale at end of loop
        vFilters.push(
          `scale=2560:1440:force_original_aspect_ratio=increase`,
          `crop=2560:1440`,
          `zoompan=z='1.02+0.02*sin(2*PI*on/${totalFrames})':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=${totalFrames}:s=1920x1080:fps=${fps}`
        );
      } else {
        vFilters.push(`scale=1920:1080:force_original_aspect_ratio=increase`, `crop=1920:1080`, `fps=${fps}`);
      }
    } else {
      vFilters.push(`scale=1920:1080:force_original_aspect_ratio=increase`, `crop=1920:1080`, `fps=${fps}`);
    }

    const gradeFilter = buildColorGradeFilter(effects.colorGrade);
    if (gradeFilter) vFilters.push(gradeFilter);

    if (effects.ps1Retro) {
      vFilters.push('scale=640:360:flags=neighbor', 'scale=1920:1080:flags=neighbor');
    }
    if (effects.vhsCrt) {
      vFilters.push('drawgrid=w=0:h=4:t=1:c=black@0.22', 'rgbashift=rh=-2:bh=2');
    }
    if (effects.filmGrain) {
      vFilters.push('noise=alls=14:allf=t+u');
    }
    if (effects.vignette) {
      vFilters.push('vignette=PI/4');
    }

    const visualArgs: string[] = ['-hide_banner', '-y'];
    if (mediaAsset.kind === 'image') {
      if (!effects.slowZoom) {
        visualArgs.push('-loop', '1', '-t', String(loopDur));
      }
      visualArgs.push('-i', mediaAbs);
    } else {
      visualArgs.push('-stream_loop', '-1', '-t', String(loopDur), '-i', mediaAbs);
    }

    if (overlayAsset) {
      const ovAbs = safeResolveDataPath(overlayAsset.file_path);
      const ovOpacity = Math.max(0.05, Math.min(0.95, effects.overlayOpacity || 0.3));
      if (overlayAsset.kind === 'image') {
        visualArgs.push('-loop', '1', '-t', String(loopDur), '-i', ovAbs);
      } else {
        visualArgs.push('-stream_loop', '-1', '-t', String(loopDur), '-i', ovAbs);
      }
      const baseChain = `[0:v]${vFilters.join(',')},format=rgb24[base]`;
      const ovChain = `[1:v]scale=1920:1080:force_original_aspect_ratio=increase,crop=1920:1080,fps=${fps},format=rgb24[ov]`;
      const blendChain = `[base][ov]blend=all_mode=screen:all_opacity=${ovOpacity.toFixed(2)},format=yuv420p[vout]`;
      visualArgs.push('-filter_complex', `${baseChain};${ovChain};${blendChain}`, '-map', '[vout]');
    } else {
      visualArgs.push('-vf', `${vFilters.join(',')},format=yuv420p`);
    }

    visualArgs.push(
      '-t',
      String(loopDur),
      '-an',
      '-c:v',
      'libx264',
      '-preset',
      'veryfast',
      '-crf',
      '20',
      '-pix_fmt',
      'yuv420p',
      visualLoopAbs
    );

    await runCommand('ffmpeg', visualArgs);

    // 5. Generate thumbnail from rendered visual loop
    onProgress(76, 'Gerando thumbnail 1280x720...');
    const thumbAbs = path.join(renderOutDir, 'thumbnail.jpg');
    await runCommand('ffmpeg', [
      '-hide_banner',
      '-y',
      '-ss',
      '0.1',
      '-i',
      visualLoopAbs,
      '-vframes',
      '1',
      '-vf',
      'scale=1280:720',
      '-q:v',
      '2',
      thumbAbs,
    ]);

    // 6. Fast mux loop + full audio mix
    onProgress(84, 'Montando MP4 final (-c:v copy)...');
    const finalVideoAbs = path.join(renderOutDir, 'final.mp4');
    await runCommand('ffmpeg', [
      '-hide_banner',
      '-y',
      '-stream_loop',
      '-1',
      '-i',
      visualLoopAbs,
      '-i',
      mixAudioAbs,
      '-map',
      '0:v:0',
      '-map',
      '1:a:0',
      '-c:v',
      'copy',
      '-c:a',
      'copy',
      '-shortest',
      '-movflags',
      '+faststart',
      finalVideoAbs,
    ]);

    const finalProbe = await probeMedia(finalVideoAbs);
    const stat = fs.statSync(finalVideoAbs);
    const chaptersText = buildChaptersText(chapterEntries.map((c) => ({ title: c.title, startSec: c.startSec })));

    // Write human-readable metadata package alongside final.mp4
    fs.writeFileSync(
      path.join(renderOutDir, 'metadata.json'),
      JSON.stringify(
        {
          videoId: video.id,
          title: video.title,
          description: video.description,
          tags: video.tags,
          chaptersText,
          aiDisclosed: Boolean(video.ai_disclosed),
          durationSec: finalProbe.duration || totalMixDur,
        },
        null,
        2
      ),
      'utf-8'
    );

    fs.writeFileSync(
      path.join(renderOutDir, 'metadata.txt'),
      [
        `TÍTULO:\n${video.title}`,
        `DESCRIÇÃO:\n${video.description}`,
        `CAPÍTULOS:\n${chaptersText}`,
        `TAGS:\n${video.tags}`,
        `CONTEÚDO SINTÉTICO / IA: ${video.ai_disclosed ? 'Sim (marcar no YouTube Studio)' : 'Não'}`,
      ].join('\n\n---\n\n'),
      'utf-8'
    );

    onProgress(98, 'Finalizando pacote...');

    return {
      outputVideoPath: toDataRelPath(finalVideoAbs),
      thumbnailPath: toDataRelPath(thumbAbs),
      outputSizeBytes: stat.size,
      actualDurationSec: finalProbe.duration || totalMixDur,
      chaptersText,
      chapterEntries: chapterEntries.map((c) => ({
        trackId: c.trackId,
        startSec: c.startSec,
        durationSec: c.durationSec,
      })),
    };
  } finally {
    fs.rmSync(jobTmpDir, { recursive: true, force: true });
  }
}
