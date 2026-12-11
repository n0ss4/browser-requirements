import { globalApi, instanceMembers, staticMember } from '../data/features.js';
import type { Feature } from '../model/types.js';
import { type AstNode, isNode, memberName, unwrap } from './ast.js';
import type { WalkContext } from './context.js';

/**
 * Install patterns (research R19): code that installs a built-in or global feature when it is missing.
 * Recognized on the AST; only true globals count as owners (a shadowed `Array` is not the built-in).
 */

/** Objects whose members are globals: `globalThis.structuredClone`. */
const GLOBAL_HOSTS = new Set(['globalThis', 'window', 'self']);
const FUNCTION_TYPES = new Set(['FunctionDeclaration', 'FunctionExpression', 'ArrowFunctionExpression']);

interface Target {
  key: string;
  feature: Feature;
}

const isGlobal = (node: AstNode, ctx: WalkContext) => node.type === 'Identifier' && ctx.globals.has(node.start);

/** Feature of `member` on a base object: `X` (static or global host) or `X.prototype` (instance). */
function featureOn(base: AstNode, member: string, ctx: WalkContext): Target | null {
  const object = unwrap(base);
  if (isGlobal(object, ctx)) {
    const feature = GLOBAL_HOSTS.has(object.name) ? globalApi(member) : staticMember(object.name, member);
    return feature ? { key: `${object.name}.${member}`, feature } : null;
  }
  if (memberName(object) === 'prototype') {
    const owner = unwrap(object.object);
    if (!isGlobal(owner, ctx)) return null;
    const feature = instanceMembers(member).find((c) => c.owner === owner.name);
    return feature ? { key: `${owner.name}.prototype.${member}`, feature } : null;
  }
  return null;
}

/** `Array.prototype.at`, `Object.groupBy`, `globalThis.structuredClone` → the feature it names. */
function targetOf(expr: AstNode | null | undefined, ctx: WalkContext): Target | null {
  if (!isNode(expr)) return null;
  const node = unwrap(expr);
  const name = memberName(node);
  return name ? featureOn(node.object, name, ctx) : null;
}

/** `undefined`, or `null` only with loose `==`: a missing property is `undefined`, never `null`. */
const isUndefinedOrNull = (node: AstNode, loose: boolean) =>
  (node.type === 'Identifier' && node.name === 'undefined') || (loose && node.type === 'Literal' && node.value === null && !node.regex);

/** Key of the feature a test checks for *absence*: `!X.m`, `!('m' in X)`, `typeof X.m !== 'function'`, `X.m == null`. */
function missingCheck(test: AstNode, ctx: WalkContext): string | null {
  const node = unwrap(test);
  if (node.type === 'UnaryExpression' && node.operator === '!') {
    const inner = unwrap(node.argument);
    if (inner.type === 'BinaryExpression' && inner.operator === 'in' && inner.left?.type === 'Literal' && typeof inner.left.value === 'string') {
      return featureOn(inner.right, inner.left.value, ctx)?.key ?? null;
    }
    return targetOf(inner, ctx)?.key ?? null;
  }
  if (node.type !== 'BinaryExpression') return null;
  const typeofSide = [node.left, node.right].find((s: AstNode) => s?.type === 'UnaryExpression' && s.operator === 'typeof');
  const literal = [node.left, node.right].find((s: AstNode) => s?.type === 'Literal' && typeof s.value === 'string');
  const negative = node.operator === '!==' || node.operator === '!=';
  const positive = node.operator === '===' || node.operator === '==';
  if (typeofSide && literal) {
    if ((negative && literal.value === 'function') || (positive && literal.value === 'undefined')) return targetOf(typeofSide.argument, ctx)?.key ?? null;
    return null;
  }
  if (positive) {
    const loose = node.operator === '==';
    if (isUndefinedOrNull(node.right, loose)) return targetOf(node.left, ctx)?.key ?? null;
    if (isUndefinedOrNull(node.left, loose)) return targetOf(node.right, ctx)?.key ?? null;
  }
  return null;
}

/** Plain `=` assignments to `key` inside a branch, not descending into nested functions. */
function assignmentsTo(branch: AstNode, key: string, ctx: WalkContext, found: AstNode[] = []): AstNode[] {
  if (FUNCTION_TYPES.has(branch.type)) return found;
  if (branch.type === 'AssignmentExpression' && branch.operator === '=' && targetOf(branch.left, ctx)?.key === key) found.push(branch);
  for (const [k, value] of Object.entries(branch)) {
    if (k === 'parent') continue;
    if (Array.isArray(value)) {
      for (const child of value) if (isNode(child)) assignmentsTo(child, key, ctx, found);
    } else if (isNode(value)) {
      assignmentsTo(value, key, ctx, found);
    }
  }
  return found;
}

/** Literal property keys of an object expression: `{ at: …, 'findLast': … }`. */
function literalKeys(object: AstNode): string[] {
  if (object.type !== 'ObjectExpression') return [];
  return (object.properties as AstNode[]).flatMap((p) => {
    if (p.type !== 'Property' || p.computed) return [];
    if (p.key?.type === 'Identifier') return [p.key.name as string];
    if (p.key?.type === 'Literal' && typeof p.key.value === 'string') return [p.key.value];
    return [];
  });
}

/** Records install patterns rooted at `node` (called for every node by the walk). */
export function detectInstalls(node: AstNode, ctx: WalkContext): void {
  const record = (feature: Feature, at: AstNode) => ctx.install(feature, at);

  switch (node.type) {
    case 'IfStatement': {
      const key = missingCheck(node.test, ctx);
      if (!key) return;
      for (const assignment of assignmentsTo(node.consequent, key, ctx)) record(targetOf(assignment.left, ctx)!.feature, assignment);
      return;
    }
    case 'AssignmentExpression': {
      const target = targetOf(node.left, ctx);
      if (!target) return;
      if (node.operator === '||=' || node.operator === '??=') record(target.feature, node);
      else if (node.operator === '=') {
        const right = unwrap(node.right);
        const fallback = right.type === 'LogicalExpression' && (right.operator === '||' || right.operator === '??');
        if (fallback && targetOf(right.left, ctx)?.key === target.key) record(target.feature, node);
      }
      return;
    }
    case 'LogicalExpression': {
      if (node.operator !== '||' && node.operator !== '??') return;
      const checked = targetOf(node.left, ctx);
      const right = unwrap(node.right);
      if (checked && right.type === 'AssignmentExpression' && right.operator === '=' && targetOf(right.left, ctx)?.key === checked.key) {
        record(checked.feature, node);
      }
      return;
    }
    case 'CallExpression': {
      const callee = unwrap(node.callee);
      const method = memberName(callee);
      const owner = method ? unwrap(callee.object) : null;
      if (!owner || !isGlobal(owner, ctx)) return;
      const [base, second] = (node.arguments ?? []) as AstNode[];
      if (!base || !second) return;
      const isDefine = method === 'defineProperty' && (owner.name === 'Object' || owner.name === 'Reflect');
      if (isDefine && second.type === 'Literal' && typeof second.value === 'string') {
        const target = featureOn(base, second.value, ctx);
        if (target) record(target.feature, node);
      } else if (method === 'defineProperties' && owner.name === 'Object') {
        for (const key of literalKeys(unwrap(second))) {
          const target = featureOn(base, key, ctx);
          if (target) record(target.feature, node);
        }
      }
      return;
    }
  }
}

/** `import 'x'`, `import x from 'x'`, `export * from 'x'`, `import('x')`, `require('x')`: the module specifier. */
export function specifierOf(node: AstNode, ctx: WalkContext): string | null {
  switch (node.type) {
    case 'ImportDeclaration':
      return node.importKind === 'type' ? null : literalString(node.source);
    case 'ExportAllDeclaration':
    case 'ExportNamedDeclaration':
      return node.exportKind === 'type' || !node.source ? null : literalString(node.source);
    case 'ImportExpression':
      return literalString(node.source);
    case 'CallExpression': {
      const callee = unwrap(node.callee);
      return callee.type === 'Identifier' && callee.name === 'require' && ctx.globals.has(callee.start) ? literalString(node.arguments?.[0]) : null;
    }
    default:
      return null;
  }
}

function literalString(node: AstNode | null | undefined): string | null {
  return isNode(node) && node.type === 'Literal' && typeof node.value === 'string' ? node.value : null;
}
