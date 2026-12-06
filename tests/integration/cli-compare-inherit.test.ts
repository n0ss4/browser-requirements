import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { beforeAll, describe, it, expect } from 'vitest';
import { FIXTURES } from '../helpers.js';
import { run } from './cli.js';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'br-compare-inherit-'));
const APP = path.join(FIXTURES, 'manifest', 'app');
const files = { base: path.join(tmp, 'base.json'), head: path.join(tmp, 'head.json'), plain: path.join(tmp, 'plain.json') };

beforeAll(() => {
  // Base: the same app with list-utils 1.4.0, whose manifest says Safari 15.4.
  const baseApp = path.join(tmp, 'app');
  fs.cpSync(APP, baseApp, { recursive: true });
  const file = path.join(baseApp, 'node_modules', 'list-utils', 'package.json');
  const pkg = JSON.parse(fs.readFileSync(file, 'utf8'));
  pkg.version = '1.4.0';
  for (const b of ['safari', 'safari_ios']) pkg.browserRequirements.browsers[b] = { minimum: '15.4', limitedBy: ['javascript.builtins.Array.at'] };
  fs.writeFileSync(file, JSON.stringify(pkg, null, 2));
  expect(run(['analyze', 'src', '--format', 'json', '--output', files.base], baseApp).code).toBe(0);
  expect(run(['analyze', 'src', '--format', 'json', '--output', files.head], APP).code).toBe(0);
  expect(run(['analyze', 'src', '--no-inherit', '--format', 'json', '--output', files.plain], APP).code).toBe(0);
}, 120_000);

describe('CLI compare with inherited manifests (quickstart Scenario 17)', () => {
  it('names the dependency upgrade in Markdown', () => {
    const { code, stdout } = run(['compare', files.base, files.head, '--format', 'markdown']);
    expect(code).toBe(0);
    expect(stdout).toContain('list-utils` 1.4.0 → 2.0.0 (manifest)');
    expect(stdout).toContain('Array.prototype.toSorted');
    expect(stdout).toMatch(/\| Safari \| 15\.4 \| ⬆️ \*\*16\*\* \|/);
  });

  it('prints nothing for a report compared with its --no-inherit version, with a JSON warning', () => {
    expect(run(['compare', files.plain, files.head, '--format', 'markdown']).stdout).toBe('');
    const json = JSON.parse(run(['compare', files.plain, files.head, '--format', 'json']).stdout);
    expect(json.changed).toBe(false);
    expect(json.warnings.join('\n')).toMatch(/inherit/);
  });
});
