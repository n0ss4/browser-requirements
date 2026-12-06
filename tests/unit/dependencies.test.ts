import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, it, expect } from 'vitest';
import { findConsumerPackage, readDependencies } from '../../src/analysis/dependencies.js';
import { DEFAULT_BROWSERS } from '../../src/data/browsers.js';
import { FIXTURES } from '../helpers.js';

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'br-deps-'));
const write = (file: string, content: string) => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content);
};

describe('findConsumerPackage (research R25 step 1)', () => {
  it('finds the nearest package.json above the analysed paths, not the root one', () => {
    const root = tmp();
    write(path.join(root, 'package.json'), '{}');
    write(path.join(root, 'apps/web/package.json'), '{}');
    write(path.join(root, 'apps/web/dist/main.js'), '');
    expect(findConsumerPackage(root, ['apps/web/dist'])).toBe(path.join(root, 'apps/web/package.json'));
    expect(findConsumerPackage(root, ['apps/web/dist/main.js'])).toBe(path.join(root, 'apps/web/package.json'));
  });

  it('uses the deepest directory common to several paths', () => {
    const root = tmp();
    write(path.join(root, 'package.json'), '{}');
    write(path.join(root, 'apps/web/package.json'), '{}');
    write(path.join(root, 'apps/web/a/x.js'), '');
    write(path.join(root, 'apps/web/b/y.js'), '');
    write(path.join(root, 'apps/admin/z.js'), '');
    expect(findConsumerPackage(root, ['apps/web/a', 'apps/web/b/y.js'])).toBe(path.join(root, 'apps/web/package.json'));
    expect(findConsumerPackage(root, ['apps/web/a', 'apps/admin'])).toBe(path.join(root, 'package.json'));
  });

  it('returns undefined when no package.json is above the paths', () => {
    const root = tmp();
    write(path.join(root, 'src/a.js'), '');
    expect(findConsumerPackage(root, ['src'])).toBeUndefined();
  });
});

const APP = path.join(FIXTURES, 'manifest', 'app');
const read = (dir: string, includeDev = false, browsers: readonly string[] = DEFAULT_BROWSERS) =>
  readDependencies(path.join(dir, 'package.json'), browsers, { includeDev, root: dir }).inherited;

const manifestOf = (name: string, version: string, extra: Record<string, unknown> = {}) => ({
  name,
  version,
  ...extra,
  browserRequirements: {
    schemaVersion: '1.0.0',
    generator: { name: 'test', version: '1' },
    analyzed: 'source',
    datasets: { 'browser-compat-data': '8.1.12' },
    browsers: { safari: { minimum: '16', limitedBy: ['javascript.builtins.Array.toSorted'] } },
  },
});
const writeJson = (file: string, value: unknown) => write(file, JSON.stringify(value));
const link = (target: string, at: string) => {
  fs.mkdirSync(path.dirname(at), { recursive: true });
  fs.symlinkSync(target, at, 'junction');
};

describe('readDependencies (research R25, R29)', () => {
  it('walks the production graph of the app fixture', () => {
    const inherited = read(APP);
    expect(inherited.status).toBe('read');
    expect(inherited.packages.map((p) => p.package)).toEqual(['deep-dep', 'list-utils']);
    const [deep, list] = inherited.packages;
    expect(deep).toEqual({
      package: 'deep-dep',
      version: '1.2.0',
      manifest: 'node_modules/deep-dep/package.json',
      used: 'manifest',
      browsers: { chrome: '117', firefox: '119' },
      limitedBy: { chrome: ['javascript.builtins.Object.groupBy'], firefox: ['javascript.builtins.Object.groupBy'] },
      missingBrowsers: DEFAULT_BROWSERS.filter((b) => b !== 'chrome' && b !== 'firefox'),
      datasets: { 'browser-compat-data': '8.1.12', 'web-features': '3.49.0' },
      analyzed: 'output',
    });
    expect(list).toMatchObject({ package: 'list-utils', version: '2.0.0', manifest: 'node_modules/list-utils/package.json', missingBrowsers: [] });
    expect(list!.browsers.safari).toBe('16');
    expect(list!.datasets['browser-compat-data']).toBe('7.2.0');
    expect(inherited.withoutManifest).toEqual(['plain-dep']);
    expect(inherited.invalid).toEqual([{ package: 'bad-lib', version: '0.1.0', manifest: 'node_modules/bad-lib/package.json', reason: expect.stringContaining('unsupported schemaVersion') }]);
    expect(inherited.missing).toEqual(['missing-dep']);
  });

  it('restricts browsers to the requested ones', () => {
    const inherited = read(APP, false, ['safari', 'chrome']);
    expect(inherited.packages[0]).toMatchObject({ browsers: { chrome: '117' }, missingBrowsers: ['safari'] });
    expect(Object.keys(inherited.packages[1]!.browsers)).toEqual(['safari', 'chrome']);
  });

  it('follows devDependencies only when asked', () => {
    expect(read(APP).packages.map((p) => p.package)).not.toContain('dev-only');
    expect(read(APP, true).packages.map((p) => p.package)).toContain('dev-only');
  });

  it('returns the full manifest of every inherited package', () => {
    const { inherited, manifests } = readDependencies(path.join(APP, 'package.json'), DEFAULT_BROWSERS, { includeDev: false, root: APP });
    expect(manifests.get(inherited.packages[1]!)?.generator.version).toBe('0.3.0');
  });

  it('resolves a pnpm layout through real paths and reports the first-found location', () => {
    const root = tmp();
    writeJson(path.join(root, 'package.json'), { dependencies: { a: '1' } });
    const store = path.join(root, 'node_modules/.pnpm/a@1.0.0/node_modules');
    writeJson(path.join(store, 'a/package.json'), manifestOf('a', '1.0.0', { dependencies: { b: '1' } }));
    writeJson(path.join(store, 'b/package.json'), manifestOf('b', '1.0.0'));
    link(path.join(store, 'a'), path.join(root, 'node_modules/a'));
    const inherited = read(root);
    expect(inherited.packages.map((p) => [p.package, p.manifest])).toEqual([
      ['a', 'node_modules/a/package.json'],
      ['b', 'node_modules/.pnpm/a@1.0.0/node_modules/b/package.json'],
    ]);
    expect(inherited.missing).toEqual([]);
  });

  it('resolves hoisted dependencies from a parent node_modules', () => {
    const root = tmp();
    writeJson(path.join(root, 'package.json'), { dependencies: { a: '1' } });
    writeJson(path.join(root, 'node_modules/a/package.json'), manifestOf('a', '1.0.0', { dependencies: { b: '1' } }));
    writeJson(path.join(root, 'node_modules/b/package.json'), manifestOf('b', '2.0.0'));
    expect(read(root).packages.map((p) => `${p.package}@${p.version}`)).toEqual(['a@1.0.0', 'b@2.0.0']);
  });

  it('terminates on cycles and lists each package once', () => {
    const root = tmp();
    writeJson(path.join(root, 'package.json'), { dependencies: { a: '1' } });
    writeJson(path.join(root, 'node_modules/a/package.json'), { name: 'a', version: '1.0.0', dependencies: { b: '1' } });
    writeJson(path.join(root, 'node_modules/b/package.json'), { name: 'b', version: '1.0.0', dependencies: { a: '1' } });
    expect(read(root).withoutManifest).toEqual(['a', 'b']);
  });

  it('does not report unresolved optional dependencies and does not follow peers', () => {
    const root = tmp();
    writeJson(path.join(root, 'package.json'), { dependencies: { a: '1' }, optionalDependencies: { gone: '1' } });
    writeJson(path.join(root, 'node_modules/a/package.json'), { name: 'a', version: '1.0.0', peerDependencies: { p: '1' } });
    writeJson(path.join(root, 'node_modules/p/package.json'), manifestOf('p', '1.0.0'));
    const inherited = read(root);
    expect(inherited).toMatchObject({ status: 'read', packages: [], withoutManifest: ['a'], missing: [] });
  });

  it('is not-installed when dependencies are declared but none resolves', () => {
    const root = tmp();
    writeJson(path.join(root, 'package.json'), { dependencies: { a: '1', b: '1' } });
    expect(read(root)).toEqual({ status: 'not-installed', packages: [], withoutManifest: [], invalid: [], missing: [] });
  });

  it('is read with empty lists when nothing is declared', () => {
    const root = tmp();
    writeJson(path.join(root, 'package.json'), { name: 'x' });
    expect(read(root)).toEqual({ status: 'read', packages: [], withoutManifest: [], invalid: [], missing: [] });
  });

  it('lists an unreadable package.json as invalid', () => {
    const root = tmp();
    writeJson(path.join(root, 'package.json'), { dependencies: { a: '1' } });
    write(path.join(root, 'node_modules/a/package.json'), '{ nope');
    expect(read(root).invalid).toEqual([{ package: 'a', manifest: 'node_modules/a/package.json', reason: expect.stringContaining('package.json') }]);
  });

  it('is deterministic', () => {
    expect(read(APP)).toEqual(read(APP));
  });
});
