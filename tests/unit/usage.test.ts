import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, it, expect } from 'vitest';
import { ConfigError as UsageError } from '../../src/config/load.js';
import { loadUsage } from '../../src/model/coverage.js';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'usage-'));

describe('loadUsage (spec 005, research R1)', () => {
  it('reads global usage and records the data version', () => {
    const u = loadUsage('global', { root: dir });
    expect(u.audience).toEqual({ kind: 'global', name: 'global' });
    expect(u.data).toMatch(/^caniuse-lite \d+\.\d+\.\d+$/);
    expect(u.entries.length).toBeGreaterThan(100);
    expect(u.entries.every((e) => e.share >= 0)).toBe(true);
  });

  it('reads a country', () => {
    expect(loadUsage('es', { root: dir })).toMatchObject({ audience: { kind: 'region', name: 'ES' } });
  });

  it('rejects an unknown country', () => {
    expect(() => loadUsage('XX', { root: dir })).toThrow(UsageError);
  });

  it('reads a statistics file, plain or wrapped in dataByBrowser', () => {
    fs.writeFileSync(path.join(dir, 'a.json'), JSON.stringify({ safari: { '17.0': 3.5 }, ios_saf: { '16.0-16.1': 1 } }));
    fs.writeFileSync(path.join(dir, 'b.json'), JSON.stringify({ dataByBrowser: { chrome: { '120': 9 } } }));
    expect(loadUsage('a.json', { root: dir })).toEqual({
      audience: { kind: 'file', name: 'a.json' },
      data: 'file',
      entries: [{ name: 'ios_saf', version: '16.0-16.1', share: 1 }, { name: 'safari', version: '17.0', share: 3.5 }],
    });
    expect(loadUsage('b.json', { root: dir }).entries).toEqual([{ name: 'chrome', version: '120', share: 9 }]);
  });

  it('rejects a missing or invalid file', () => {
    expect(() => loadUsage('missing.json', { root: dir })).toThrow(UsageError);
    fs.writeFileSync(path.join(dir, 'bad.json'), JSON.stringify({ safari: { '17': 'a lot' } }));
    expect(() => loadUsage('bad.json', { root: dir })).toThrow(/bad\.json/);
  });
});
