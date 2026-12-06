import fs from 'node:fs';
import path from 'node:path';
import { Ajv2020 } from 'ajv/dist/2020.js';
import { describe, it, expect } from 'vitest';
import { analyze, formatReport } from '../../src/index.js';
import type { Report } from '../../src/model/types.js';
import { FIXTURES } from '../helpers.js';

const ROOT = path.join(import.meta.dirname, '..', '..');
const BUNDLED = path.join(FIXTURES, 'manifest', 'bundled');
const validate = new Ajv2020({ strict: false }).compile(JSON.parse(fs.readFileSync(path.join(ROOT, 'schemas', 'report-1.json'), 'utf8')));
const pkg = (report: Report, name: string) => report.inherited.packages.find((p) => p.package === name)!;
const safari = (report: Report) => report.browsers.find((b) => b.browser === 'safari')!;

describe('analyze a bundle with declared dependencies (US4-4, research R27, quickstart Scenario 16)', () => {
  it('prefers the analysis for bundled packages and flags disagreements', async () => {
    const report = await analyze({ root: BUNDLED, paths: ['dist'], kind: 'output' });
    const lagging = pkg(report, 'lagging-lib');
    expect(lagging.used).toBe('analysis');
    expect(lagging.disagreements).toEqual([
      { browser: 'safari', manifest: '15', analysis: '15.4', direction: 'analysis-higher' },
      { browser: 'safari_ios', manifest: '15', analysis: '15.4', direction: 'analysis-higher' },
    ]);
    const findLast = report.findings.find((f) => f.feature === 'javascript.builtins.Array.findLast')!;
    expect(findLast.origin).toMatchObject({ type: 'dependency', package: 'lagging-lib' });
    expect(safari(report).codeMinimum).toBe('15.4');

    const shaken = pkg(report, 'shaken-lib');
    expect(shaken.used).toBe('analysis');
    expect(shaken.disagreements).toEqual([{ browser: 'safari', manifest: '17.4', analysis: null, direction: 'analysis-lower' }]);

    expect(pkg(report, 'external-lib').used).toBe('manifest');
    expect(safari(report)).toMatchObject({ minimum: '16', limitedBy: [], limitedByPackages: [{ package: 'external-lib', version: '1.0.0', features: ['javascript.builtins.Array.toSorted'] }] });
    expect(validate(JSON.parse(formatReport(report, 'json')))).toBe(true);
  });

  it('uses every manifest when analysing the source', async () => {
    const report = await analyze({ root: BUNDLED, paths: ['src'] });
    for (const p of report.inherited.packages) {
      expect(p.used).toBe('manifest');
      expect(p.disagreements).toBeUndefined();
    }
    expect(safari(report)).toMatchObject({ minimum: '17.4', limitedByPackages: [{ package: 'shaken-lib' }] });
    expect(validate(JSON.parse(formatReport(report, 'json')))).toBe(true);
  });
});
