import fs from 'node:fs';
import path from 'node:path';
import { Ajv2020 } from 'ajv/dist/2020.js';
import { describe, it, expect } from 'vitest';
import { analyze, analyzeOutput, formatReport } from '../../src/index.js';
import { datasets } from '../../src/data/features.js';
import { FIXTURES } from '../helpers.js';

const ROOT = path.join(import.meta.dirname, '..', '..');
const ajv = new Ajv2020({ strict: false });
const validate = ajv.compile(JSON.parse(fs.readFileSync(path.join(ROOT, 'schemas', 'report-1.json'), 'utf8')));

// bad-config is invalid on purpose (US2): analyze rejects it with ConfigError.
const fixtureDirs = fs.readdirSync(FIXTURES).filter((d) => d !== 'bad-config' && fs.statSync(path.join(FIXTURES, d)).isDirectory());

describe('report contract (FR-016, FR-019)', () => {
  for (const dir of fixtureDirs) {
    it(`report for ${dir} validates against schemas/report-1.json`, async () => {
      const json = JSON.parse(formatReport(await analyze({ paths: [dir], root: FIXTURES }), 'json'));
      const valid = validate(json);
      expect(validate.errors ?? []).toEqual([]);
      expect(valid).toBe(true);
    });
  }

  it('reports carry one remedy per counting feature, of every kind, valid against the schema (1.4.0, spec 004)', async () => {
    const report = await analyze({ paths: ['.'], root: FIXTURES, ignore: ['bad-config'] });
    const counting = new Set(report.findings.filter((f) => f.confidence === 'certain' && !f.guarded && !f.suppressed && !f.polyfilled && !f.feature.startsWith('css.') && !f.feature.startsWith('html.')).map((f) => f.feature));
    expect(report.remedies?.map((r) => r.feature)).toEqual([...counting].sort());
    expect(new Set(report.remedies?.map((r) => r.kind))).toEqual(new Set(['polyfill', 'transpile', 'guard']));
    expect(validate(JSON.parse(formatReport(report, 'json')))).toBe(true);
    expect(validate.errors ?? []).toEqual([]);
  });

  it('produces byte-identical JSON on repeated runs', async () => {
    const a = formatReport(await analyze({ paths: ['.'], root: FIXTURES, ignore: ['bad-config'] }), 'json');
    const b = formatReport(await analyze({ paths: ['.'], root: FIXTURES, ignore: ['bad-config'] }), 'json');
    expect(a).toBe(b);
  });

  it('build-output reports of the ship fixture validate (schema 1.8.0)', async () => {
    for (const dir of ['ship/dist', 'ship/dist-unmapped', 'ship/dist-webpack']) {
      const json = JSON.parse(formatReport(await analyze({ paths: [dir], root: FIXTURES, kind: 'output' }), 'json'));
      expect(json.schemaVersion).toBe('1.8.0');
      const valid = validate(json);
      expect(validate.errors ?? []).toEqual([]);
      expect(valid).toBe(true);
    }
  });

  it('records the generated dataset versions', async () => {
    const report = await analyze({ paths: ['incident'], root: FIXTURES });
    expect(report.datasets).toEqual(datasets);
  });

  it('reports from a build integration validate, with analyzed.build (1.3.0)', async () => {
    const root = path.join(FIXTURES, 'ship');
    const code = fs.readFileSync(path.join(root, 'dist', 'main.js'), 'utf8');
    const map = fs.readFileSync(path.join(root, 'dist', 'main.js.map'), 'utf8');
    const build = { tool: 'vite' as const, environment: 'client', excluded: [{ file: 'dist/server/entry.js', reason: 'server-output' as const }] };
    const json = JSON.parse(formatReport(await analyzeOutput({ root, units: [{ file: 'dist/main.js', code, map }], build }), 'json'));
    expect(json.analyzed.build).toEqual(build);
    const valid = validate(json);
    expect(validate.errors ?? []).toEqual([]);
    expect(valid).toBe(true);
    expect(validate({ ...json, analyzed: { ...json.analyzed, build: { ...build, tool: 'parcel' } } })).toBe(false);
  });
});
