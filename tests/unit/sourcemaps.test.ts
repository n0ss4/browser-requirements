import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, describe, it, expect } from 'vitest';
import { loadSourceMap, mapPosition, normalizeSource, sourceLine, type LoadedMap } from '../../src/analysis/sourcemaps.js';
import { FIXTURES } from '../helpers.js';

const SHIP = path.join(FIXTURES, 'ship');
const read = (relative: string) => fs.readFileSync(path.join(SHIP, relative), 'utf8');

function load(relative: string, root = SHIP) {
  return loadSourceMap(relative, fs.readFileSync(path.join(root, relative), 'utf8'), root);
}

function mapped(relative: string, root = SHIP): LoadedMap {
  const result = load(relative, root);
  if (!('map' in result)) throw new Error(`expected a map for ${relative}: ${JSON.stringify(result.unmapped)}`);
  return result.map;
}

/** 1-based column of the first occurrence of `needle` on line 1 of a bundle. */
const columnOf = (code: string, needle: string) => code.indexOf(needle) + 1;

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'br-maps-'));
afterAll(() => fs.rmSync(tmp, { recursive: true, force: true }));

describe('finding a source map (research R16)', () => {
  it('uses the sourceMappingURL comment', () => {
    expect(mapped('dist/main.js').sources).toContain('src/list.ts');
  });

  it('decodes inline base64 data: maps', () => {
    expect(mapped('dist-unmapped/inline.js').sources).toContain('src/list.ts');
  });

  it('falls back to <file>.map when there is no comment', () => {
    fs.writeFileSync(path.join(tmp, 'hidden.js'), read('dist/main.js').replace(/\/\/# sourceMappingURL=[^\r\n]*(\r?\n)?$/, ''));
    fs.writeFileSync(path.join(tmp, 'hidden.js.map'), read('dist/main.js.map'));
    expect('map' in load('hidden.js', tmp)).toBe(true);
  });

  it('uses the last comment when there are several, and accepts the legacy //@ form', () => {
    const code = `${read('dist-unmapped/nomap.js')}//# sourceMappingURL=missing.js.map\n//@ sourceMappingURL=last.js.map\n`;
    fs.writeFileSync(path.join(tmp, 'last.js'), code);
    fs.writeFileSync(path.join(tmp, 'last.js.map'), read('dist/main.js.map'));
    expect('map' in load('last.js', tmp)).toBe(true);
  });

  it('reports each unmapped reason', () => {
    expect(load('dist-unmapped/nomap.js')).toEqual({ unmapped: { file: 'dist-unmapped/nomap.js', reason: 'no-source-map' } });
    expect(load('dist-unmapped/dangling.js')).toEqual({
      unmapped: { file: 'dist-unmapped/dangling.js', reason: 'source-map-not-found', detail: 'dist-unmapped/dangling.js.map' },
    });
    const invalid = load('dist-unmapped/invalid.js');
    expect('unmapped' in invalid && invalid.unmapped.reason).toBe('invalid-source-map');
  });

  it('treats unparsable JSON as invalid', () => {
    fs.writeFileSync(path.join(tmp, 'bad.js'), 'x();\n//# sourceMappingURL=bad.js.map\n');
    fs.writeFileSync(path.join(tmp, 'bad.js.map'), '{not json');
    const result = load('bad.js', tmp);
    expect('unmapped' in result && result.unmapped.reason).toBe('invalid-source-map');
  });

  it('accepts indexed (sectioned) maps', () => {
    const sectioned = { version: 3, sections: [{ offset: { line: 0, column: 0 }, map: JSON.parse(read('dist/main.js.map')) }] };
    fs.writeFileSync(path.join(tmp, 'sectioned.js'), read('dist-unmapped/nomap.js'));
    fs.writeFileSync(path.join(tmp, 'sectioned.js.map'), JSON.stringify(sectioned));
    const result = load('sectioned.js', tmp);
    expect('map' in result && result.map.sources.some((s) => s.endsWith('src/list.ts'))).toBe(true);
  });

  it('never fetches remote maps', () => {
    fs.writeFileSync(path.join(tmp, 'remote.js'), 'x();\n//# sourceMappingURL=https://example.invalid/remote.js.map\n');
    const result = load('remote.js', tmp);
    expect('unmapped' in result && result.unmapped.reason).toBe('source-map-not-found');
  });
});

describe('mapping positions (research R17)', () => {
  const code = read('dist/main.js');

  it('maps a 1-based generated position to the original 1-based position', () => {
    const map = mapped('dist/main.js');
    expect(mapPosition(map, 1, columnOf(code, 't.toSorted('))).toEqual({ file: 'src/list.ts', line: 1, column: 41 });
    expect(mapPosition(map, 1, columnOf(code, 't.findLast('))?.file).toBe('node_modules/late-dep/index.js');
  });

  it('reads the original line from sourcesContent', () => {
    const map = mapped('dist/main.js');
    expect(sourceLine(map, 'src/list.ts', 1)).toBe('export const sorted = (xs: number[]) => xs.toSorted((a, b) => a - b);');
    expect(sourceLine(map, 'src/nothing.ts', 1)).toBeUndefined();
  });

  it('returns null for a position with no mapping', () => {
    const map = mapped('dist/main.js');
    expect(mapPosition(map, 2, 1)).toBeNull();
  });

  it('makes paths relative to the analysis root', () => {
    const map = mapped('ship/dist/main.js', FIXTURES);
    expect(map.sources).toContain('ship/src/list.ts');
  });
});

describe('normalizing source paths (research R17)', () => {
  const root = path.join(tmp, 'project');
  const mapDir = path.join(root, 'dist');

  it('resolves relative sources against the map directory and sourceRoot', () => {
    expect(normalizeSource('../src/a.ts', { mapDir, root })).toBe('src/a.ts');
    expect(normalizeSource('a.ts', { mapDir, root, sourceRoot: '../src/' })).toBe('src/a.ts');
  });

  it('resolves Turbopack [project] sources from the closest ancestor that has them (Next.js)', () => {
    const workspace = fs.realpathSync(fs.mkdtempSync(path.join(tmp, 'turbo-')));
    const app = path.join(workspace, 'apps', 'web');
    fs.mkdirSync(path.join(app, 'app'), { recursive: true });
    fs.mkdirSync(path.join(app, '.next', 'static', 'chunks'), { recursive: true });
    fs.writeFileSync(path.join(app, 'app', 'page.jsx'), '');
    // Next.js writes a package.json into .next, which must not be taken for the project directory.
    fs.writeFileSync(path.join(app, '.next', 'package.json'), '{"type":"commonjs"}');
    const ctx = { mapDir: path.join(app, '.next', 'static', 'chunks'), root: app };
    expect(normalizeSource('turbopack:///[project]/apps/web/app/page.jsx', ctx)).toBe('app/page.jsx');
    expect(normalizeSource('turbopack:///[project]/apps/web/node_modules/next/dist/x.js', ctx)).toBe('node_modules/next/dist/x.js');
    expect(normalizeSource('../../outside/a.ts', { mapDir, root })).toBe('../outside/a.ts');
  });

  it('strips webpack-style scheme prefixes and resolves them against the project directory', () => {
    fs.mkdirSync(mapDir, { recursive: true });
    fs.writeFileSync(path.join(root, 'package.json'), '{}');
    expect(normalizeSource('webpack://app/./src/a.ts', { mapDir, root })).toBe('src/a.ts');
    expect(normalizeSource('webpack:///./node_modules/x/i.js', { mapDir, root })).toBe('node_modules/x/i.js');
  });

  it('converts absolute paths and file: URLs to root-relative POSIX paths', () => {
    expect(normalizeSource(path.join(root, 'src', 'a.ts'), { mapDir, root })).toBe('src/a.ts');
    expect(normalizeSource(`file://${path.join(root, 'src', 'a.ts').split(path.sep).join('/')}`, { mapDir, root })).toBe('src/a.ts');
  });
});

describe('source paths written for the deploy folder (research R4)', () => {
  it('finds a relative source that does not exist where written, from the map folder upwards', () => {
    const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'br-relocate-')));
    fs.mkdirSync(path.join(root, 'app'), { recursive: true });
    fs.writeFileSync(path.join(root, 'app/app.vue'), '<template />\n');
    // Nuxt: the map is analysed in node_modules/.cache/nuxt/.nuxt/dist/client/_nuxt, but its sources were
    // written for .output/public/_nuxt, two folders deep.
    const mapDir = path.join(root, 'node_modules/.cache/nuxt/.nuxt/dist/client/_nuxt');
    expect(normalizeSource('../../app/app.vue', { mapDir, root })).toBe('app/app.vue');
    // Paths that exist as written, or nowhere, are left as written.
    expect(normalizeSource('../x.js', { mapDir, root })).toBe('node_modules/.cache/nuxt/.nuxt/dist/client/x.js');
  });
});
