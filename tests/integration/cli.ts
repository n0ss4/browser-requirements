import { execFileSync, spawnSync } from 'node:child_process';
import path from 'node:path';
import { FIXTURES } from '../helpers.js';

export const ROOT = path.join(import.meta.dirname, '..', '..');
const CLI = path.join(ROOT, 'dist', 'bin', 'cli.js');

export function run(args: string[], cwd = FIXTURES) {
  const result = spawnSync(process.execPath, [CLI, ...args], { cwd, encoding: 'utf8', env: { ...process.env, NO_COLOR: '1', BROWSERSLIST: '' } });
  return { code: result.status, stdout: result.stdout, stderr: result.stderr };
}

export function build(): void {
  execFileSync('pnpm', ['build'], { cwd: ROOT, stdio: 'ignore', shell: process.platform === 'win32' });
}
