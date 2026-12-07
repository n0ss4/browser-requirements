import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, it, expect } from 'vitest';
import { resolveOptions, type IntegrationOptions } from '../../../src/integrations/core.js';
import { appendWarning, createDevChecker } from '../../../src/integrations/dev.js';

const project = (config: object = { targets: 'safari >= 15.4' }) => {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'br-dev-')));
  fs.writeFileSync(path.join(dir, 'browser-requirements.config.json'), JSON.stringify(config));
  return dir;
};

const checker = (config?: object, options: IntegrationOptions = {}, debug?: (message: string) => void) => {
  const root = project(config);
  return { root, dev: createDevChecker({ root, options: resolveOptions({ dev: true, ...options }, root), ...(debug ? { debug } : {}) }) };
};

/** `code` on line `line`, so locations are easy to read. */
const at = (line: number, code: string) => `${'\n'.repeat(line - 1)}${code}\n`;

describe('development warnings (FR-017 – FR-019, research R10)', () => {
  it('warns about a feature above the targets, formatted as in contracts/integrations.md', () => {
    const { root, dev } = checker();
    const warnings = dev.check(path.join(root, 'src/list/sort.ts'), at(42, 'export const s = [3, 1].toSorted();'));
    expect(warnings).toEqual(['[browser-requirements] Array.prototype.toSorted in src/list/sort.ts:42:18 needs Safari 16 (target 15.4)']);
  });

  it('accepts root-relative paths and names every broken target', () => {
    const { dev } = checker({ targets: 'safari >= 15.4, firefox >= 102' });
    const [warning] = dev.check('src/list/sort.ts', 'export const s = [3, 1].toSorted();\n');
    expect(warning).toMatch(/^\[browser-requirements\] Array\.prototype\.toSorted in src\/list\/sort\.ts:1:18 needs /);
    expect(warning).toContain('Safari 16 (target 15.4)');
    expect(warning).toContain('Firefox 115 (target 102)');
  });

  it('warns once per feature per session', () => {
    const { dev } = checker();
    expect(dev.check('src/a.ts', '[3, 1].toSorted();\n')).toHaveLength(1);
    expect(dev.check('src/a.ts', '[3, 1].toSorted();\n')).toEqual([]);
    expect(dev.check('src/b.ts', 'export const b = [2, 1].toSorted();\n')).toEqual([]);
  });

  it('says when a finding is probable', () => {
    const { dev } = checker();
    const [warning] = dev.check('src/sort.js', 'export const sorted = (xs) => xs.toSorted();\n');
    expect(warning).toMatch(/needs Safari 16 \(target 15\.4\) \(probable: receiver type unknown\)$/);
  });

  it('ignores guarded, suppressed, polyfilled and within-target uses', () => {
    const { dev } = checker({
      targets: 'safari >= 15.4',
      suppressions: [{ feature: 'javascript.builtins.Array.toSpliced', reason: 'shipped with a fallback' }],
    });
    expect(dev.check('src/guarded.js', "export const s = (xs) => ('toSorted' in Array.prototype ? [1].toSorted() : xs);\n")).toEqual([]);
    expect(dev.check('src/inline.js', '// browser-requirements-ignore javascript.builtins.Array.toReversed -- tested\n[1].toReversed();\n')).toEqual([]);
    expect(dev.check('src/config.js', '[1].toSpliced(0, 1);\n')).toEqual([]);
    const polyfill = 'if (!Array.prototype.with) {\n  Array.prototype.with = function (i, v) { const c = [...this]; c[i] = v; return c; };\n}\n[1].with(0, 2);\n';
    expect(dev.check('src/polyfilled.js', polyfill)).toEqual([]);
    expect(dev.check('src/within.js', '[1].at(0);\n')).toEqual([]);
  });

  it('counts polyfilled uses with includePolyfilled', () => {
    const { dev } = checker({ targets: 'safari >= 15.4', includePolyfilled: true });
    const polyfill = 'if (!Array.prototype.with) {\n  Array.prototype.with = function (i, v) { const c = [...this]; c[i] = v; return c; };\n}\n[1].with(0, 2);\n';
    expect(dev.check('src/polyfilled.js', polyfill).some((w) => w.includes('Array.prototype.with'))).toBe(true);
  });

  it('skips dependencies and ignored files', () => {
    const { root, dev } = checker({ targets: 'safari >= 15.4', ignore: ['src/legacy/**'] });
    expect(dev.check(path.join(root, 'node_modules/dep/index.js'), '[1].toSorted();\n')).toEqual([]);
    expect(dev.check('src/legacy/old.js', '[1].toSorted();\n')).toEqual([]);
    expect(dev.check('src/new.js', '[1].toSorted();\n')).toHaveLength(1);
  });

  it('never throws: syntax errors and malformed suppressions give no warning and a debug line', () => {
    const debug: string[] = [];
    const { dev } = checker(undefined, {}, (m) => void debug.push(m));
    expect(dev.check('src/broken.ts', 'const = ;\n')).toEqual([]);
    expect(dev.check('src/bad.js', '// browser-requirements-ignore javascript.builtins.Array.toSorted\n[1].toSorted();\n')).toEqual([]);
    expect(debug.join('\n')).toContain('src/bad.js');
  });

  it('names the targets and their source at startup', () => {
    expect(checker().dev.startupMessage()).toBe(
      '[browser-requirements] development hints against safari >= 15.4 (from the configured targets); production builds are authoritative.',
    );
    expect(checker({}, { check: 'firefox >= 102' }).dev.startupMessage()).toContain('against firefox >= 102 (from the check option)');
  });

  it('gives no hints without declared targets, like the build gate', () => {
    const { dev } = checker({});
    expect(dev.check('src/a.ts', '[3, 1].toSorted();\n')).toEqual([]);
    expect(dev.startupMessage()).toBe('[browser-requirements] no targets declared: development hints are off. Set `targets`, `check` or a browserslist config.');
  });

  it("uses the project's browserslist config", () => {
    const root = project({});
    fs.writeFileSync(path.join(root, '.browserslistrc'), 'safari >= 15.4\n');
    const dev = createDevChecker({ root, options: resolveOptions({ dev: true }, root) });
    expect(dev.startupMessage()).toContain('against safari >= 15.4 (from the project browserslist config)');
    expect(dev.check('src/a.ts', '[3, 1].toSorted();\n')).toHaveLength(1);
  });
});

describe('appendWarning', () => {
  it('appends one console.warn on a new last line and keeps earlier lines', () => {
    const message = '[browser-requirements] Array.prototype.toSorted in src/a.ts:1:1 needs Safari 16 (target 15.4)';
    for (const code of ['const a = 1;\nexport { a };\n', 'const a = 1;\nexport { a };']) {
      const out = appendWarning(code, message);
      const lines = out.replace(/\n$/, '').split('\n');
      expect(lines.slice(0, -1).join('\n')).toBe(code.replace(/\n$/, ''));
      expect(lines.at(-1)).toBe(`console.warn(${JSON.stringify(message)});`);
      expect(out.match(/console\.warn/g)).toHaveLength(1);
    }
  });
});
