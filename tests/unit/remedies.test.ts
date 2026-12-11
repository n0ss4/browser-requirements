import { describe, it, expect } from 'vitest';
import { remedyFor } from '../../src/model/remedies.js';
import type { Finding, Origin } from '../../src/model/types.js';

const finding = (feature: string, origin: Origin = { type: 'project' }): Finding => ({
  feature,
  name: feature,
  location: { file: 'src/a.js', line: 1, column: 1 },
  confidence: 'certain',
  origin,
  guarded: false,
  snippet: '',
});
const remedy = (feature: string, findings: Finding[] = [finding(feature)], installed = false) => remedyFor(feature, { findings, installed });

describe('remedyFor (spec 004, research R2)', () => {
  it('suggests the core-js entry of a built-in, certain', () => {
    expect(remedy('javascript.builtins.Array.toSorted')).toMatchObject({
      feature: 'javascript.builtins.Array.toSorted',
      kind: 'polyfill',
      confidence: 'certain',
      polyfill: { module: 'es.array.to-sorted', import: "import 'core-js/actual/array/to-sorted';", packages: [], installed: false },
      inProject: true,
      dependencies: [],
    });
  });

  it('says when core-js is installed', () => {
    expect(remedy('javascript.builtins.Object.groupBy', undefined, true).polyfill).toMatchObject({ import: "import 'core-js/actual/object/group-by';", installed: true });
  });

  it('marks web polyfills likely and lists reviewed packages', () => {
    expect(remedy('api.structuredClone')).toMatchObject({
      kind: 'polyfill',
      confidence: 'likely',
      polyfill: { module: 'web.structured-clone', import: "import 'core-js/actual/structured-clone';", packages: ['@ungap/structured-clone'] },
    });
  });

  it('suggests a reviewed package when core-js has no module', () => {
    expect(remedy('api.ResizeObserver')).toMatchObject({ kind: 'polyfill', confidence: 'likely', polyfill: { import: "import 'resize-observer-polyfill';", packages: ['resize-observer-polyfill'] } });
    expect(remedy('api.ResizeObserver').polyfill?.module).toBeUndefined();
  });

  it('classifies syntax before polyfills', () => {
    expect(remedy('javascript.classes.private_class_fields')).toMatchObject({ kind: 'transpile', confidence: 'likely', transpile: { by: 'transpiler' } });
    expect(remedy('javascript.builtins.RegExp.dotAll')).toMatchObject({ kind: 'transpile', transpile: { by: 'transpiler' } });
    expect(remedy('javascript.operators.import_meta')).toMatchObject({ kind: 'transpile', transpile: { by: 'bundler' } });
    expect(remedy('javascript.operators.await.top_level')).toMatchObject({ kind: 'guard', confidence: 'certain', guard: { reason: 'not-lowerable' } });
    expect(remedy('javascript.builtins.BigInt')).toMatchObject({ kind: 'guard', guard: { reason: 'not-lowerable' } });
  });

  it('gives a guard example when nothing can be added', () => {
    expect(remedy('api.Document.startViewTransition')).toMatchObject({ kind: 'guard', confidence: 'certain', guard: { reason: 'no-polyfill' }, example: "'startViewTransition' in document" });
  });

  it('records where the findings are', () => {
    const findings = [finding('javascript.classes.private_class_fields', { type: 'dependency', package: 'zod' }), finding('javascript.classes.private_class_fields', { type: 'dependency', package: 'a-lib' })];
    expect(remedy('javascript.classes.private_class_fields', findings)).toMatchObject({ inProject: false, dependencies: ['a-lib', 'zod'] });
  });

  it('adds exact older equivalents only for the curated list', () => {
    expect(remedy('javascript.builtins.Array.at').equivalent).toEqual({ before: 'arr.at(i)', after: 'arr[i < 0 ? arr.length + i : i]', condition: 'integer i' });
    expect(remedy('javascript.builtins.Array.toSorted').equivalent?.after).toBe('[...arr].sort(cmp)');
    expect(remedy('api.structuredClone').equivalent).toBeUndefined();
  });

  it('is deterministic', () => {
    const findings = [finding('api.fetch', { type: 'dependency', package: 'b' }), finding('api.fetch', { type: 'dependency', package: 'a' })];
    expect(JSON.stringify(remedyFor('api.fetch', { findings, installed: false }))).toBe(JSON.stringify(remedyFor('api.fetch', { findings: [...findings].reverse(), installed: false })));
  });
});

describe('guard examples (research R6)', () => {
  it.each([
    ['javascript.builtins.Object.groupBy', "typeof Object.groupBy !== 'undefined'"],
    ['javascript.builtins.Array.findLast', "'findLast' in Array.prototype"],
    ['api.structuredClone', "typeof structuredClone !== 'undefined'"],
    ['api.Navigator.share', "'share' in navigator"],
  ])('%s → %s', (feature, example) => {
    // Every remedy carries one when there is a recognised form: guarding is always an option.
    expect(remedy(feature).example).toBe(example);
  });
});
