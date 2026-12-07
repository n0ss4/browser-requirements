import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect } from 'vitest';
import { copyFixture, readReport } from './helpers.js';
import { buildWith, HOSTS } from './hosts.js';

/**
 * A core-js module for `toSorted`, written so that no install pattern matches it (core-js installs through
 * its own export helper): without a source map, only the bundler's module list can tell it is there.
 */
function addCoreJs(dir: string): void {
  const pkg = path.join(dir, 'node_modules/core-js');
  fs.mkdirSync(path.join(pkg, 'modules'), { recursive: true });
  fs.mkdirSync(path.join(pkg, 'internals'), { recursive: true });
  fs.writeFileSync(path.join(pkg, 'package.json'), '{ "name": "core-js", "version": "3.99.0", "type": "module", "sideEffects": true }\n');
  fs.writeFileSync(
    path.join(pkg, 'internals/export.js'),
    'export default function $(options, methods) {\n  var target = globalThis[options.target];\n  var where = options.proto ? target.prototype : target;\n  for (var key in methods) if (!(key in where)) where[key] = methods[key];\n}\n',
  );
  fs.writeFileSync(
    path.join(pkg, 'modules/es.array.to-sorted.js'),
    "import $ from '../internals/export.js';\n$({ target: 'Array', proto: true }, { toSorted: function (compare) { return Array.prototype.slice.call(this).sort(compare); } });\n",
  );
  const main = path.join(dir, 'src/main.js');
  fs.writeFileSync(main, `import 'core-js/modules/es.array.to-sorted.js';\n${fs.readFileSync(main, 'utf8')}`);
}

describe.each(HOSTS)('%s without source maps: bundled polyfills from the module list', (host) => {
  it('recognises bundled core-js, so check passes; without it, check fails', async () => {
    const dir = copyFixture();
    addCoreJs(dir);
    const error = await buildWith(host, dir, { check: 'safari >= 15.4', summary: false, report: { json: 'br.json' } }, false);
    expect(error).toBeNull();
    const report = readReport(path.join(dir, 'br.json'));
    expect(report.unmapped.length).toBeGreaterThan(0);
    expect(report.polyfills).toContainEqual(expect.objectContaining({ feature: 'javascript.builtins.Array.toSorted', via: 'package', package: 'core-js' }));
    expect(report.findings.find((f) => f.feature === 'javascript.builtins.Array.toSorted')?.polyfilled).toMatchObject({ via: 'package', package: 'core-js' });

    const plain = copyFixture();
    const failure = await buildWith(host, plain, { check: 'safari >= 15.4', summary: false }, false);
    expect(failure).toMatch(/Safari 15\.4: needs 16/);
    // The failure says the locations are the build's, and how to find the code.
    expect(failure).toContain('Locations are in the build output: 1 file has no source map');
    expect(failure).toContain('browser-requirements analyze src');
  });
});
