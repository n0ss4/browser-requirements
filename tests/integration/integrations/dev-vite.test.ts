import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, it, expect } from 'vitest';
import type { ViteDevServer } from 'vite';
import { copyFixture } from './helpers.js';

const WARNING = /^\[browser-requirements\] Array\.prototype\.toSorted in src\/list\/sort\.js:2:\d+ needs Safari 16 \(target 15\.4\)/;

let server: ViteDevServer | undefined;
afterEach(async () => {
  await server?.close();
  server = undefined;
});

async function start(options: object) {
  const dir = copyFixture();
  fs.writeFileSync(path.join(dir, 'src/other.js'), 'export const other = (xs) => [...xs].toSorted();\n');
  fs.writeFileSync(path.join(dir, 'src/broken.js'), 'export const = ;\n');
  const lines: string[] = [];
  const push = (m: string) => void lines.push(m);
  const customLogger = { info: push, warn: push, warnOnce: push, error: push, clearScreen() {}, hasErrorLogged: () => false, hasWarned: false };
  const vite = await import('vite');
  const plugin = (await import('../../../src/integrations/vite.js')).default(options);
  server = await vite.createServer({
    root: dir,
    configFile: false,
    logLevel: 'info',
    customLogger,
    plugins: [plugin],
    server: { middlewareMode: true, ws: false, watch: null },
    optimizeDeps: { noDiscovery: true, include: [] },
  });
  return { server, lines, warnings: () => lines.filter((l) => l.startsWith('[browser-requirements]') && !l.includes('development hints')) };
}

describe('Vite dev server warnings (US4, research R10)', () => {
  it('warns once in the terminal, never changes the served module, and never blocks', async () => {
    const { server, lines, warnings } = await start({ dev: true, targets: 'safari >= 15.4' });
    const plain = await start({ targets: 'safari >= 15.4' });
    const untouched = (await plain.server.transformRequest('/src/list/sort.js'))!.code;
    await plain.server.close();
    expect(lines.join('\n')).toContain('[browser-requirements] development hints against safari >= 15.4 (from the targets option or browser-requirements.config.json); production builds are authoritative.');

    const first = await server.transformRequest('/src/list/sort.js');
    expect(warnings()).toHaveLength(1);
    expect(warnings()[0]).toMatch(WARNING);
    expect(first!.code).toBe(untouched);

    // Same module again (a new transform after invalidation) and another module using the same feature.
    server.moduleGraph.invalidateAll();
    const again = await server.transformRequest('/src/list/sort.js');
    const other = await server.transformRequest('/src/other.js');
    expect(warnings()).toHaveLength(1);
    expect(again!.code).not.toContain('console.warn');
    expect(other!.code).not.toContain('console.warn');

    // A parse error is Vite's to report, never the integration's.
    const error = await server.transformRequest('/src/broken.js').then(() => null, (e: { plugin?: string }) => e);
    expect(error?.plugin ?? '').not.toMatch(/browser-requirements/);
  });

  it('leaves guarded modules alone and does nothing without dev: true', async () => {
    const dev = await start({ dev: true, targets: 'safari >= 15.4' });
    const guarded = await dev.server.transformRequest('/src/guarded.js');
    expect(guarded!.code).not.toContain('console.warn');
    expect(dev.warnings()).toEqual([]);
    await dev.server.close();

    const off = await start({ targets: 'safari >= 15.4' });
    const sort = await off.server.transformRequest('/src/list/sort.js');
    expect(sort!.code).not.toContain('console.warn');
    expect(off.lines.join('\n')).not.toContain('[browser-requirements]');
  });
});
