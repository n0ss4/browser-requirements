import { describe, it, expect } from 'vitest';
import { REVIEWED_PACKAGES, buildPolyfills, kebab } from '../../scripts/lib/build-polyfills.js';
import type { Feature, FeatureKind } from '../../src/model/types.js';

function feature(id: string, kind: FeatureKind, name: string, owner?: string, member?: string): Feature {
  return { id, kind, name, ...(owner ? { owner } : {}), ...(member ? { member } : {}), support: {}, baseline: { status: false } };
}

const features: Feature[] = [
  feature('javascript.builtins.Array.toSorted', 'builtin-instance', 'Array.prototype.toSorted', 'Array', 'toSorted'),
  feature('javascript.builtins.TypedArray.toSorted', 'builtin-instance', 'TypedArray.prototype.toSorted', 'TypedArray', 'toSorted'),
  feature('javascript.builtins.Array.from', 'builtin-static', 'Array.from', 'Array', 'from'),
  feature('javascript.builtins.Object.groupBy', 'builtin-static', 'Object.groupBy', 'Object', 'groupBy'),
  feature('javascript.builtins.String.replaceAll', 'builtin-instance', 'String.prototype.replaceAll', 'String', 'replaceAll'),
  feature('javascript.builtins.WeakRef', 'builtin-global', 'WeakRef'),
  feature('api.structuredClone', 'web-api', 'structuredClone'),
  feature('api.URL.canParse', 'web-api', 'URL.canParse', 'URL', 'canParse'),
  feature('api.fetch', 'web-api', 'fetch'),
  feature('api.AbortController', 'web-api', 'AbortController'),
  feature('api.IntersectionObserver', 'web-api', 'IntersectionObserver'),
  feature('api.ResizeObserver', 'web-api', 'ResizeObserver'),
  feature('api.URL', 'web-api', 'URL'),
];

const modules = [
  'es.array.to-sorted', 'es.typed-array.to-sorted', 'es.array.from', 'es.object.group-by', 'es.string.replace-all',
  'es.weak-ref', 'web.structured-clone', 'web.url.can-parse', 'esnext.array.to-sorted', 'es.array.iterator', 'web.dom-collections.for-each',
];

describe('polyfill table generation (research R19)', () => {
  const table = buildPolyfills({ coreJsModules: modules, features });

  it('converts identifiers to core-js kebab case', () => {
    expect(kebab('toSorted')).toBe('to-sorted');
    expect(kebab('TypedArray')).toBe('typed-array');
    expect(kebab('URLSearchParams')).toBe('url-search-params');
    expect(kebab('URL')).toBe('url');
  });

  it('maps core-js modules to feature ids', () => {
    expect(table.coreJs['es.array.to-sorted']).toEqual(['javascript.builtins.Array.toSorted']);
    expect(table.coreJs['es.typed-array.to-sorted']).toEqual(['javascript.builtins.TypedArray.toSorted']);
    expect(table.coreJs['es.array.from']).toEqual(['javascript.builtins.Array.from']);
    expect(table.coreJs['es.object.group-by']).toEqual(['javascript.builtins.Object.groupBy']);
    expect(table.coreJs['es.weak-ref']).toEqual(['javascript.builtins.WeakRef']);
    expect(table.coreJs['web.structured-clone']).toEqual(['api.structuredClone']);
    expect(table.coreJs['web.url.can-parse']).toEqual(['api.URL.canParse']);
  });

  it('drops proposals and modules without a BCD feature', () => {
    expect(table.coreJs['esnext.array.to-sorted']).toBeUndefined();
    expect(table.coreJs['es.array.iterator']).toBeUndefined();
    expect(table.coreJs['web.dom-collections.for-each']).toBeUndefined();
  });

  it('derives es-shims package names from built-in features', () => {
    expect(table.packages['array.prototype.tosorted']).toEqual(['javascript.builtins.Array.toSorted']);
    expect(table.packages['object.groupby']).toEqual(['javascript.builtins.Object.groupBy']);
    expect(table.packages['string.prototype.replaceall']).toEqual(['javascript.builtins.String.replaceAll']);
  });

  it('includes the reviewed single-feature packages', () => {
    expect(REVIEWED_PACKAGES).toEqual({
      'whatwg-fetch': 'api.fetch',
      '@ungap/structured-clone': 'api.structuredClone',
      'abortcontroller-polyfill': 'api.AbortController',
      'intersection-observer': 'api.IntersectionObserver',
      'resize-observer-polyfill': 'api.ResizeObserver',
      'url-polyfill': 'api.URL',
    });
    expect(table.packages['whatwg-fetch']).toEqual(['api.fetch']);
    expect(table.packages['@ungap/structured-clone']).toEqual(['api.structuredClone']);
  });

  it('is sorted and deterministic', () => {
    expect(Object.keys(table.coreJs)).toEqual([...Object.keys(table.coreJs)].sort());
    expect(Object.keys(table.packages)).toEqual([...Object.keys(table.packages)].sort());
    expect(JSON.stringify(buildPolyfills({ coreJsModules: [...modules].reverse(), features: [...features].reverse() }))).toBe(JSON.stringify(table));
  });
});
