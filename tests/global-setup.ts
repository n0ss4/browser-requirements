import { execFileSync } from 'node:child_process';
import path from 'node:path';

/** Builds dist/ once before all tests; CLI integration tests run the built binary. */
export default function setup(): void {
  execFileSync('pnpm', ['build'], { cwd: path.join(import.meta.dirname, '..'), stdio: 'inherit', shell: process.platform === 'win32' });
}
