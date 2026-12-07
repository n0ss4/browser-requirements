import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, it, expect } from 'vitest';
import adapter from '../../../src/integrations/next.js';
import { captureLogs, copyFixture, readReport, type Captured } from '../../integration/integrations/helpers.js';
import { FIXTURES } from '../../helpers.js';

const SHIP_DIST = path.join(FIXTURES, 'ship', 'dist');

/** A fake Next.js project: the ship bundle as a client chunk, a CSS file, and a server chunk. */
function nextProject(config?: object, withMap = true) {
  const dir = copyFixture(path.join(FIXTURES, 'ship'));
  const chunks = path.join(dir, '.next', 'static', 'chunks');
  fs.mkdirSync(chunks, { recursive: true });
  fs.copyFileSync(path.join(SHIP_DIST, 'main.js'), path.join(chunks, 'main.js'));
  if (withMap) fs.copyFileSync(path.join(SHIP_DIST, 'main.js.map'), path.join(chunks, 'main.js.map'));
  fs.writeFileSync(path.join(dir, '.next', 'static', 'app.css'), 'body{}');
  fs.mkdirSync(path.join(dir, '.next', 'server'), { recursive: true });
  fs.writeFileSync(path.join(dir, '.next', 'server', 'page.js'), 'Iterator.from([]).toArray();');
  if (config) fs.writeFileSync(path.join(dir, 'browser-requirements.config.json'), JSON.stringify(config));
  const staticFile = (rel: string) => ({ id: rel, filePath: path.join(dir, rel), pathname: `/_next/${rel.slice(6)}`, type: 'STATIC_FILE', immutableHash: undefined });
  const ctx = {
    projectDir: dir,
    repoRoot: dir,
    distDir: path.join(dir, '.next'),
    nextVersion: '16.5.0',
    buildId: 'b',
    config: {},
    routing: {},
    outputs: { pages: [], pagesApi: [], appPages: [], appRoutes: [], prerenders: [], staticFiles: ['.next/static/chunks/main.js', '.next/static/chunks/main.js.map', '.next/static/app.css'].filter((f) => withMap || !f.endsWith('.map')).map(staticFile) },
  };
  return { dir, ctx };
}

const run = (ctx: unknown) => (adapter.onBuildComplete as (c: unknown) => Promise<void>)(ctx);

let logs: Captured | undefined;
afterEach(() => logs?.restore());

describe('Next.js adapter (FR-016, research R6)', () => {
  it('analyses the client chunks under .next/static and prints one summary line by default', async () => {
    const { dir, ctx } = nextProject({ next: { report: { json: 'br.json' } } });
    logs = captureLogs();
    await run(ctx);
    logs.restore();
    expect(logs.text()).toMatch(/Runs on .*Safari 15\.4\+/);
    const report = readReport(path.join(dir, 'br.json'));
    expect(report.analyzed.build?.tool).toBe('next');
    expect(report.analyzed.files).toBe(1);
    expect(report.findings.some((f) => f.feature.startsWith('javascript.builtins.Iterator.'))).toBe(false);
    expect(report.findings.find((f) => f.feature === 'javascript.builtins.Array.findLast')?.origin).toMatchObject({ type: 'dependency', package: 'late-dep' });
  });

  it('leaves out the nomodule polyfill files listed in build-manifest.json', async () => {
    const { dir, ctx } = nextProject({ next: { summary: false, report: { json: 'br.json' } } });
    const polyfill = path.join(dir, '.next', 'static', 'chunks', 'polyfills.js');
    fs.writeFileSync(polyfill, 'RegExp.escape("x");');
    fs.writeFileSync(path.join(dir, '.next', 'build-manifest.json'), JSON.stringify({ polyfillFiles: ['static/chunks/polyfills.js'] }));
    ctx.outputs.staticFiles.push({ id: 'p', filePath: polyfill, pathname: '/_next/static/chunks/polyfills.js', type: 'STATIC_FILE', immutableHash: undefined });
    await run(ctx);
    const report = readReport(path.join(dir, 'br.json'));
    expect(report.analyzed.files).toBe(1);
    expect(report.analyzed.build?.excluded).toEqual([{ file: '.next/static/chunks/polyfills.js', reason: 'nomodule-polyfill' }]);
    expect(report.findings.some((f) => f.feature === 'javascript.builtins.RegExp.escape')).toBe(false);
  });

  it('reports chunks without maps as unmapped instead of guessing', async () => {
    const { dir, ctx } = nextProject({ next: { summary: false, report: { json: 'br.json' } } }, false);
    await run(ctx);
    // The chunk names its map in a sourceMappingURL comment, which is looked up like the CLI does.
    expect(readReport(path.join(dir, 'br.json')).unmapped).toEqual([{ file: '.next/static/chunks/main.js', reason: 'source-map-not-found', detail: '.next/static/chunks/main.js.map' }]);
  });

  it('throws the check explanation when the gate fails', async () => {
    const { ctx } = nextProject({ next: { summary: false, check: 'safari >= 15' } });
    await expect(run(ctx)).rejects.toThrow(/Safari 15: needs 15\.4[\s\S]*Array\.prototype\.findLast/);
  });

  it('calls the delegate adapter after its own work', async () => {
    const { dir, ctx } = nextProject();
    fs.writeFileSync(path.join(dir, 'delegate.mjs'), `export default { name: 'delegate', modifyConfig: (c) => ({ ...c, delegated: true }), async onBuildComplete(ctx) { (await import('node:fs')).writeFileSync(ctx.projectDir + '/delegate-ran', 'yes'); } };\n`);
    fs.writeFileSync(path.join(dir, 'browser-requirements.config.json'), JSON.stringify({ next: { summary: false, adapter: './delegate.mjs' } }));
    const modified = await (adapter.modifyConfig as (c: object, x: object) => Promise<object>)({ a: 1 }, { phase: 'phase-production-build', nextVersion: '16.5.0', projectDir: dir });
    expect(modified).toEqual({ a: 1, delegated: true });
    await run(ctx);
    expect(fs.readFileSync(path.join(dir, 'delegate-ran'), 'utf8')).toBe('yes');
  });
});
