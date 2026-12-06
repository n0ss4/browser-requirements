import fs from 'node:fs';
import path from 'node:path';
import { Ajv2020 } from 'ajv/dist/2020.js';
import { describe, it, expect } from 'vitest';
import { analyze, formatReport } from '../../src/index.js';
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

  it('produces byte-identical JSON on repeated runs', async () => {
    const a = formatReport(await analyze({ paths: ['.'], root: FIXTURES, ignore: ['bad-config'] }), 'json');
    const b = formatReport(await analyze({ paths: ['.'], root: FIXTURES, ignore: ['bad-config'] }), 'json');
    expect(a).toBe(b);
  });

  it('build-output reports of the ship fixture validate (schema 1.1.0)', async () => {
    for (const dir of ['ship/dist', 'ship/dist-unmapped', 'ship/dist-webpack']) {
      const json = JSON.parse(formatReport(await analyze({ paths: [dir], root: FIXTURES, kind: 'output' }), 'json'));
      expect(json.schemaVersion).toBe('1.1.0');
      const valid = validate(json);
      expect(validate.errors ?? []).toEqual([]);
      expect(valid).toBe(true);
    }
  });

  it('records the generated dataset versions', async () => {
    const report = await analyze({ paths: ['incident'], root: FIXTURES });
    expect(report.datasets).toEqual(datasets);
  });
});
