import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { PROJECT_ROOT } from './paths.js';

export interface AppVersionInfo {
  commit: string;
  commitCount: number;
  builtAt: string;
}

let cachedVersion: AppVersionInfo | null = null;

export function getAppVersion(): AppVersionInfo {
  if (cachedVersion) return cachedVersion;

  const versionFile = path.join(PROJECT_ROOT, 'server', 'version.json');
  if (fs.existsSync(versionFile)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(versionFile, 'utf-8')) as Partial<AppVersionInfo>;
      cachedVersion = {
        commit: parsed.commit || 'dev',
        commitCount: Number(parsed.commitCount) || 0,
        builtAt: parsed.builtAt || '',
      };
      return cachedVersion;
    } catch {
      // fall through
    }
  }

  try {
    const commit = execSync('git rev-parse --short HEAD', { cwd: PROJECT_ROOT, stdio: ['ignore', 'pipe', 'ignore'] })
      .toString('utf-8')
      .trim();
    const commitCount =
      Number(
        execSync('git rev-list --count HEAD', { cwd: PROJECT_ROOT, stdio: ['ignore', 'pipe', 'ignore'] })
          .toString('utf-8')
          .trim()
      ) || 0;
    cachedVersion = { commit, commitCount, builtAt: '' };
    return cachedVersion;
  } catch {
    cachedVersion = { commit: 'dev', commitCount: 0, builtAt: '' };
    return cachedVersion;
  }
}
