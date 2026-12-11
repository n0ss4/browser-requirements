import { describe, it, expect } from 'vitest';
import { remedyFor } from '../../src/model/remedies.js';
import type { Finding, Origin } from '../../src/model/types.js';
import { dependencyAdvice, remedyLines } from '../../src/output/remedies.js';

const finding = (feature: string, origin: Origin): Finding => ({ feature, name: feature, location: { file: 'a.js', line: 1, column: 1 }, confidence: 'certain', origin, guarded: false, snippet: '' });
const PRIVATE = 'javascript.classes.private_class_fields';
const lines = (feature: string, origins: Origin[], tool?: Parameters<typeof dependencyAdvice>[0]) =>
  remedyLines(remedyFor(feature, { findings: origins.map((o) => finding(feature, o)), installed: false }), { browser: 'safari', target: '14', support: '14.1', ...(tool ? { tool } : {}) });

describe('transpile advice (spec 004, US2, research R4)', () => {
  it("tells the project's own code to widen the transpiler's targets", () => {
    expect(lines(PRIVATE, [{ type: 'project' }])).toEqual(["fix (likely): transpilable; make the transpiler's targets include Safari 14"]);
  });

  it.each([
    ['webpack', 'zod is probably not transpiled; include it in the JS loader (exclude: /node_modules\\/(?!(zod)\\/)/)'],
    ['rspack', 'zod is probably not transpiled; include it in the JS loader (exclude: /node_modules\\/(?!(zod)\\/)/)'],
    ['next', "zod is probably not transpiled; add transpilePackages: ['zod'] to next.config"],
    ['vite', 'Vite lowers dependencies to build.target: set it to include the browser, or use @vitejs/plugin-legacy'],
    ['rollup', 'zod is probably not transpiled; include it in the Babel plugin (its exclude / include options)'],
    ['rolldown', 'zod is probably not transpiled; include it in the Babel plugin (its exclude / include options)'],
    ['esbuild', 'esbuild lowers dependencies to its target option: set it to include the browser'],
  ] as const)('names the %s option for a dependency', (tool, advice) => {
    expect(lines(PRIVATE, [{ type: 'dependency', package: 'zod' }], tool)).toEqual([`fix (likely): transpilable; ${advice}`]);
  });

  it('gives the common options when the build tool is unknown, escaping package names', () => {
    expect(dependencyAdvice(undefined, ['@scope/a.b'])).toBe(
      "@scope/a.b is probably not transpiled; webpack: include it in the JS loader (exclude: /node_modules\\/(?!(@scope\\/a\\.b)\\/)/); Next.js: transpilePackages: ['@scope/a.b']",
    );
  });

  it('covers code in both the project and dependencies', () => {
    expect(lines(PRIVATE, [{ type: 'project' }, { type: 'dependency', package: 'zod' }], 'next')[0]).toBe(
      "fix (likely): transpilable; make the transpiler's targets include Safari 14; zod is probably not transpiled; add transpilePackages: ['zod'] to next.config",
    );
  });

  it('adds the transpiler note', () => {
    expect(lines('javascript.statements.async_generator_function', [{ type: 'project' }])[0]).toContain('(Babel; esbuild cannot lower it below ES2018)');
  });

  it('says bundlers handle bundler-only syntax', () => {
    expect(lines('javascript.operators.import_meta', [{ type: 'project' }])).toEqual(['fix (likely): bundlers remove or replace it; this code was probably not bundled']);
  });

  it('sends syntax that cannot be lowered to the guard options', () => {
    expect(lines('javascript.operators.await.top_level', [{ type: 'project' }])).toEqual([
      'fix: cannot be lowered. Load that code with import() behind a check, require Safari 14.1, or tell old browsers with the runtime guard',
    ]);
  });
});

describe('advice for inherited manifests (spec 004, US3)', () => {
  it('suggests updating or replacing the package', async () => {
    const { checkTargets } = await import('../../src/model/targets.js');
    const { targetCheckToText } = await import('../../src/output/text.js');
    const report = {
      schemaVersion: '1.4.0', tool: { name: 'browser-requirements' as const, version: '1' }, analyzed: { kind: 'source' as const, root: '.' as const, files: 1 },
      datasets: { 'browser-compat-data': '8.1.12', 'web-features': '3.49.0' }, browsers: [{ browser: 'safari', minimum: '17', limitedBy: [], next: [] }], baseline: { status: false as const },
      findings: [], suppressions: [], skipped: [], polyfills: [], unmapped: [], options: { includePolyfilled: false, inheritDevDependencies: false }, remedies: [],
      inherited: {
        status: 'read' as const, withoutManifest: [], invalid: [], missing: [],
        packages: [{ package: 'lib', version: '2.0.0', manifest: 'node_modules/lib/package.json', used: 'manifest' as const, browsers: { safari: '17' }, limitedBy: { safari: ['api.CSSStyleSheet.replaceSync'] }, missingBrowsers: [], datasets: {}, analyzed: 'source' as const }],
      },
    };
    const targets = { query: 'safari 15', source: 'argument' as const, browsers: [{ browser: 'safari', version: '15' }] };
    const text = targetCheckToText(targets, checkTargets(report, targets), { remedies: report.remedies });
    expect(text).toContain('      fix: update or replace lib, or require Safari 17');
    expect(text).not.toContain('After these polyfills');
  });
});
