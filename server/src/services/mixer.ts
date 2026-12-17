import type { DatabaseSync } from 'node:sqlite';
import type { TrackRow } from '../types.js';

export interface SelectedTrackPlan {
  track: TrackRow;
  startSec: number;
  durationSec: number;
}

function shuffle<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

/**
 * Selects tracks from the channel's pool prioritizing least-used tracks,
 * avoiding repeating the exact opening/sequence of the last 3 videos.
 */
export function selectTracksForMix(
  db: DatabaseSync,
  channelId: string,
  targetDurationSec: number,
  crossfadeSec = 3
): { items: SelectedTrackPlan[]; actualDurationSec: number } {
  const pool = db
    .prepare('SELECT * FROM tracks WHERE channel_id = ? AND duration_sec > 1 ORDER BY usage_count ASC, last_used_at ASC')
    .all(channelId) as unknown as TrackRow[];

  if (pool.length === 0) {
    return { items: [], actualDurationSec: 0 };
  }

  // Get track IDs from the most recent 3 videos of this channel to avoid identical openings
  const recentRows = db
    .prepare(`
      SELECT vt.track_id, v.id as video_id
      FROM video_tracks vt
      JOIN videos v ON v.id = vt.video_id
      WHERE v.channel_id = ?
      ORDER BY v.created_at DESC, vt.position ASC
      LIMIT 30
    `)
    .all(channelId) as Array<{ track_id: string; video_id: string }>;

  const recentSet = new Set(recentRows.slice(0, 10).map((r) => r.track_id));

  // Bucket by usage_count and shuffle inside each bucket for natural variety
  const buckets = new Map<number, TrackRow[]>();
  for (const t of pool) {
    const list = buckets.get(t.usage_count) ?? [];
    list.push(t);
    buckets.set(t.usage_count, list);
  }

  const orderedPool: TrackRow[] = [];
  const sortedCounts = Array.from(buckets.keys()).sort((a, b) => a - b);
  for (const c of sortedCounts) {
    const group = shuffle(buckets.get(c)!);
    // Push tracks not in recent 10 slightly earlier
    group.sort((a, b) => Number(recentSet.has(a.id)) - Number(recentSet.has(b.id)));
    orderedPool.push(...group);
  }

  const chosen: TrackRow[] = [];
  let totalSec = 0;
  let round = 0;

  while (totalSec < targetDurationSec) {
    const roundPool = round === 0 ? orderedPool : shuffle(orderedPool);
    for (const track of roundPool) {
      if (totalSec >= targetDurationSec && chosen.length >= 1) break;
      // Avoid immediate back-to-back duplicate when wrapping around
      if (chosen.length > 0 && chosen[chosen.length - 1].id === track.id && roundPool.length > 1) {
        continue;
      }
      const effectiveFade = chosen.length > 0 ? Math.min(crossfadeSec, Math.max(0, track.duration_sec / 3)) : 0;
      chosen.push(track);
      totalSec += Math.max(1, track.duration_sec - effectiveFade);
    }
    round++;
    if (round > 50) break; // safety guard
  }

  const items: SelectedTrackPlan[] = [];
  let cursor = 0;
  for (let i = 0; i < chosen.length; i++) {
    const t = chosen[i];
    const fade = i > 0 ? Math.min(crossfadeSec, Math.max(0, t.duration_sec / 3)) : 0;
    const startSec = Math.max(0, cursor - fade);
    items.push({
      track: t,
      startSec,
      durationSec: t.duration_sec,
    });
    cursor = startSec + t.duration_sec;
  }

  return { items, actualDurationSec: cursor };
}

export function formatTimestamp(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  if (hrs > 0) {
    return `${hrs}:${pad(mins)}:${pad(secs)}`;
  }
  return `${pad(mins)}:${pad(secs)}`;
}

export function buildChaptersText(items: Array<{ title: string; startSec: number }>): string {
  return items.map((item) => `${formatTimestamp(item.startSec)} ${item.title}`).join('\n');
}
