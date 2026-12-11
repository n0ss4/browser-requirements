import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import postcss from 'postcss';
import { describe, it, expect } from 'vitest';
import { analyze } from '../../src/index.js';
import { createGuardData } from '../../src/model/guard.js';
import { FIXTURES } from '../helpers.js';
import { run } from './cli.js';

const DIR = path.join(FIXTURES, 'css');

function withCopy(fn: (dir: string) => void) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'css-'));
  try {
    fn(dir);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

describe('CSS features (spec 006, contracts/output.md)', () => {
  it('prints the styles minimums and their limiting features (US1)', () => {
    const { code, stdout } = run(['analyze', 'src'], DIR);
    expect(code).toBe(0);
    expect(stdout).toMatch(/^Styles need Chrome \d+ · .*Safari 17\.2 · .*\(limited by .*CSS nesting.*\)$/m);
    expect(stdout).toContain('  Browsers below ignore these styles: the page runs but looks different. --css count makes them requirements.\n');
    expect(stdout).toContain('suppressed inset at src/styles.css:24:3 (inline): the overlay falls back to top/left');
    expect(run(['analyze', 'src', '--details'], DIR).stdout).toMatch(/src\/styles\.css:1:6\s+:has\s+certain\s+style, not counted/);
  });

  it('puts the CSS findings and the styles minimums in the JSON, not in browsers (FR-004)', () => {
    const json = JSON.parse(run(['analyze', 'src', '--format', 'json'], DIR).stdout);
    expect(json.options.css).toBe('report');
    expect(json.browsers.every((b: { minimum: unknown }) => b.minimum === null)).toBe(true);
    expect(json.styles.browsers.find((b: { browser: string }) => b.browser === 'safari')).toMatchObject({ minimum: '17.2', limitedBy: ['css.selectors.nesting'] });
    expect(json.findings.some((f: { feature: string }) => f.feature === 'css.selectors.has')).toBe(true);
    expect(json.remedies).toEqual([]);
  });

  it('leaves the JavaScript minimums, Baseline and coverage of a project unchanged (SC-002)', async () => {
    const js = await analyze({ paths: ['incident'], root: FIXTURES, inherit: false });
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'css-'));
    try {
      fs.cpSync(path.join(FIXTURES, 'incident'), path.join(dir, 'incident'), { recursive: true });
      fs.copyFileSync(path.join(DIR, 'src', 'styles.css'), path.join(dir, 'incident', 'styles.css'));
      const both = await analyze({ paths: ['incident'], root: dir, inherit: false });
      expect(both.browsers).toEqual(js.browsers);
      expect(both.baseline).toEqual(js.baseline);
      expect(both.coverage).toEqual(js.coverage);
      expect(both.styles).toBeDefined();
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('counts styles with --css count: check fails, names the feature and how to fix it (US2, SC-003)', () => {
    const { code, stdout } = run(['check', 'src', '--css', 'count', '--targets', 'safari 15', '--browsers', 'safari'], DIR);
    expect(code).toBe(1);
    expect(stdout).toContain('CSS nesting');
    expect(stdout).toContain("fix (likely): transpilable; make the transpiler's targets include Safari 15 (Lightning CSS, postcss-nesting or the bundler's CSS targets lower it)");
    expect(stdout).toMatch(/fix: older browsers ignore it\. Give a fallback with @supports selector\(:has\(…\)\) \{ … \}, or require Safari 15\.4/);
    const json = JSON.parse(run(['analyze', 'src', '--css', 'count', '--format', 'json'], DIR).stdout);
    expect(json.options.css).toBe('count');
    expect(json.styles).toBeUndefined();
    expect(json.browsers.find((b: { browser: string }) => b.browser === 'safari').minimum).toBe('17.2');
  });

  it('gives CSS features kind "css" in the runtime guard data, without a probe', async () => {
    const report = await analyze({ paths: ['src'], root: DIR, css: 'count', browsers: ['safari'] });
    expect(createGuardData(report).features['css.selectors.nesting']).toEqual({ kind: 'css' });
  });

  it('skips stylesheets with --css off, reads css from the config, rejects other values', () => {
    expect(JSON.parse(run(['analyze', 'src', '--css', 'off', '--format', 'json'], DIR).stdout)).toMatchObject({ analyzed: { files: 0 }, findings: [] });
    withCopy((dir) => {
      fs.cpSync(DIR, dir, { recursive: true });
      fs.writeFileSync(path.join(dir, 'browser-requirements.config.json'), JSON.stringify({ css: 'count' }));
      expect(JSON.parse(run(['analyze', 'src', '--format', 'json'], dir).stdout).options.css).toBe('count');
      fs.writeFileSync(path.join(dir, 'browser-requirements.config.json'), JSON.stringify({ css: 'yes' }));
      expect(run(['analyze', 'src'], dir)).toMatchObject({ code: 2 });
    });
    expect(run(['analyze', 'src', '--css', 'maybe'], DIR).code).toBe(2);
  });

  it('maps built, minified CSS to the original stylesheet through its source map (US4, SC-004)', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'css-'));
    try {
      const css = fs.readFileSync(path.join(DIR, 'src', 'styles.css'), 'utf8');
      const root = postcss.parse(css, { from: path.join(dir, 'src', 'styles.css') });
      root.walk((node) => {
        if (node.type === 'comment') node.remove();
        else node.raws = { before: '', after: '', between: node.type === 'decl' ? ':' : '', semicolon: false, afterName: node.type === 'atrule' ? ' ' : '' };
      });
      const out = root.toResult({ to: path.join(dir, 'dist', 'app.css'), map: { inline: false, annotation: 'app.css.map', sourcesContent: true } });
      fs.mkdirSync(path.join(dir, 'dist'));
      fs.mkdirSync(path.join(dir, 'src'));
      fs.writeFileSync(path.join(dir, 'src', 'styles.css'), css);
      fs.writeFileSync(path.join(dir, 'dist', 'app.css'), out.css);
      fs.writeFileSync(path.join(dir, 'dist', 'app.css.map'), out.map.toString());
      expect(out.css.split('\n')[0]).toMatch(/^\.card:has\(> img\)\{aspect-ratio:16 \/ 9;display:grid.*@container/);
      const report = await analyze({ paths: ['dist'], root: dir, kind: 'output', inherit: false });
      expect(report.unmapped).toEqual([]);
      const has = report.findings.find((f) => f.feature === 'css.selectors.has')!;
      expect(has.location).toMatchObject({ file: 'src/styles.css', line: 1 });
      expect(has.generated).toMatchObject({ file: 'dist/app.css', line: 1 });
      // The build dropped the comments: the suppression is read from the original stylesheet in the map.
      expect(report.findings.find((f) => f.feature === 'css.properties.inset')?.suppressed).toEqual({ reason: 'the overlay falls back to top/left', source: 'inline' });
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
