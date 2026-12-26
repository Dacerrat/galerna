// Temporary folders for the headless Edge scripts, and their cleanup.
// Edge profiles weigh hundreds of MB, so none may be left behind in the temp folder.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const OURS = /^galerna-(bench|gpubench|demo|frames)-/;
const DAY = 24 * 60 * 60 * 1000;

async function remove(dir) {
  try {
    // Edge keeps files locked for a moment after it closes: retry for a while.
    await fs.promises.rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  } catch (err) {
    console.warn(`Could not delete ${dir} (${err.code})`);
  }
}

/** Deletes what interrupted runs (Ctrl+C, crash) left more than a day ago. */
export async function sweepOldTemp() {
  const tmp = os.tmpdir();
  for (const name of fs.readdirSync(tmp)) {
    if (!OURS.test(name)) continue;
    const dir = path.join(tmp, name);
    const stat = fs.statSync(dir, { throwIfNoEntry: false });
    if (stat?.isDirectory() && Date.now() - stat.mtimeMs > DAY) await remove(dir);
  }
}

/** Closes Edge with all its child processes and deletes the given folders. Safe to call twice. */
export async function closeEdge(child, ...dirs) {
  if (child.pid && child.exitCode === null && child.signalCode === null) {
    if (process.platform === 'win32') spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
    else child.kill('SIGKILL');
  }
  for (const dir of dirs) await remove(dir);
}
