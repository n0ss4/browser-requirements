import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Ajv2020 } from 'ajv/dist/2020.js';
import { describe, it, expect } from 'vitest';
import { analyze, formatReport } from '../../src/index.js';
import type { Report } from '../../src/model/types.js';
import { FIXTURES } from '../helpers.js';

const ROOT = path.join(import.meta.dirname, '..', '..');
const APP = path.join(FIXTURES, 'manifest', 'app');
const validate = new Ajv2020({ strict: false }).compile(JSON.parse(fs.readFileSync(path.join(ROOT, 'schemas', 'report-1.json'), 'utf8')));
const row = (report: Report, browser: string) => report.browsers.find((b) => b.browser === browser)!;
const TO_SORTED = 'javascript.builtins.Array.toSorted';
const GROUP_BY = 'javascript.builtins.Object.groupBy';

describe('analyze with inherited manifests (US4-2, US4-3, quickstart Scenario 15)', () => {
  it('merges the manifests of the production dependency graph', async () => {
    const report = await analyze({ root: APP, paths: ['src'] });
    expect(report.inherited.status).toBe('read');
    expect(row(report, 'chrome')).toMatchObject({ minimum: '117', codeMinimum: '92', limitedBy: [], limitedByPackages: [{ package: 'deep-dep', version: '1.2.0', features: [GROUP_BY] }] });
    expect(row(report, 'firefox')).toMatchObject({ minimum: '119', limitedByPackages: [{ package: 'deep-dep' }] });
    expect(row(report, 'safari')).toMatchObject({ minimum: '16', codeMinimum: '15.4', limitedBy: [], limitedByPackages: [{ package: 'list-utils', version: '2.0.0', features: [TO_SORTED] }] });
    const listUtils = report.inherited.packages.find((p) => p.package === 'list-utils')!;
    expect(listUtils.datasets['browser-compat-data']).toBe('7.2.0');
    expect(validate(JSON.parse(formatReport(report, 'json')))).toBe(true);
  });

  it('finds the same package when run from the repository root', async () => {
    const local = await analyze({ root: APP, paths: ['src'] });
    const fromRoot = await analyze({ root: ROOT, paths: ['tests/fixtures/manifest/app/src'] });
    const prefix = 'tests/fixtures/manifest/app/';
    const strip = (r: Report) => ({
      ...r.inherited,
      packages: r.inherited.packages.map((p) => ({ ...p, manifest: p.manifest.replace(prefix, '') })),
      invalid: r.inherited.invalid.map((i) => ({ ...i, manifest: i.manifest.replace(prefix, '') })),
    });
    expect(strip(fromRoot)).toEqual(strip(local));
    expect(fromRoot.browsers).toEqual(local.browsers);
  });

  it('follows devDependencies with inheritDevDependencies', async () => {
    const report = await analyze({ root: APP, paths: ['src'], inheritDevDependencies: true });
    expect(row(report, 'safari')).toMatchObject({ minimum: '18', limitedByPackages: [{ package: 'dev-only' }] });
    expect(report.options.inheritDevDependencies).toBe(true);
  });

  it('can be turned off by option or config', async () => {
    for (const options of [{ inherit: false }, { config: { inherit: false } }]) {
      const report = await analyze({ root: APP, paths: ['src'], ...options });
      expect(report.inherited).toEqual({ status: 'disabled', packages: [], withoutManifest: [], invalid: [], missing: [] });
      expect(row(report, 'safari').minimum).toBe('15.4');
      expect('codeMinimum' in row(report, 'safari')).toBe(false);
    }
  });

  it('keeps the minimums of existing fixtures', async () => {
    const ship = await analyze({ root: path.join(FIXTURES, 'ship'), paths: ['dist'], kind: 'output' });
    expect(ship.inherited).toEqual({ status: 'read', packages: [], withoutManifest: [], invalid: [], missing: [] });
    const incident = await analyze({ root: FIXTURES, paths: ['incident'] });
    const plain = await analyze({ root: FIXTURES, paths: ['incident'], inherit: false });
    expect(incident.inherited.status).toBe('read');
    expect(incident.inherited.packages).toEqual([]);
    expect(incident.browsers.map((b) => b.minimum)).toEqual(plain.browsers.map((b) => b.minimum));
  });

  it('is no-package-json when nothing is above the analysed paths', async () => {
    const dir = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'br-inherit-'));
    fs.writeFileSync(path.join(dir, 'a.js'), 'export const x = [1].at(-1);\n');
    const report = await analyze({ root: dir, paths: ['.'] });
    expect(report.inherited.status).toBe('no-package-json');
  });

  it('is deterministic', async () => {
    const a = formatReport(await analyze({ root: APP, paths: ['src'] }), 'json');
    const b = formatReport(await analyze({ root: APP, paths: ['src'] }), 'json');
    expect(a).toBe(b);
  });
});
