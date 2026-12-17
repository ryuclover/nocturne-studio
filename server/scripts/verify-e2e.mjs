import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'nocturne-e2e-'));
const dataDir = path.join(tempRoot, 'data');
process.env.DATA_DIR = dataDir;

const { startServer } = await import('../dist/index.js');
const port = 3499;
const baseUrl = `http://127.0.0.1:${port}`;
const server = startServer(port);

async function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function pollJob(jobId) {
  for (let i = 0; i < 120; i++) {
    const res = await fetch(`${baseUrl}/api/jobs/${jobId}`);
    assert.equal(res.status, 200);
    const { job } = await res.json();
    if (job.status === 'completed') return job;
    if (job.status === 'failed') throw new Error(`Job ${jobId} failed: ${job.error}`);
    await sleep(500);
  }
  throw new Error(`Job ${jobId} timed out`);
}

try {
  console.log('1. Checking /api/system/status & root frontend...');
  const rootRes = await fetch(`${baseUrl}/`);
  assert.equal(rootRes.status, 200);
  const rootHtml = await rootRes.text();
  assert.ok(rootHtml.includes('Nocturne Studio'), 'Frontend HTML should include Nocturne Studio');

  const statusRes = await fetch(`${baseUrl}/api/system/status`);
  assert.equal(statusRes.status, 200);
  const statusJson = await statusRes.json();
  assert.equal(statusJson.ok, true);
  assert.equal(statusJson.counts.channels, 0);

  const createChanRes = await fetch(`${baseUrl}/api/channels`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'E2E Test Channel', presetId: 'blue_hour_ambient' }),
  });
  assert.equal(createChanRes.status, 201);
  const { channel } = await createChanRes.json();
  console.log(`   Created test channel: ${channel.name} (${channel.id})`);

  console.log('2. Generating synthetic 22s multi-track audio pack + test cover image with ffmpeg...');
  const packPath = path.join(tempRoot, 'test_pack.mp3');
  const imgPath = path.join(tempRoot, 'test_cover.jpg');

  // 3 distinct 6s tones separated by 2s silences = 22s total
  execFileSync('ffmpeg', [
    '-hide_banner',
    '-y',
    '-f', 'lavfi', '-t', '6', '-i', 'sine=frequency=220:sample_rate=44100',
    '-f', 'lavfi', '-t', '2', '-i', 'anullsrc=channel_layout=stereo:sample_rate=44100',
    '-f', 'lavfi', '-t', '6', '-i', 'sine=frequency=330:sample_rate=44100',
    '-f', 'lavfi', '-t', '2', '-i', 'anullsrc=channel_layout=stereo:sample_rate=44100',
    '-f', 'lavfi', '-t', '6', '-i', 'sine=frequency=440:sample_rate=44100',
    '-filter_complex', '[0:a]aformat=channel_layouts=stereo[a0];[2:a]aformat=channel_layouts=stereo[a2];[4:a]aformat=channel_layouts=stereo[a4];[a0][1:a][a2][3:a][a4]concat=n=5:v=0:a=1[out]',
    '-map', '[out]',
    '-c:a', 'libmp3lame', '-b:a', '128k',
    packPath,
  ]);

  execFileSync('ffmpeg', [
    '-hide_banner',
    '-y',
    '-f', 'lavfi', '-i', 'testsrc=size=1280x720:rate=1',
    '-vframes', '1',
    imgPath,
  ]);

  console.log('3. Testing POST /api/tracks/slice...');
  const sliceFd = new FormData();
  sliceFd.append('channelId', channel.id);
  sliceFd.append('mode', 'hybrid');
  sliceFd.append('noiseDb', '-35');
  sliceFd.append('minSilenceSec', '1.2');
  sliceFd.append('minTrackSec', '3');
  sliceFd.append('maxTrackSec', '30');
  sliceFd.append('namePrefix', 'E2E Nocturne');
  sliceFd.append('file', new Blob([fs.readFileSync(packPath)], { type: 'audio/mpeg' }), 'test_pack.mp3');

  const sliceRes = await fetch(`${baseUrl}/api/tracks/slice`, { method: 'POST', body: sliceFd });
  assert.equal(sliceRes.status, 202);
  const { job: sliceJob } = await sliceRes.json();
  const completedSlice = await pollJob(sliceJob.id);
  const sliceResult = JSON.parse(completedSlice.result_json);
  assert.equal(sliceResult.slicedCount, 3, `Expected 3 sliced tracks, got ${sliceResult.slicedCount}`);
  console.log(`   Sliced ${sliceResult.slicedCount} tracks cleanly!`);

  console.log('4. Testing POST /api/media/upload...');
  const mediaFd = new FormData();
  mediaFd.append('channelId', channel.id);
  mediaFd.append('kind', 'image');
  mediaFd.append('files', new Blob([fs.readFileSync(imgPath)], { type: 'image/jpeg' }), 'test_cover.jpg');
  const mediaRes = await fetch(`${baseUrl}/api/media/upload`, { method: 'POST', body: mediaFd });
  assert.equal(mediaRes.status, 201);
  const { media } = await mediaRes.json();
  assert.equal(media.length, 1);

  console.log('5. Testing POST /api/videos (autoPickTracks + autoGenerateSeo)...');
  const vidRes = await fetch(`${baseUrl}/api/videos`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      channelId: channel.id,
      targetDurationSec: 15,
      mediaAssetId: media[0].id,
      autoPickTracks: true,
      autoGenerateSeo: true,
      effects: {
        colorGrade: 'noir_90s',
        slowZoom: true,
        vhsCrt: true,
        ps1Retro: false,
        filmGrain: true,
        vignette: true,
        overlayOpacity: 0.3,
        loopDurationSec: 6,
      },
      audioSettings: {
        crossfadeSec: 1,
        proceduralAmbient: 'rain_soft',
        ambientVolume: 0.14,
        audioFx: 'none',
        normalizeLoudness: true,
      },
    }),
  });
  assert.equal(vidRes.status, 201);
  const { video: createdVideo } = await vidRes.json();
  assert.ok(createdVideo.tracks.length >= 2, 'Expected auto-picked tracks');
  assert.ok(createdVideo.chaptersText.includes('00:00'), 'Expected chapters starting at 00:00');

  console.log('6. Testing POST /api/videos/:id/render...');
  const renderRes = await fetch(`${baseUrl}/api/videos/${createdVideo.id}/render`, { method: 'POST' });
  assert.equal(renderRes.status, 202);
  const { job: renderJob } = await renderRes.json();
  await pollJob(renderJob.id);

  const videosAfterRes = await fetch(`${baseUrl}/api/videos?channelId=${channel.id}`);
  const { videos: videosAfter } = await videosAfterRes.json();
  const rendered = videosAfter.find((v) => v.id === createdVideo.id);
  assert.equal(rendered.status, 'review');
  assert.ok(rendered.outputVideoPath, 'Expected outputVideoPath');
  assert.ok(rendered.thumbnailPath, 'Expected thumbnailPath');

  const finalMp4Abs = path.join(dataDir, rendered.outputVideoPath);
  const thumbAbs = path.join(dataDir, rendered.thumbnailPath);
  assert.ok(fs.existsSync(finalMp4Abs), 'final.mp4 should exist');
  assert.ok(fs.existsSync(thumbAbs), 'thumbnail.jpg should exist');

  // Verify final.mp4 streams via ffprobe
  const probeOut = execFileSync('ffprobe', [
    '-v', 'error', '-print_format', 'json', '-show_streams', '-show_format', finalMp4Abs,
  ]).toString('utf-8');
  const probe = JSON.parse(probeOut);
  const vStream = probe.streams.find((s) => s.codec_type === 'video');
  const aStream = probe.streams.find((s) => s.codec_type === 'audio');
  assert.equal(vStream.width, 1920);
  assert.equal(vStream.height, 1080);
  assert.equal(vStream.codec_name, 'h264');
  assert.equal(aStream.codec_name, 'aac');
  console.log(`   Rendered MP4 verified: 1920x1080 H.264 + AAC, duration=${Number(probe.format.duration).toFixed(1)}s`);

  console.log('7. Testing HTTP Range streaming (206 Partial Content)...');
  const rangeRes = await fetch(`${baseUrl}/api/files/${rendered.outputVideoPath}`, {
    headers: { Range: 'bytes=0-1023' },
  });
  assert.equal(rangeRes.status, 206);
  const buf = await rangeRes.arrayBuffer();
  assert.equal(buf.byteLength, 1024);

  console.log('8. Testing Published + auto MP4 cleanup...');
  const pubRes = await fetch(`${baseUrl}/api/videos/${createdVideo.id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ status: 'published', cleanMp4: true }),
  });
  assert.equal(pubRes.status, 200);
  const pubJson = await pubRes.json();
  assert.equal(pubJson.video.status, 'published');
  assert.equal(pubJson.video.mp4Cleaned, true);
  assert.ok(pubJson.freedBytes > 0, 'Expected freedBytes > 0');
  assert.equal(fs.existsSync(finalMp4Abs), false, 'final.mp4 should be removed after cleanup');
  assert.equal(fs.existsSync(thumbAbs), true, 'thumbnail.jpg should remain preserved');

  console.log('\nALL E2E CHECKS PASSED!');
} finally {
  await new Promise((resolve) => server.close(() => resolve()));
  fs.rmSync(tempRoot, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}
