import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { DIRS, ensureDataDirs } from './paths.js';

let _db: DatabaseSync | null = null;

export function getDb(): DatabaseSync {
  if (_db) return _db;
  ensureDataDirs();
  const dbPath = path.join(DIRS.data, 'studio.db');
  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');
  initSchema(db);
  recoverOrphanedJobs(db);
  _db = db;
  return db;
}

export function closeDb(): void {
  if (_db) {
    _db.close();
    _db = null;
  }
}

function initSchema(db: DatabaseSync): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS channels (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      handle TEXT NOT NULL DEFAULT '',
      preset_id TEXT NOT NULL,
      color TEXT NOT NULL DEFAULT '#6366f1',
      language TEXT NOT NULL DEFAULT 'en',
      target_duration_min INTEGER NOT NULL DEFAULT 90,
      default_effects_json TEXT NOT NULL,
      seo_template_json TEXT NOT NULL,
      auto_clean_on_publish INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS tracks (
      id TEXT PRIMARY KEY,
      channel_id TEXT NOT NULL REFERENCES channels(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      file_path TEXT NOT NULL,
      duration_sec REAL NOT NULL DEFAULT 0,
      source_pack_name TEXT,
      tags TEXT NOT NULL DEFAULT '',
      energy TEXT NOT NULL DEFAULT 'medium',
      usage_count INTEGER NOT NULL DEFAULT 0,
      last_used_at TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS media_assets (
      id TEXT PRIMARY KEY,
      channel_id TEXT NOT NULL REFERENCES channels(id) ON DELETE CASCADE,
      kind TEXT NOT NULL CHECK (kind IN ('image', 'video_loop', 'overlay', 'ambient')),
      name TEXT NOT NULL,
      file_path TEXT NOT NULL,
      duration_sec REAL NOT NULL DEFAULT 0,
      width INTEGER NOT NULL DEFAULT 0,
      height INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS videos (
      id TEXT PRIMARY KEY,
      channel_id TEXT NOT NULL REFERENCES channels(id) ON DELETE CASCADE,
      status TEXT NOT NULL CHECK (status IN ('queue', 'rendering', 'review', 'ready', 'published')),
      position INTEGER NOT NULL DEFAULT 1,
      scheduled_for TEXT,
      title TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      tags TEXT NOT NULL DEFAULT '',
      chapters_text TEXT NOT NULL DEFAULT '',
      ai_disclosed INTEGER NOT NULL DEFAULT 1,
      target_duration_sec INTEGER NOT NULL DEFAULT 3600,
      actual_duration_sec REAL NOT NULL DEFAULT 0,
      media_asset_id TEXT REFERENCES media_assets(id) ON DELETE SET NULL,
      overlay_asset_id TEXT REFERENCES media_assets(id) ON DELETE SET NULL,
      ambient_asset_id TEXT REFERENCES media_assets(id) ON DELETE SET NULL,
      effects_json TEXT NOT NULL,
      audio_settings_json TEXT NOT NULL,
      output_video_path TEXT,
      thumbnail_path TEXT,
      output_size_bytes INTEGER NOT NULL DEFAULT 0,
      mp4_cleaned INTEGER NOT NULL DEFAULT 0,
      youtube_url TEXT,
      error_message TEXT,
      render_progress INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS video_tracks (
      id TEXT PRIMARY KEY,
      video_id TEXT NOT NULL REFERENCES videos(id) ON DELETE CASCADE,
      track_id TEXT NOT NULL REFERENCES tracks(id) ON DELETE CASCADE,
      position INTEGER NOT NULL,
      start_sec REAL NOT NULL DEFAULT 0,
      duration_sec REAL NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS jobs (
      id TEXT PRIMARY KEY,
      type TEXT NOT NULL CHECK (type IN ('slice', 'render', 'import')),
      target_id TEXT NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('pending', 'running', 'completed', 'failed')),
      progress INTEGER NOT NULL DEFAULT 0,
      message TEXT NOT NULL DEFAULT '',
      result_json TEXT,
      error TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_tracks_channel ON tracks(channel_id);
    CREATE INDEX IF NOT EXISTS idx_media_channel ON media_assets(channel_id, kind);
    CREATE INDEX IF NOT EXISTS idx_videos_channel_status ON videos(channel_id, status, position);
    CREATE INDEX IF NOT EXISTS idx_video_tracks_video ON video_tracks(video_id, position);
  `);
  migrateJobsTableIfNeeded(db);
}

function migrateJobsTableIfNeeded(db: DatabaseSync): void {
  const row = db
    .prepare(`SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'jobs'`)
    .get() as { sql?: string } | undefined;
  if (!row?.sql || row.sql.includes("'import'")) return;

  db.exec('BEGIN TRANSACTION;');
  try {
    db.exec(`
      CREATE TABLE jobs_new (
        id TEXT PRIMARY KEY,
        type TEXT NOT NULL CHECK (type IN ('slice', 'render', 'import')),
        target_id TEXT NOT NULL,
        status TEXT NOT NULL CHECK (status IN ('pending', 'running', 'completed', 'failed')),
        progress INTEGER NOT NULL DEFAULT 0,
        message TEXT NOT NULL DEFAULT '',
        result_json TEXT,
        error TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      INSERT INTO jobs_new (id, type, target_id, status, progress, message, result_json, error, created_at, updated_at)
      SELECT id, type, target_id, status, progress, message, result_json, error, created_at, updated_at FROM jobs;
      DROP TABLE jobs;
      ALTER TABLE jobs_new RENAME TO jobs;
    `);
    db.exec('COMMIT;');
  } catch (err) {
    db.exec('ROLLBACK;');
    throw err;
  }
}

function recoverOrphanedJobs(db: DatabaseSync): void {
  const now = new Date().toISOString();
  db.prepare(
    `UPDATE jobs SET status = 'failed', error = 'Interrompido ao reiniciar o servidor (Daytona/Local).', updated_at = ? WHERE status IN ('running', 'pending')`
  ).run(now);
  db.prepare(
    `UPDATE videos SET status = 'queue', error_message = 'Render interrompido no reinício. Clique para re-renderizar.', render_progress = 0, updated_at = ? WHERE status = 'rendering'`
  ).run(now);
}
