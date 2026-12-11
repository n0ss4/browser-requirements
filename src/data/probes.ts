import type { Feature } from '../model/types.js';

/**
 * How the runtime guard tests a feature in the browser (spec 003, research R4): a property path from the
 * global object, checked with `in`. A probe that fails in a browser that does support the feature would
 * lock real users out, so a feature only gets one when its path is certain; otherwise the guard decides by
 * the browser's identity alone. Rules below are deliberately conservative.
 *
 * Only JavaScript built-ins are probed: they exist in every realm. Web APIs are not: many are exposed only
 * in workers (`FetchEvent`, `FileReaderSync`) or only in secure contexts (`navigator.serviceWorker` on an
 * http page), and the dataset does not say which, so a page could fail a test for an API its browser has.
 */

const IDENTIFIER = /^[A-Za-z$][A-Za-z0-9$]*$/;

/** Built-in owners that are not reachable as globals (or not under that name). */
export const OWNER_ALIAS: Readonly<Record<string, string>> = { TypedArray: 'Uint8Array' };
export const NOT_GLOBAL = new Set([
  'AsyncFunction',
  'AsyncGenerator',
  'AsyncGeneratorFunction',
  'AsyncIterator',
  'Generator',
  'GeneratorFunction',
  'TypedArray',
  'InternalError',
  // Only exposed in cross-origin isolated pages.
  'SharedArrayBuffer',
]);

/**
 * Built-in members that are own properties of instances, or named differently (`__proto__`), so found neither
 * on the owner nor on its prototype. The dataset files some of them as static members.
 */
const NOT_A_PROPERTY: Readonly<Record<string, readonly string[]>> = {
  AggregateError: ['errors'],
  Error: ['cause', 'columnNumber', 'fileName', 'lineNumber', 'stack'],
  Function: ['displayName'],
  Object: ['defineGetter', 'defineSetter', 'lookupGetter', 'lookupSetter', 'proto'],
  RegExp: ['lastIndex'],
  SuppressedError: ['error', 'suppressed'],
};

const plain = (name: string | undefined): name is string => name !== undefined && IDENTIFIER.test(name);

export function probeFor(feature: Feature): string[] | undefined {
  const { kind, owner, member, name } = feature;
  switch (kind) {
    case 'builtin-global':
      return plain(name) && !NOT_GLOBAL.has(name) ? [name] : undefined;
    case 'builtin-static':
    case 'builtin-instance': {
      if (!owner || !plain(member)) return undefined;
      const global = OWNER_ALIAS[owner] ?? owner;
      if (!plain(global) || (NOT_GLOBAL.has(owner) && !OWNER_ALIAS[owner])) return undefined;
      if (NOT_A_PROPERTY[owner]?.includes(member)) return undefined;
      return kind === 'builtin-static' ? [global, member] : [global, 'prototype', member];
    }
    default:
      return undefined;
  }
}
