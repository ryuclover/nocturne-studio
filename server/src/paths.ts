import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Workspace root is two levels up from server/src or server/dist
export const PROJECT_ROOT = path.resolve(__dirname, '..', '..');

export const DATA_DIR = process.env.DATA_DIR
  ? path.resolve(process.env.DATA_DIR)
  : path.join(PROJECT_ROOT, 'data');

export const DIRS = {
  data: DATA_DIR,
  packs: path.join(DATA_DIR, 'uploads', 'packs'),
  tracks: path.join(DATA_DIR, 'uploads', 'tracks'),
  media: path.join(DATA_DIR, 'uploads', 'media'),
  overlays: path.join(DATA_DIR, 'uploads', 'overlays'),
  ambient: path.join(DATA_DIR, 'uploads', 'ambient'),
  renders: path.join(DATA_DIR, 'renders'),
  tmp: path.join(DATA_DIR, 'tmp'),
} as const;

export function ensureDataDirs(): void {
  for (const dir of Object.values(DIRS)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

/**
 * Resolves a relative path stored in SQLite inside DATA_DIR and prevents directory traversal.
 */
export function safeResolveDataPath(relPath: string): string {
  const cleaned = relPath.replace(/\\/g, '/').replace(/^\/+/, '');
  const resolved = path.resolve(DATA_DIR, cleaned);
  const normalizedData = path.resolve(DATA_DIR) + path.sep;
  if (resolved !== path.resolve(DATA_DIR) && !resolved.startsWith(normalizedData)) {
    throw new Error(`Invalid data path outside DATA_DIR: ${relPath}`);
  }
  return resolved;
}

export function toDataRelPath(absPath: string): string {
  const rel = path.relative(DATA_DIR, absPath);
  if (rel.startsWith('..') || path.isAbsolute(rel)) {
    throw new Error(`Path is not inside DATA_DIR: ${absPath}`);
  }
  return rel.replace(/\\/g, '/');
}
