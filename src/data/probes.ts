import type { Feature } from '../model/types.js';

/**
 * How the runtime guard tests a feature in the browser (spec 003, research R4): a property path from the
 * global object, checked with `in`. A probe that fails in a browser that does support the feature would
 * lock real users out, so a feature only gets one when its path is certain; otherwise the guard decides by
 * the browser's identity alone. Rules below are deliberately conservative.
 */

const IDENTIFIER = /^[A-Za-z$][A-Za-z0-9$]*$/;

/** Built-in owners that are not reachable as globals (or not under that name). */
const OWNER_ALIAS: Readonly<Record<string, string>> = { TypedArray: 'Uint8Array' };
const NOT_GLOBAL = new Set(['AsyncFunction', 'AsyncGenerator', 'AsyncGeneratorFunction', 'AsyncIterator', 'Generator', 'GeneratorFunction', 'TypedArray', 'InternalError']);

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

/** Web API members found on an instance rather than on the interface's prototype ([LegacyUnforgeable]). */
const INSTANCE_OF: Readonly<Record<string, string[]>> = { Window: [], Document: ['document'], Location: ['location'] };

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
    case 'web-api': {
      if (!member) return plain(name) ? [name] : undefined;
      if (!owner || !plain(owner) || !plain(member)) return undefined;
      if (feature.static) return [owner, member];
      const instance = INSTANCE_OF[owner];
      return instance ? [...instance, member] : [owner, 'prototype', member];
    }
    default:
      return undefined;
  }
}
