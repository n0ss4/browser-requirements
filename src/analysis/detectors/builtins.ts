import { DEFAULT_BROWSERS } from '../../data/browsers.js';
import { globalApi, instanceMembers } from '../../data/features.js';
import type { Feature } from '../../model/types.js';
import { maxSupport, compareSupport } from '../../model/version.js';
import { type AstNode, unwrap } from '../ast.js';
import type { WalkContext } from '../context.js';

const TYPED_ARRAYS = new Set([
  'Int8Array', 'Uint8Array', 'Uint8ClampedArray', 'Int16Array', 'Uint16Array', 'Int32Array',
  'Uint32Array', 'Float16Array', 'Float32Array', 'Float64Array', 'BigInt64Array', 'BigUint64Array',
]);

/** Built-in type of an expression when it is known locally (research R5), else null. */
export function receiverOwner(expr: AstNode, ctx: WalkContext): string | null {
  const node = unwrap(expr);
  switch (node.type) {
    case 'ArrayExpression':
      return 'Array';
    case 'TemplateLiteral':
      return 'String';
    case 'Literal':
      if (typeof node.value === 'string') return 'String';
      if (node.regex) return 'RegExp';
      return null;
    case 'NewExpression': {
      const callee = unwrap(node.callee);
      if (callee.type === 'Identifier' && ctx.globals.has(callee.start)) {
        const builtin = globalApi(callee.name);
        if (builtin?.kind === 'builtin-global') return callee.name;
      }
      return null;
    }
    case 'Identifier': {
      if (ctx.declarationCounts.get(node.name) !== 1) return null;
      return ctx.receivers.get(node.name) ?? null;
    }
    default:
      return null;
  }
}

/** Records `const name = <expr of known built-in type>` so later calls on `name` are certain. */
export function recordReceiver(declarator: AstNode, declaration: AstNode | null, ctx: WalkContext): void {
  if (declarator.id?.type !== 'Identifier' || !declarator.init) return;
  const name: string = declarator.id.name;
  const owner = declaration?.kind === 'const' ? receiverOwner(declarator.init, ctx) : null;
  ctx.receivers.set(name, ctx.receivers.has(name) && ctx.receivers.get(name) !== owner ? null : owner);
}

/** Candidate with the earliest support, so "could rise to" is never overstated. */
function earliest(candidates: readonly Feature[]): Feature {
  const score = (f: Feature) => maxSupport(DEFAULT_BROWSERS.map((b) => f.support[b] ?? 'unknown')) ?? 'unknown';
  return [...candidates].sort((a, b) => compareSupport(score(a), score(b)) || (a.id < b.id ? -1 : 1))[0]!;
}

/** Owners whose methods mirror each other count as one built-in (research R20). */
const family = (owner: string | undefined) => (owner === 'TypedArray' ? 'Array' : owner);

/**
 * Compound camelCase names (`toSorted`, `findLast`, `replaceAll`) are distinctive. Single words (`dispose`,
 * `with`, `push`, `then`) are common method names in user code too (research R20, benchmark finding).
 */
const isDistinctive = (name: string) => /^[a-z][a-z0-9]*[A-Z]/.test(name);

/**
 * `receiver.member(...)`: certain when the receiver type is known locally, otherwise probable. In build
 * output, an unknown receiver is certain when the name is distinctive and every candidate owner is in one
 * family (FR-005, R20).
 */
export function detectInstanceCall(member: AstNode, object: AstNode, property: string, ctx: WalkContext): void {
  const candidates = instanceMembers(property);
  if (candidates.length === 0) return;

  const owner = receiverOwner(object, ctx);
  if (owner) {
    const match = candidates.find((c) => c.owner === owner) ?? (TYPED_ARRAYS.has(owner) ? candidates.find((c) => c.owner === 'TypedArray') : undefined);
    if (match) ctx.report(match, member, 'certain', property);
    return;
  }
  const oneFamily = new Set(candidates.map((c) => family(c.owner))).size === 1;
  // A name the file defines itself may be its own method (Google's `toArray()`): it stays probable (spec 009).
  ctx.report(earliest(candidates), member, ctx.kind === 'output' && oneFamily && isDistinctive(property) && !ctx.definedNames.has(property) ? 'certain' : 'probable', property);
}
