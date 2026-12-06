import { describe, it, expect } from 'vitest';
import { featuresForSource, featuresForSpecifier } from '../../src/data/polyfills.js';
import { analyzeSource } from '../../src/analysis/walk.js';

const TO_SORTED = 'javascript.builtins.Array.toSorted';
const GROUP_BY = 'javascript.builtins.Object.groupBy';

describe('known polyfill packages (research R19, Clarification Q1)', () => {
  it('recognizes core-js modules in source map paths', () => {
    expect(featuresForSource('node_modules/core-js/modules/es.array.to-sorted.js')).toEqual({ package: 'core-js', features: [TO_SORTED] });
    expect(featuresForSource('../node_modules/.pnpm/core-js@3.51.0/node_modules/core-js/modules/es.object.group-by.js')?.features).toEqual([GROUP_BY]);
    expect(featuresForSource('node_modules/core-js/internals/export.js')).toBeNull();
    expect(featuresForSource('src/main.ts')).toBeNull();
  });

  it('recognizes es-shims and reviewed packages in source map paths', () => {
    expect(featuresForSource('node_modules/array.prototype.tosorted/implementation.js')).toEqual({ package: 'array.prototype.tosorted', features: [TO_SORTED] });
    expect(featuresForSource('node_modules/whatwg-fetch/dist/fetch.umd.js')).toEqual({ package: 'whatwg-fetch', features: ['api.fetch'] });
    expect(featuresForSource('node_modules/date-fns/max.mjs')).toBeNull();
  });

  it('recognizes core-js entry points and modules as import specifiers', () => {
    expect(featuresForSpecifier('core-js/actual/array/to-sorted')?.features).toEqual([TO_SORTED]);
    expect(featuresForSpecifier('core-js/stable/object/group-by.js')?.features).toEqual([GROUP_BY]);
    expect(featuresForSpecifier('core-js/modules/es.array.to-sorted.js')?.features).toEqual([TO_SORTED]);
    expect(featuresForSpecifier('core-js/es/array')?.features).toContain(TO_SORTED);
    expect(featuresForSpecifier('core-js/es/array')?.features).not.toContain(GROUP_BY);
  });

  it('treats whole-package entries as covering every core-js feature', () => {
    for (const whole of ['core-js', 'core-js/stable', 'core-js/actual', 'core-js/full']) {
      const result = featuresForSpecifier(whole);
      expect(result?.features).toContain(TO_SORTED);
      expect(result?.features).toContain(GROUP_BY);
    }
  });

  it('recognizes other polyfill packages and ignores everything else', () => {
    expect(featuresForSpecifier('array.prototype.tosorted/auto')?.features).toEqual([TO_SORTED]);
    expect(featuresForSpecifier('whatwg-fetch')).toEqual({ package: 'whatwg-fetch', features: ['api.fetch'] });
    expect(featuresForSpecifier('react')).toBeNull();
    expect(featuresForSpecifier('./core-js')).toBeNull();
  });
});

describe('import and require specifiers in analysed files', () => {
  const specifiers = (code: string, file = 'a.ts') => analyzeSource(file, code).specifiers.map((s) => s.value);

  it('collects static, side-effect and require imports with their location', () => {
    const code = "import 'core-js/actual/array/to-sorted';\nimport x from 'whatwg-fetch';\nconst y = require('object.groupby');\n";
    expect(specifiers(code)).toEqual(['core-js/actual/array/to-sorted', 'whatwg-fetch', 'object.groupby']);
    expect(analyzeSource('a.ts', code).specifiers[2]?.location).toEqual({ file: 'a.ts', line: 3, column: 11 });
  });

  it('ignores type-only imports', () => {
    expect(specifiers("import type { X } from 'core-js';\n")).toEqual([]);
  });
});
