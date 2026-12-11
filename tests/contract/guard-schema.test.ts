import fs from 'node:fs';
import path from 'node:path';
import { Ajv2020 } from 'ajv/dist/2020.js';
import { describe, it, expect } from 'vitest';
import { analyze } from '../../src/analysis/analyze.js';
import { createGuardData } from '../../src/model/guard.js';
import { FIXTURES } from '../helpers.js';

const ROOT = path.join(import.meta.dirname, '..', '..');
const validate = new Ajv2020({ strict: false }).compile(JSON.parse(fs.readFileSync(path.join(ROOT, 'schemas', 'guard-1.json'), 'utf8')));

describe('guard data contract (schemas/guard-1.json)', async () => {
  const data = createGuardData(await analyze({ paths: ['src'], root: path.join(FIXTURES, 'guard'), inherit: false }));

  it('the data of the guard fixture validates', () => {
    const valid = validate(data);
    expect(validate.errors ?? []).toEqual([]);
    expect(valid).toBe(true);
  });

  it('rejects a missing or other-major schemaVersion, empty browsers, bad minimums and empty probes', () => {
    const { schemaVersion: _, ...withoutVersion } = data;
    expect(validate(withoutVersion)).toBe(false);
    expect(validate({ ...data, schemaVersion: '2.0.0' })).toBe(false);
    expect(validate({ ...data, browsers: {} })).toBe(false);
    expect(validate({ ...data, browsers: { chrome: { minimum: 'soon', limitedBy: [] } } })).toBe(false);
    expect(validate({ ...data, features: { 'javascript.builtins.Array.toSorted': { kind: 'builtin', probe: [] } } })).toBe(false);
  });

  it('accepts minimum null, "unknown", "not-supported" and unknown properties', () => {
    expect(validate({ ...data, browsers: { a: { minimum: null, limitedBy: [] }, b: { minimum: 'unknown', limitedBy: [] }, c: { minimum: 'not-supported', limitedBy: [] } } })).toBe(true);
    expect(validate({ ...data, extra: 1 })).toBe(true);
  });
});
