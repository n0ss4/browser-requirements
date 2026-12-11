import { execFileSync } from 'node:child_process';
import { Ajv2020 } from 'ajv/dist/2020.js';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { history } from '../../src/analysis/history.js';
import type { History } from '../../src/model/types.js';
import { run } from './cli.js';

let dir: string;
const commits: string[] = [];

function git(args: string[], date?: string) {
  // An empty config file, not os.devNull: git on Windows can't read \\.\nul as a config file.
  const empty = path.join(dir, '..', `${path.basename(dir)}.gitconfig`);
  if (!fs.existsSync(empty)) fs.writeFileSync(empty, '');
  const env = { ...process.env, GIT_CONFIG_GLOBAL: empty, GIT_CONFIG_NOSYSTEM: '1', ...(date ? { GIT_AUTHOR_DATE: date, GIT_COMMITTER_DATE: date } : {}) };
  return execFileSync('git', ['-c', 'user.name=Test', '-c', 'user.email=test@example.invalid', '-c', 'commit.gpgsign=false', ...args], { cwd: dir, env, encoding: 'utf8' });
}

function commit(message: string, date: string, files: Record<string, string | null>) {
  for (const [file, content] of Object.entries(files)) {
    const target = path.join(dir, file);
    if (content === null) fs.rmSync(target);
    else {
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.writeFileSync(target, content);
    }
  }
  git(['add', '-A']);
  git(['commit', '-q', '-m', message], date);
  commits.push(git(['rev-parse', 'HEAD']).trim());
}

beforeAll(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'br-history-test-'));
  git(['init', '-q', '-b', 'main']);
  commit('feat: first version', '2026-01-05T10:00:00Z', { 'package.json': '{ "name": "app", "private": true }\n', 'src/main.js': 'console.log(1);\n' });
  commit('feat: sort the cart', '2026-02-01T10:00:00Z', { 'src/sort.js': 'export const sorted = (items) => [...items].toSorted();\n' });
  commit('docs: readme', '2026-02-10T10:00:00Z', { 'README.md': '# app\n' });
  commit('chore: break the config', '2026-03-01T10:00:00Z', { 'browser-requirements.config.json': '{ "css": "yes" }\n' });
  commit('chore: fix the config', '2026-03-02T10:00:00Z', { 'browser-requirements.config.json': '{}\n' });
  commit('refactor: no toSorted', '2026-04-01T10:00:00Z', { 'src/sort.js': 'export const sorted = (items) => [...items].sort();\n' });
  commit('style: rename', '2026-04-02T10:00:00Z', { 'src/main.js': 'console.log(2);\n' });
});

afterAll(() => {
  fs.rmSync(dir, { recursive: true, force: true });
  fs.rmSync(`${dir}.gitconfig`, { force: true });
});

describe('history (spec 008)', () => {
  let result: History;
  beforeAll(async () => {
    result = await history({ paths: ['src'], root: dir, browsers: ['chrome', 'safari'] });
  });

  it('analyses the commits that touched the paths or the config, oldest first (FR-001, FR-002)', () => {
    expect(result.entries.map((e) => e.subject)).toEqual(['feat: first version', 'feat: sort the cart', 'chore: break the config', 'chore: fix the config', 'refactor: no toSorted', 'style: rename']);
    expect(result.entries.map((e) => e.commit)).toEqual([commits[0], commits[1], commits[3], commits[4], commits[5], commits[6]]);
    expect(result).toMatchObject({ schemaVersion: '1.0.0', paths: ['src'], revision: 'HEAD', truncated: false, audience: { kind: 'global' } });
  });

  it('says which minimums moved, which way, and the feature and line that moved them (FR-003)', () => {
    const [, raised, , , lowered, quiet] = result.entries;
    expect(raised!.changes).toEqual([
      {
        direction: 'raised',
        browsers: [
          { browser: 'chrome', from: '1', to: '110' },
          { browser: 'safari', from: '3', to: '16' },
        ],
        features: [{ feature: 'javascript.builtins.Array.toSorted', name: 'Array.prototype.toSorted', location: { file: 'src/sort.js', line: 1, column: 34 } }],
      },
    ]);
    expect(lowered!.changes).toEqual([expect.objectContaining({ direction: 'lowered', features: [expect.objectContaining({ feature: 'javascript.builtins.Array.toSorted' })] })]);
    expect(quiet!.changes).toEqual([]);
  });

  it('validates against schemas/history-1.json', () => {
    const load = (name: string) => JSON.parse(fs.readFileSync(path.join(import.meta.dirname, '..', '..', 'schemas', name), 'utf8'));
    const ajv = new Ajv2020({ strict: false });
    ajv.addSchema(load('report-1.json'), 'report-1.json');
    const validate = ajv.compile(load('history-1.json'));
    validate(JSON.parse(JSON.stringify(result)));
    expect(validate.errors ?? []).toEqual([]);
  });

  it('records a commit that cannot be analysed and goes on (FR-006)', () => {
    expect(result.entries[2]!.error).toMatch(/^browser-requirements\.config\.json: "css" must be/);
    expect(result.entries[3]!.error).toBeUndefined();
  });

  it('works from a subdirectory, with paths relative to it', async () => {
    const sub = await history({ root: path.join(dir, 'src'), browsers: ['safari'] });
    expect(sub.entries.map((e) => e.subject)).toEqual(['feat: first version', 'feat: sort the cart', 'refactor: no toSorted', 'style: rename']);
    expect(sub.entries[1]!.changes[0]!.features[0]!.location).toEqual({ file: 'sort.js', line: 1, column: 34 });
  });

  it('cuts the list at --max and says so (FR-004)', async () => {
    const cut = await history({ paths: ['src'], root: dir, max: 2, browsers: ['safari'] });
    expect(cut.entries.map((e) => e.subject)).toEqual(['refactor: no toSorted', 'style: rename']);
    expect(cut.truncated).toBe(true);
    const since = await history({ paths: ['src'], root: dir, since: '2026-03-15', browsers: ['safari'] });
    expect(since.entries).toHaveLength(2);
  });

  it('prints the moves in text, markdown and JSON', () => {
    const text = run(['history', 'src', '--browsers', 'chrome,safari'], dir);
    expect(text.code).toBe(0);
    expect(text.stdout).toContain('Requirements history of src (6 commits, 2026-01-05 → 2026-04-02)');
    expect(text.stdout).toMatch(/^2026-02-01 {2}[0-9a-f]{7} {2}feat: sort the cart\n {2}↑ Chrome 1 → 110 · Safari 3 → 16 {2}Array\.prototype\.toSorted \(src\/sort\.js:1:34\)$/m);
    expect(text.stdout).toMatch(/^ {2}↓ Chrome 110 → 1 · Safari 16 → 3 {2}no longer Array\.prototype\.toSorted/m);
    expect(text.stdout).toMatch(/^ {2}not analysed: .*"css" must be/m);
    expect(text.stdout).toContain('2 commits changed no minimum and are not listed.');
    expect(text.stdout).not.toContain('style: rename');
    const markdown = run(['history', 'src', '--format', 'markdown', '--browsers', 'safari'], dir).stdout;
    expect(markdown).toMatch(/^\| 2026-02-01 \| `[0-9a-f]{7}` feat: sort the cart \| ↑ Safari 3 → 16 \| `Array\.prototype\.toSorted` \(src\/sort\.js:1:34\) \|$/m);
    expect(JSON.parse(run(['history', 'src', '--format', 'json', '--max', '1'], dir).stdout)).toMatchObject({ truncated: true, entries: [{ subject: 'style: rename' }] });
  });

  it('never changes the repository: working tree, index and HEAD stay as they were (FR-007)', () => {
    fs.writeFileSync(path.join(dir, 'src', 'main.js'), 'console.log("uncommitted");\n');
    const before = { head: git(['rev-parse', 'HEAD']), status: git(['status', '--porcelain']), refs: git(['for-each-ref']), worktrees: git(['worktree', 'list']) };
    expect(run(['history', 'src', '--browsers', 'safari'], dir).code).toBe(0);
    expect({ head: git(['rev-parse', 'HEAD']), status: git(['status', '--porcelain']), refs: git(['for-each-ref']), worktrees: git(['worktree', 'list']) }).toEqual(before);
    expect(fs.readFileSync(path.join(dir, 'src', 'main.js'), 'utf8')).toBe('console.log("uncommitted");\n');
    git(['checkout', '-q', '--', 'src/main.js']);
  });

  it('fails with a usage error outside a git repository or with a bad --max', () => {
    const outside = fs.mkdtempSync(path.join(os.tmpdir(), 'br-no-git-'));
    try {
      const result = run(['history'], outside);
      expect(result.code).toBe(2);
      expect(result.stderr).toMatch(/^error: git rev-parse failed/);
    } finally {
      fs.rmSync(outside, { recursive: true, force: true });
    }
    expect(run(['history', '--max', '0'], dir).code).toBe(2);
  });
});
