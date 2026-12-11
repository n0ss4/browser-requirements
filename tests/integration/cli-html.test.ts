import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, it, expect } from 'vitest';
import { analyze } from '../../src/index.js';
import { createGuardData } from '../../src/model/guard.js';
import { FIXTURES } from '../helpers.js';
import { run } from './cli.js';

const DIR = path.join(FIXTURES, 'html');

function withCopy(fn: (dir: string) => void) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'html-'));
  try {
    fs.cpSync(DIR, dir, { recursive: true });
    fn(dir);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

describe('HTML features (spec 007, contracts/output.md)', () => {
  it('prints the markup minimums and their limiting features; inline scripts count as code (US1)', () => {
    const { code, stdout } = run(['analyze', '.'], DIR);
    expect(code).toBe(0);
    expect(stdout).toMatch(/^Safari\s+16\s+Array\.prototype\.toSorted\s+index\.html:9:20$/m);
    expect(stdout).toMatch(/^Markup needs Chrome \d+ · .*\(limited by .*popover="hint".*\)$/m);
    expect(stdout).toContain('  Browsers below ignore these elements and attributes: the page loads without what they add. --html count makes them requirements.\n');
    expect(stdout).toMatch(/^Styles need .*\(limited by :has\)$/m);
    expect(stdout).toContain('suppressed inert attribute at index.html:19:12 (inline): the panel is decorative');
    expect(run(['analyze', '.', '--details'], DIR).stdout).toMatch(/index\.html:14:3\s+<dialog>\s+certain\s+markup, not counted/);
  });

  it('puts the HTML findings and the markup minimums in the JSON, not in browsers (FR-004)', () => {
    const json = JSON.parse(run(['analyze', '.', '--format', 'json', '--browsers', 'chrome'], DIR).stdout);
    expect(json.options.html).toBe('report');
    expect(json.browsers).toEqual([expect.objectContaining({ browser: 'chrome', minimum: '110', limitedBy: ['javascript.builtins.Array.toSorted'] })]);
    expect(json.markup.browsers[0].limitedBy).toContain('html.global_attributes.popover.hint');
    expect(json.findings.some((f: { feature: string }) => f.feature === 'html.elements.dialog')).toBe(true);
    expect(json.remedies.map((r: { feature: string }) => r.feature)).toEqual(['javascript.builtins.Array.toSorted']);
  });

  it('shows no markup line when the markup needs nothing beyond the code', () => {
    withCopy((dir) => {
      fs.writeFileSync(path.join(dir, 'index.html'), '<!doctype html>\n<html><body><p>Hi</p><script type="module">[1].toSorted()</script></body></html>\n');
      const { stdout } = run(['analyze', '.'], dir);
      expect(stdout).not.toContain('Markup needs');
      expect(JSON.parse(run(['analyze', '.', '--format', 'json'], dir).stdout).markup).toBeDefined();
    });
  });

  it('counts markup with --html count: check fails, names the feature and how to fix it (US2, SC-003)', () => {
    const { code, stdout } = run(['check', '.', '--html', 'count', '--targets', 'safari 15', '--browsers', 'safari'], DIR);
    expect(code).toBe(1);
    expect(stdout).toContain('<dialog> (Safari 15.4)');
    expect(stdout).toContain('fix: older browsers ignore it; the page still loads, without what it adds. Accept that, or require Safari 15.4');
    expect(stdout).toContain("fix (likely): import '@oddbird/popover-polyfill';");
    const json = JSON.parse(run(['analyze', '.', '--html', 'count', '--format', 'json'], DIR).stdout);
    expect(json.options.html).toBe('count');
    expect(json.markup).toBeUndefined();
  });

  it('gives HTML features kind "html" in the runtime guard data, without a probe', async () => {
    const report = await analyze({ paths: ['.'], root: DIR, html: 'count', browsers: ['safari'] });
    expect(createGuardData(report).features['html.elements.dialog.closedby']).toEqual({ kind: 'html' });
  });

  it('skips HTML with --html off, reads html from the config, rejects other values', () => {
    expect(JSON.parse(run(['analyze', '.', '--html', 'off', '--format', 'json'], DIR).stdout)).toMatchObject({ analyzed: { files: 0 }, findings: [] });
    withCopy((dir) => {
      fs.writeFileSync(path.join(dir, 'browser-requirements.config.json'), JSON.stringify({ html: 'count' }));
      expect(JSON.parse(run(['analyze', '.', '--format', 'json'], dir).stdout).options.html).toBe('count');
      fs.writeFileSync(path.join(dir, 'browser-requirements.config.json'), JSON.stringify({ html: 'yes' }));
      expect(run(['analyze', '.'], dir)).toMatchObject({ code: 2 });
    });
    expect(run(['analyze', '.', '--html', 'maybe'], DIR).code).toBe(2);
  });

  it('leaves inline CSS out with --css off, and analyses HTML in build output as written (US4)', async () => {
    expect(JSON.parse(run(['analyze', '.', '--css', 'off', '--format', 'json'], DIR).stdout).styles).toBeUndefined();
    const report = await analyze({ paths: ['.'], root: DIR, kind: 'output', inherit: false });
    expect(report.unmapped).toEqual([]);
    expect(report.findings.find((f) => f.feature === 'html.elements.dialog')).toMatchObject({ location: { file: 'index.html', line: 14 }, origin: { type: 'project' } });
  });
});
