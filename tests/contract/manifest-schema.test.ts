import fs from 'node:fs';
import path from 'node:path';
import { Ajv2020 } from 'ajv/dist/2020.js';
import { describe, it, expect } from 'vitest';
import { specExample } from '../helpers.js';

const ROOT = path.join(import.meta.dirname, '..', '..');
const validate = new Ajv2020({ strict: false }).compile(JSON.parse(fs.readFileSync(path.join(ROOT, 'schemas', 'manifest-1.json'), 'utf8')));

describe('manifest contract (schemas/manifest-1.json)', () => {
  it('the example in manifest-spec.md §4 validates', () => {
    const valid = validate(specExample().browserRequirements);
    expect(validate.errors ?? []).toEqual([]);
    expect(valid).toBe(true);
  });

  it('rejects another major schemaVersion and accepts unknown properties', () => {
    const manifest = specExample().browserRequirements as Record<string, unknown>;
    expect(validate({ ...manifest, schemaVersion: '2.0.0' })).toBe(false);
    expect(validate({ ...manifest, polyfills: [] })).toBe(true);
  });
});
