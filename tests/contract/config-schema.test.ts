import fs from 'node:fs';
import path from 'node:path';
import { Ajv2020 } from 'ajv/dist/2020.js';
import { describe, it, expect } from 'vitest';
import { ConfigError, validateConfig } from '../../src/config/load.js';
import { FIXTURES } from '../helpers.js';

const SCHEMAS = path.join(import.meta.dirname, '..', '..', 'schemas');
const validate = new Ajv2020({ strict: false }).compile(JSON.parse(fs.readFileSync(path.join(SCHEMAS, 'config-1.json'), 'utf8')));
const read = (dir: string) => JSON.parse(fs.readFileSync(path.join(FIXTURES, dir, 'browser-requirements.config.json'), 'utf8'));

describe('config contract', () => {
  it('the suppressed-config fixture validates', () => {
    expect(validate(read('suppressed-config'))).toBe(true);
  });

  it('the bad-config fixture does not validate', () => {
    expect(validate(read('bad-config'))).toBe(false);
  });

  it('includePolyfilled is a boolean in both the schema and the loader (1.1.0)', () => {
    expect(validate({ includePolyfilled: true })).toBe(true);
    expect(validate({ includePolyfilled: 'yes' })).toBe(false);
    expect(validateConfig({ includePolyfilled: true })).toEqual({ includePolyfilled: true });
    expect(() => validateConfig({ includePolyfilled: 'yes' })).toThrow(ConfigError);
  });

  it('inherit and inheritDevDependencies are booleans in both the schema and the loader (1.2.0)', () => {
    for (const key of ['inherit', 'inheritDevDependencies']) {
      expect(validate({ [key]: false })).toBe(true);
      expect(validate({ [key]: 'no' })).toBe(false);
      expect(validateConfig({ [key]: false })).toEqual({ [key]: false });
      expect(() => validateConfig({ [key]: 'no' })).toThrow(ConfigError);
    }
  });

  it('guard holds the runtime guard file paths in both the schema and the loader (spec 003)', () => {
    const guard = { data: 'src/browser-requirements.json', script: 'public/browser-guard.js' };
    expect(validate({ guard })).toBe(true);
    expect(validateConfig({ guard })).toEqual({ guard });
    expect(validate({ guard: {} })).toBe(true);
    for (const bad of [{ out: 'x' }, { data: '' }, { script: 3 }, 'data.json']) {
      expect(validate({ guard: bad })).toBe(false);
      expect(() => validateConfig({ guard: bad })).toThrow(ConfigError);
    }
  });

  it('next.guard writes or checks the guard files from Next.js builds', () => {
    expect(validate({ next: { guard: 'check' } })).toBe(true);
    expect(validateConfig({ next: { guard: 'write' } })).toEqual({ next: { guard: 'write' } });
    expect(validate({ next: { guard: 'yes' } })).toBe(false);
    expect(() => validateConfig({ next: { guard: 'yes' } })).toThrow(ConfigError);
  });

  it('next is an object of Next.js adapter options in both the schema and the loader (spec 002)', () => {
    const next = { summary: 'line', check: 'safari >= 16', report: { json: 'br.json' }, adapter: '@acme/next-adapter' };
    expect(validate({ next })).toBe(true);
    expect(validateConfig({ next })).toEqual({ next });
    expect(validate({ next: { check: true, summary: false } })).toBe(true);
    for (const bad of [{ deploy: true }, { summary: 'short' }, { check: 1 }, { report: { pdf: 'x' } }, { adapter: 3 }]) {
      expect(validate({ next: bad })).toBe(false);
      expect(() => validateConfig({ next: bad })).toThrow(ConfigError);
    }
  });
});
