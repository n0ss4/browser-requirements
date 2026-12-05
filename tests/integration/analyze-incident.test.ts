import path from 'node:path';
import { describe, it, expect } from 'vitest';
import { analyze } from '../../src/index.js';
import { FIXTURES } from '../helpers.js';

describe('analyze: the incident (US1 independent test, SC-001)', async () => {
  const report = await analyze({ paths: ['incident'], root: FIXTURES });
  const row = (b: string) => report.browsers.find((x) => x.browser === b);

  it('reports the expected minimums limited by toSorted', () => {
    const expected = { chrome: '110', edge: '110', firefox: '115', safari: '16', safari_ios: '16', samsunginternet_android: '21.0' };
    for (const [browser, version] of Object.entries(expected)) {
      expect(row(browser)?.minimum, browser).toBe(version);
      expect(row(browser)?.limitedBy, browser).toEqual(['javascript.builtins.Array.toSorted']);
    }
  });

  it('locates toSorted at app.js:3 only', () => {
    const uses = report.findings.filter((f) => f.feature === 'javascript.builtins.Array.toSorted');
    expect(uses.map((f) => `${f.location.file}:${f.location.line}`)).toEqual(['incident/app.js:3']);
  });

  it('lists Object.groupBy as guarded without raising Safari to 17.4', () => {
    const groupBy = report.findings.find((f) => f.feature === 'javascript.builtins.Object.groupBy');
    expect(groupBy?.guarded).toBe(true);
    expect(row('safari')?.minimum).toBe('16');
  });

  it('records what was analysed and the dataset versions', () => {
    expect(report.analyzed).toEqual({ kind: 'source', root: '.', files: 1 });
    expect(report.datasets['browser-compat-data']).toMatch(/^\d+\.\d+\.\d+$/);
    expect(report.baseline.status).toBe('high');
    expect(report.baseline.year).toBe(2023);
  });
});

describe('analyze: probable findings (US1-4, Clarification Q1)', async () => {
  const report = await analyze({ paths: ['probable'], root: FIXTURES });
  const safari = report.browsers.find((x) => x.browser === 'safari');

  it('keeps the headline minimum on certain findings and shows could-rise-to', () => {
    expect(safari?.minimum).toBe('15.4');
    expect(safari?.couldRiseTo).toEqual({ version: '16', feature: 'javascript.builtins.Array.toSorted' });
  });
});

describe('analyze: browsers option and skipped files', async () => {
  it('limits rows to the requested browsers', async () => {
    const report = await analyze({ paths: ['incident'], root: FIXTURES, browsers: ['chrome', 'safari'] });
    expect(report.browsers.map((b) => b.browser)).toEqual(['chrome', 'safari']);
  });

  it('lists unparsable files as skipped', async () => {
    const report = await analyze({ paths: ['.'], root: path.join(FIXTURES, '..', 'fixtures-broken') });
    expect(report.skipped.map((s) => s.file)).toEqual(['broken.js']);
    expect(report.skipped[0]?.reason).toMatch(/^Syntax error/);
  });
});
