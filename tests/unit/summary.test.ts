import { describe, it, expect } from 'vitest';
import { analyze, formatReport } from '../../src/index.js';
import type { Report } from '../../src/model/types.js';
import { reportToSummary } from '../../src/output/summary.js';
import { FIXTURES } from '../helpers.js';

const incident = () => analyze({ paths: ['incident'], root: FIXTURES, inherit: false });
const ESC = String.fromCharCode(27);

describe('one-line summary (research R7)', () => {
  it('lists every browser minimum, the Baseline status and the limiting feature on one line', async () => {
    const { coverage: _, ...report } = await incident(); // global usage changes with the data: covered below
    const text = formatReport(report, 'summary');
    expect(text).toBe(
      '✓ Runs on Chrome 110+ · Edge 110+ · Firefox 115+ · Safari 16+ · Safari on iOS 16+ · Samsung Internet 21.0+ · Opera 96+ · Chrome for Android 110+ · Firefox for Android 115+ (Baseline 2023 · limited by Array.prototype.toSorted)\n',
    );
  });

  it('ends with the coverage of the audience (spec 005)', async () => {
    const report = await incident();
    expect(formatReport(report, 'summary')).toContain(` · ${report.coverage!.covered.toFixed(1)}% of global usage)\n`);
  });

  it('renders browsers that never shipped a feature and browsers without a minimum', async () => {
    const report = await incident();
    const edited: Report = {
      ...report,
      browsers: [
        { ...report.browsers[0]!, minimum: 'not-supported' },
        { ...report.browsers[1]!, minimum: null, limitedBy: [] },
      ],
    };
    expect(reportToSummary(edited)).toMatch(/^✓ Runs on Chrome ✗ · Edge any \(/);
  });

  it('says Not Baseline when the code is not Baseline', async () => {
    const report = await incident();
    expect(reportToSummary({ ...report, baseline: { status: false } })).toContain('(Not Baseline · limited by');
  });

  it('adds a second line only when there are warnings', async () => {
    const report = await incident();
    expect(reportToSummary(report).split('\n').filter(Boolean)).toHaveLength(1);
    const withUnmapped: Report = { ...report, unmapped: [{ file: 'dist/a.js', reason: 'no-source-map' }] };
    const lines = reportToSummary(withUnmapped, { warnings: ['Safari 16 exceeds target 15.4 (Array.prototype.toSorted)'] }).split('\n').filter(Boolean);
    expect(lines).toHaveLength(2);
    expect(lines[0]!.startsWith('⚠ Runs on')).toBe(true);
    expect(lines[1]).toBe('  ⚠ Safari 16 exceeds target 15.4 (Array.prototype.toSorted) · 1 file without a source map');
  });

  it('names an invalid inherited manifest as a warning', async () => {
    const report = await incident();
    const edited = { ...report, inherited: { ...report.inherited, invalid: [{ package: 'bad-dep', manifest: 'node_modules/bad-dep/package.json', reason: 'x' }] } } as unknown as Report;
    expect(reportToSummary(edited)).toContain('1 invalid manifest (bad-dep)');
  });

  it('uses ANSI colour only when asked', async () => {
    const report = await incident();
    expect(reportToSummary(report)).not.toContain(ESC);
    expect(reportToSummary(report, { color: true })).toContain(ESC);
  });
});
