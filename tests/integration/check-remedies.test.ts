import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, it, expect } from 'vitest';
import { FIXTURES } from '../helpers.js';
import { run } from './cli.js';

const DIR = path.join(FIXTURES, 'remedies');

describe('check suggests fixes (spec 004, contracts/output.md)', () => {
  it('names the exact polyfill under each blocking built-in, with its confidence', () => {
    const { code, stdout } = run(['check', 'src', '--targets', 'safari >= 15'], DIR);
    expect(code).toBe(1);
    // The install hint goes on the first core-js line only.
    expect(stdout).toContain("      fix (certain): import 'core-js/actual/object/group-by'; (install core-js)\n");
    expect(stdout).toContain("      fix (certain): import 'core-js/actual/array/to-sorted';\n");
    expect(stdout.match(/install core-js/g)).toHaveLength(1);
    expect(stdout).toContain("      fix (likely): import 'core-js/actual/structured-clone'; or @ungap/structured-clone");
    expect(stdout).toContain('      or rewrite: arr.toSorted(cmp) → [...arr].sort(cmp)');
    expect(stdout).toContain('      or rewrite: arr.at(i) → arr[i < 0 ? arr.length + i : i] (integer i)');
    expect(stdout).toContain("      fix: no polyfill. Guard it with if ('startViewTransition' in document) { … }, require Safari 18, or tell old browsers with the runtime guard");
    expect(stdout).toContain('    After these polyfills: Safari 18 (Document.startViewTransition)');
  });

  it('summary says what the certain polyfills would leave', () => {
    expect(run(['check', 'src', '--targets', 'safari >= 15', '--format', 'summary'], DIR).stdout).toContain('— 3 certain polyfills would leave 18');
    expect(run(['check', 'src', '--targets', 'safari >= 15.4', '--format', 'summary'], DIR).stdout).toContain('— 2 certain polyfills would leave 18');
  });

  it('says the syntax is transpilable when it blocks', () => {
    const { stdout } = run(['check', 'src', '--targets', 'safari >= 14'], DIR);
    expect(stdout).toContain("      fix (likely): transpilable; make the transpiler's targets include Safari 14");
  });

  it('puts remedies and afterFixes in the JSON', () => {
    const json = JSON.parse(run(['check', 'src', '--targets', 'safari >= 15', '--format', 'json'], DIR).stdout);
    expect(json.report.schemaVersion).toBe('1.6.0');
    expect(json.report.remedies.map((r: { feature: string; kind: string }) => `${r.kind} ${r.feature}`)).toEqual([
      'guard api.Document.startViewTransition',
      'polyfill api.structuredClone',
      'polyfill javascript.builtins.Array.at',
      'polyfill javascript.builtins.Array.toSorted',
      'polyfill javascript.builtins.Object.groupBy',
      'transpile javascript.classes.private_class_fields',
    ]);
    expect(json.targetCheck.violations[0].afterFixes).toEqual({ minimum: '18', limitedBy: ['api.Document.startViewTransition'], met: false });
  });

  it('applying the certain fixes gives exactly the reported minimum (SC-004)', () => {
    const copy = fs.mkdtempSync(path.join(os.tmpdir(), 'remedies-'));
    try {
      fs.cpSync(DIR, copy, { recursive: true });
      const app = path.join(copy, 'src', 'app.js');
      // Without the Web API, so the remaining minimum comes from the likely polyfill.
      const code = fs.readFileSync(app, 'utf8').replace(/export function transition[\s\S]*$/, '');
      const before = JSON.parse(run(['check', 'src', '--targets', 'safari >= 15', '--format', 'json'], copy).stdout);
      fs.writeFileSync(app, code);
      const expected = JSON.parse(run(['check', 'src', '--targets', 'safari >= 15', '--format', 'json'], copy).stdout).targetCheck.violations[0].afterFixes;
      const imports = (JSON.parse(run(['check', 'src', '--targets', 'safari >= 15', '--format', 'json'], copy).stdout).report.remedies as { confidence: string; polyfill?: { import: string } }[])
        .filter((r) => r.confidence === 'certain' && r.polyfill)
        .map((r) => r.polyfill!.import);
      expect(imports).toHaveLength(3);
      fs.writeFileSync(app, `${imports.join('\n')}\n${code}`);
      const pkg = JSON.parse(fs.readFileSync(path.join(copy, 'package.json'), 'utf8'));
      fs.writeFileSync(path.join(copy, 'package.json'), JSON.stringify({ ...pkg, dependencies: { 'core-js': '^3.51.0' } }));
      const after = JSON.parse(run(['check', 'src', '--targets', 'safari >= 15', '--format', 'json'], copy).stdout);
      const safari = after.report.browsers.find((b: { browser: string }) => b.browser === 'safari');
      expect({ minimum: safari.minimum, limitedBy: safari.limitedBy }).toEqual({ minimum: expected.minimum, limitedBy: expected.limitedBy });
      expect(before.report.remedies.every((r: { polyfill?: { installed: boolean } }) => r.polyfill?.installed !== true)).toBe(true);
      expect(after.report.remedies.filter((r: { polyfill?: { installed: boolean } }) => r.polyfill).every((r: { polyfill: { installed: boolean } }) => r.polyfill.installed)).toBe(true);
    } finally {
      fs.rmSync(copy, { recursive: true, force: true });
    }
  });

  it('analyze shows fixes only with --details', () => {
    expect(run(['analyze', 'src'], DIR).stdout).not.toContain('fix (');
    const details = run(['analyze', 'src', '--details'], DIR).stdout;
    expect(details).toContain('Fixes for the limiting features');
    // For the first browser the feature limits.
    expect(details).toMatch(/ {4}fix: no polyfill\. Guard it with if \('startViewTransition' in document\) \{ … \}, require \w+ [\d.]+, or tell old browsers with the runtime guard/);
    expect(details).toContain("    fix (certain): import 'core-js/actual/object/group-by'; (install core-js)");
  });

  it('leaves the analysed project unchanged (FR-012)', () => {
    const snapshot = () => fs.readdirSync(DIR, { recursive: true }).map(String).sort().map((f) => [f, fs.statSync(path.join(DIR, f)).isFile() ? fs.readFileSync(path.join(DIR, f), 'utf8') : '']);
    const before = snapshot();
    run(['check', 'src', '--targets', 'safari >= 15'], DIR);
    expect(snapshot()).toEqual(before);
  });
});
