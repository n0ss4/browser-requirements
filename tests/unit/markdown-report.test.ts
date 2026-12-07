import { describe, it, expect } from 'vitest';
import { analyze } from '../../src/index.js';
import { reportToMarkdown } from '../../src/output/markdown.js';
import { FIXTURES } from '../helpers.js';

describe('Markdown report (FR-007)', () => {
  it('renders a heading, one row per browser with the limiting feature and location, and the counts', async () => {
    const md = reportToMarkdown(await analyze({ paths: ['incident'], root: FIXTURES, inherit: false }));
    const lines = md.split('\n');
    expect(lines[0]).toBe('### Minimum browser requirements');
    expect(lines).toContain('| Browser | Minimum | Limited by | Where |');
    expect(lines).toContain('| Safari | 16 | `Array.prototype.toSorted` | `incident/app.js:3:23` |');
    expect(md).toContain('Baseline 2023 (widely available) · Guarded: 1 · Suppressed: 0 · Polyfilled: 0');
    expect(md).toMatch(/<sub>browser-requirements [\d.]+ · BCD 8\.1\.12 · source, 1 file<\/sub>\n$/);
  });

  it('names the dependency responsible and lists suppressions with their reason', async () => {
    const md = reportToMarkdown(await analyze({ paths: ['dist'], root: `${FIXTURES}/ship`, kind: 'output' }));
    expect(md).toContain('`node_modules/late-dep/index.js:1:');
    expect(md).toContain('(late-dep 1.0.0)');
    expect(md).toContain('- Suppressed `Array.prototype.toReversed` at `src/list.ts:6:');
    expect(md).toContain('reversed lists are only shown in modern admin pages');
  });
});
