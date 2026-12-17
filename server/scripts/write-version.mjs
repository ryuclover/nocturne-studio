import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRoot = path.resolve(__dirname, '..', '..');
const outPath = path.join(projectRoot, 'server', 'version.json');

let commit = 'dev';
let commitCount = 0;

try {
  commit = execSync('git rev-parse --short HEAD', { cwd: projectRoot, stdio: ['ignore', 'pipe', 'ignore'] })
    .toString('utf-8')
    .trim();
  commitCount = Number(
    execSync('git rev-list --count HEAD', { cwd: projectRoot, stdio: ['ignore', 'pipe', 'ignore'] })
      .toString('utf-8')
      .trim()
  ) || 0;
} catch {
  // Outside git repo; keep defaults
}

const payload = {
  commit,
  commitCount,
  builtAt: new Date().toISOString(),
};

fs.writeFileSync(outPath, JSON.stringify(payload, null, 2) + '\n', 'utf-8');
console.log(`[Nocturne Studio] version.json -> #${commitCount} (${commit})`);
