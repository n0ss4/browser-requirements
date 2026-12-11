import { byId, companionKey, withCompanions } from '../data/features.js';
import { SYNTAX_FEATURES } from '../data/syntax-map.js';
import type { FeatureId, Finding, Location } from '../model/types.js';
import { type AstNode, isNode, memberName, unwrap } from './ast.js';
import type { WalkContext } from './context.js';
import { detectInstanceCall, recordReceiver } from './detectors/builtins.js';
import { detectSyntax } from './detectors/syntax.js';
import { detectGlobalIdentifier, detectGlobalMember } from './detectors/web-apis.js';
import { absentNames, guardedNames, isEarlyExit, testedIdentifiers } from './guards.js';
import { detectInstalls, specifierOf } from './installs.js';
import { type ParseError, type ParsedFile, parseFile } from './parse.js';
import { analyzeScopes } from './scope.js';
import { isWriteOnly } from './writes.js';

const SKIP_KEYS = new Set([
  'type', 'start', 'end', 'range', 'loc', 'parent', 'hashbang',
  'typeAnnotation', 'returnType', 'typeParameters', 'typeArguments', 'superTypeArguments', 'implements',
]);
const TYPE_ONLY = new Set(['TSInterfaceDeclaration', 'TSTypeAliasDeclaration', 'TSDeclareFunction', 'TSTypeAnnotation', 'TSEnumDeclaration']);
const FUNCTION_TYPES = new Set(['FunctionDeclaration', 'FunctionExpression', 'ArrowFunctionExpression']);
export const SNIPPET_MAX = 120;
const COMPARISONS = new Set(['<', '>', '<=', '>=', '==', '===', '!=', '!==']);

/**
 * Reading a property only to compare it, or to negate it (`!X.m`, `!!X.m`), never throws when it is missing:
 * that is detection (research R6, R7).
 */
const isComparedRead = (node: AstNode, parent: AstNode | null) =>
  (parent?.type === 'BinaryExpression' && COMPARISONS.has(parent.operator) && (parent.left === node || parent.right === node)) ||
  (parent?.type === 'UnaryExpression' && parent.operator === '!' && parent.argument === node);

/** Where a value is only tested: compared, negated, the test of `?:`/`if`, or the left of `&&`/`||`. */
const isTestPosition = (node: AstNode, parent: AstNode | null) =>
  isComparedRead(node, parent) ||
  ((parent?.type === 'ConditionalExpression' || parent?.type === 'IfStatement') && parent.test === node) ||
  (parent?.type === 'LogicalExpression' && parent.left === node);

/** `Symbol.dispose`, `Symbol.asyncIterator`…: a well-known symbol of the global `Symbol`. */
const isWellKnownSymbol = (node: AstNode | null | undefined, ctx: WalkContext): boolean => {
  const n = isNode(node) ? unwrap(node) : undefined;
  if (n?.type !== 'MemberExpression' || n.computed) return false;
  const object = unwrap(n.object);
  return object.type === 'Identifier' && object.name === 'Symbol' && ctx.globals.has(object.start);
};

/**
 * A well-known symbol used only as a key where a missing one is harmless (spec 009): defining a member
 * (`X.prototype[Symbol.dispose] = f`, `[Symbol.dispose]() {}` in a class or object, which define a key
 * "undefined") or calling it optionally (`a[Symbol.dispose]?.()`, which does nothing).
 */
const isHarmlessSymbolKey = (member: AstNode, parent: AstNode | null) =>
  isWriteOnly(member, parent) || (parent?.type === 'CallExpression' && parent.optional === true && parent.callee === member) || (parent?.type === 'MemberExpression' && parent.optional === true && parent.object === member);

function visitAsDetection(node: AstNode, parent: AstNode, ctx: WalkContext): void {
  ctx.typeofDepth++;
  try {
    visit(node, parent, ctx);
  } finally {
    ctx.typeofDepth--;
  }
}

/** `X.m?.y`: the read only feeds an optional chain, which stops when it is missing: detection too. */
const isOptionalObject = (node: AstNode, parent: AstNode | null) => parent?.type === 'MemberExpression' && parent.optional === true && parent.object === node;

export interface AnalyzeSourceOptions {
  /** `output` enables the build-output confidence rule (FR-005, research R20). Default `source`. */
  kind?: 'source' | 'output';
}

/** A feature installed by a polyfill pattern in this file (research R19). */
export interface Install {
  feature: FeatureId;
  location: Location;
}

/** A module specifier imported or required by this file. */
export interface Specifier {
  value: string;
  location: Location;
}

export interface FileAnalysis {
  findings: Finding[];
  installs: Install[];
  specifiers: Specifier[];
  errors: ParseError[];
  parsed: ParsedFile;
}

/** Parses one file and returns its findings (unsorted). Files with syntax errors yield no findings. */
export function analyzeSource(file: string, code: string, options: AnalyzeSourceOptions = {}): FileAnalysis {
  const parsed = parseFile(file, code);
  if (parsed.errors.length > 0) return { findings: [], installs: [], specifiers: [], errors: parsed.errors, parsed };

  const { globals, declarationCounts, bindings, functions, reads } = analyzeScopes(parsed.program, file);
  const pending: PendingFinding[] = [];
  const findings: Finding[] = [];
  const installs: Install[] = [];
  const specifiers: Specifier[] = [];
  const at = (node: { start: number }): Location => ({ file, ...parsed.locate(node.start) });
  const ctx: WalkContext = {
    file,
    kind: options.kind ?? 'source',
    globals,
    declarationCounts,
    receivers: new Map(),
    guards: [],
    bindings,
    functions,
    reads,
    aliases: new Map(),
    functionStack: [],
    referenceGuards: new Map(),
    definedNames: options.kind === 'output' ? definedNames(parsed.program as unknown as AstNode) : new Set(),
    typeofDepth: 0,
    returnDepth: 0,
    functionDepth: 0,
    findings,
    install(feature, node) {
      installs.push({ feature: feature.id, location: at(node) });
    },
    specifier(value, node) {
      specifiers.push({ value, location: at(node) });
    },
    report(feature, node, confidence, guardKey, name) {
      const location = at(node);
      const keys = guardKey === null ? [] : [guardKey, companionKey(feature)].filter((k): k is string => k !== null);
      const guarded = ctx.typeofDepth > 0 || keys.some((key) => ctx.guards.includes(key));
      findings.push({
        feature: feature.id,
        name: name ?? feature.name,
        location,
        confidence,
        origin: { type: 'project' },
        guarded,
        snippet: parsed.lineText(location.line).trim().slice(0, SNIPPET_MAX),
      });
      if (!guarded && keys.length > 0 && ctx.functionStack.length > 0) pending.push({ finding: findings[findings.length - 1]!, keys, functions: [...ctx.functionStack], returned: ctx.returnDepth > 0 });
    },
  };

  visit(parsed.program as unknown as AstNode, null, ctx);
  resolveGuardedFunctions(pending, ctx);
  return { findings, installs, specifiers, errors: [], parsed };
}

/** A use unguarded where it is written, maybe guarded where its function or variable is used. */
interface PendingFinding {
  finding: Finding;
  keys: string[];
  functions: number[];
  /** The use is the value a function returns, read and handed back. */
  returned: boolean;
}

const EMPTY_GUARDS: string[] = [];
/** `get()?.x`, `if (get())`: a call whose result is only tested; harmless for what the function only returns. */
const TESTED_CALL = ['(tested call)'];
/** A reference that is safe whatever the feature (`d?.x`). */
const ANY = '*';
const ANY_GUARD = [ANY];

/** Whether a function's body calls a method of the same name: a wrapper of the built-in (Vue's `toSorted(e) { return raw(this).toSorted(e) }`). */
function forwards(fn: AstNode | undefined, name: string): boolean {
  let found = false;
  const walk = (node: AstNode) => {
    if (found) return;
    if (node.type === 'CallExpression' && isNode(node.callee) && unwrap(node.callee).type === 'MemberExpression' && memberName(unwrap(node.callee)) === name) {
      found = true;
      return;
    }
    for (const key of Object.keys(node)) {
      if (SKIP_KEYS.has(key)) continue;
      const value = node[key];
      if (Array.isArray(value)) {
        for (const child of value) if (isNode(child)) walk(child);
      } else if (isNode(value)) walk(value);
    }
  };
  if (isNode(fn)) walk(fn);
  return found;
}

/**
 * Names of methods and function-valued properties the program defines (spec 009), except wrappers that
 * forward to the method of the same name, which use the built-in.
 */
function definedNames(program: AstNode): Set<string> {
  const names = new Set<string>();
  const keyName = (key: AstNode | undefined, computed: boolean) => (isNode(key) && !computed ? (key.type === 'Identifier' ? key.name : key.type === 'Literal' && typeof key.value === 'string' ? key.value : undefined) : undefined);
  const isFunction = (n: AstNode | undefined) => isNode(n) && FUNCTION_TYPES.has(unwrap(n).type);
  const walk = (node: AstNode) => {
    if ((node.type === 'MethodDefinition' || (node.type === 'Property' && (node.method || isFunction(node.value))) || (node.type === 'PropertyDefinition' && isFunction(node.value)))) {
      const name = keyName(node.key, node.computed === true);
      if (name && !forwards(node.value, name)) names.add(name);
    }
    if (node.type === 'AssignmentExpression' && isNode(node.left) && node.left.type === 'MemberExpression' && isFunction(node.right)) {
      const name = memberName(node.left);
      if (name && !forwards(node.right, name)) names.add(name);
    }
    for (const key of Object.keys(node)) {
      if (SKIP_KEYS.has(key)) continue;
      const value = node[key];
      if (Array.isArray(value)) {
        for (const child of value) if (isNode(child)) walk(child);
      } else if (isNode(value)) walk(value);
    }
  };
  walk(program);
  return names;
}

/**
 * A function referenced only where a check for the feature holds (`ok ? useNative : fallback`) runs only
 * there, so the uses inside it are guarded; a stored read (`const c = navigator.connection`) used only behind
 * tests of the variable is detection. Needs every reference guarded, and at least one.
 */
function resolveGuardedFunctions(pending: PendingFinding[], ctx: WalkContext): void {
  for (const { finding, keys, functions, returned } of pending) {
    finding.guarded = functions.some((fn) => {
      const references = ctx.referenceGuards.get(fn) ?? [];
      return references.length > 0 && references.every((guards) => guards === ANY_GUARD || (guards === TESTED_CALL && returned) || keys.some((key) => guards.includes(key)));
    });
  }
}

/** Names a flag stands for, when a test reads it (`if (ok)`, `!ok`): the names of the check it holds. */
function flagNames(ctx: WalkContext, test: AstNode, absent: boolean): string[] {
  const names: string[] = [];
  for (const identifier of testedIdentifiers(test, absent)) {
    const declaration = ctx.bindings.get(identifier.start);
    const aliased = declaration === undefined ? undefined : ctx.aliases.get(declaration);
    if (aliased) names.push(...aliased);
  }
  return names;
}

const presentNames = (ctx: WalkContext, test: AstNode) => [...guardedNames(test), ...flagNames(ctx, test, false)];
const missingNames = (ctx: WalkContext, test: AstNode) => [...absentNames(test), ...flagNames(ctx, test, true)];

function isTypeOnly(node: AstNode): boolean {
  if (TYPE_ONLY.has(node.type) || node.declare === true) return true;
  if (node.type.startsWith('TS') && (node.type.endsWith('Type') || node.type.endsWith('Keyword'))) return true;
  return (node.type === 'ImportDeclaration' && node.importKind === 'type') || (node.type === 'ExportNamedDeclaration' && node.exportKind === 'type');
}

function withGuards(ctx: WalkContext, checked: string[], fn: () => void): void {
  const names = withCompanions(checked);
  ctx.guards.push(...names);
  try {
    fn();
  } finally {
    ctx.guards.length -= names.length;
  }
}

function visitChildren(node: AstNode, ctx: WalkContext): void {
  for (const key of Object.keys(node)) {
    if (SKIP_KEYS.has(key)) continue;
    const value = node[key];
    if (Array.isArray(value)) {
      for (const child of value) if (isNode(child)) visit(child, node, ctx);
    } else if (isNode(value)) {
      visit(value, node, ctx);
    }
  }
}

/** Visits a block's statements; an early exit guards the statements after it (`if (!X.m) return;`). */
function visitStatements(block: AstNode, ctx: WalkContext): void {
  const statements: AstNode[] = (block.body ?? []).filter(isNode);
  let pushed = 0;
  try {
    for (const statement of statements) {
      visit(statement, block, ctx);
      const names = isEarlyExit(statement) ? withCompanions(missingNames(ctx, statement.test)) : [];
      ctx.guards.push(...names);
      pushed += names.length;
    }
  } finally {
    ctx.guards.length -= pushed;
  }
  // Keys other than `body` (e.g. directives) carry no statements to guard.
  for (const key of Object.keys(block)) {
    if (key === 'body' || SKIP_KEYS.has(key)) continue;
    const value = block[key];
    if (Array.isArray(value)) {
      for (const child of value) if (isNode(child)) visit(child, block, ctx);
    } else if (isNode(value)) {
      visit(value, block, ctx);
    }
  }
}

function visit(node: AstNode, parent: AstNode | null, ctx: WalkContext): void {
  if (isTypeOnly(node)) return;

  detectInstalls(node, ctx);
  const specifier = specifierOf(node, ctx);
  if (specifier !== null) ctx.specifier(specifier, node);

  for (const key of detectSyntax(node, parent, ctx.functionDepth)) {
    const { id, name } = SYNTAX_FEATURES[key]!;
    const feature = byId(id);
    if (feature) ctx.report(feature, node, 'certain', null, name);
  }

  switch (node.type) {
    case 'Program':
    case 'BlockStatement':
    case 'StaticBlock': {
      visitStatements(node, ctx);
      return;
    }
    case 'IfStatement':
    case 'ConditionalExpression': {
      const present = presentNames(ctx, node.test);
      // The test is a check either way: `if (!X.m) return;` reads X.m only to test for it.
      withGuards(ctx, [...present, ...missingNames(ctx, node.test)], () => visit(node.test, node, ctx));
      withGuards(ctx, present, () => visit(node.consequent, node, ctx));
      // `!X.m ? fallback : X.m()`: the alternate runs only when what the test finds absent is there.
      if (isNode(node.alternate)) withGuards(ctx, missingNames(ctx, node.test), () => visit(node.alternate, node, ctx));
      return;
    }
    case 'LogicalExpression': {
      if (node.operator === '||') {
        // `!c || c.m`: the right side runs only when the left is false, so what it tests absent is present.
        const missing = missingNames(ctx, node.left);
        withGuards(ctx, [...presentNames(ctx, node.left), ...missing], () => visit(node.left, node, ctx));
        withGuards(ctx, missing, () => visit(node.right, node, ctx));
        return;
      }
      if (node.operator !== '&&') break;
      withGuards(ctx, presentNames(ctx, node.left), () => {
        visit(node.left, node, ctx);
        visit(node.right, node, ctx);
      });
      return;
    }
    case 'AssignmentExpression': {
      // Compiled optional chaining and stored checks: `null == (e = X.m) ? void 0 : e.y`, `(c = X.m) && c.y`.
      // The read only feeds a test, which never throws when it is missing: detection (spec 009).
      const right = isNode(node.right) ? unwrap(node.right) : null;
      if (node.operator !== '=' || right?.type !== 'MemberExpression' || !isTestPosition(node, parent)) break;
      visit(node.left, node, ctx);
      visitAsDetection(node.right, node, ctx);
      return;
    }
    case 'ReturnStatement': {
      // Only a plain read handed back (`return window.trustedTypes`), never a call (`return X.m()`).
      if (!isNode(node.argument) || !['MemberExpression', 'Identifier'].includes(unwrap(node.argument).type)) break;
      ctx.returnDepth++;
      try {
        visit(node.argument, node, ctx);
      } finally {
        ctx.returnDepth--;
      }
      return;
    }
    case 'UnaryExpression': {
      if (node.operator !== 'typeof') break;
      ctx.typeofDepth++;
      visit(node.argument, node, ctx);
      ctx.typeofDepth--;
      return;
    }
    case 'CallExpression': {
      const callee = isNode(node.callee) ? unwrap(node.callee) : null;
      const declaration = callee?.type === 'Identifier' ? ctx.bindings.get(callee.start) : undefined;
      if (!node.optional && declaration !== undefined && ctx.functions.has(declaration) && (isOptionalObject(node, parent) || isTestPosition(node, parent))) {
        // `get()?.x`: record the reference as a tested call (spec 009), then the arguments as usual.
        const list = ctx.referenceGuards.get(declaration) ?? [];
        list.push(TESTED_CALL);
        ctx.referenceGuards.set(declaration, list);
        for (const arg of node.arguments ?? []) if (isNode(arg)) visit(arg, node, ctx);
        return;
      }
      if (!node.optional) break;
      withGuards(ctx, presentNames(ctx, node.callee), () => visit(node.callee, node, ctx));
      for (const arg of node.arguments ?? []) if (isNode(arg)) visit(arg, node, ctx);
      return;
    }
    case 'VariableDeclarator': {
      recordReceiver(node, parent, ctx);
      if (node.id?.type !== 'Identifier' || !isNode(node.init) || ctx.bindings.get(node.id.start) !== node.id.start) break;
      const start = node.id.start as number;
      const init = unwrap(node.init);
      // A stored property read is harmless when every use of the variable is behind a test of it.
      if ((FUNCTION_TYPES.has(init.type) && ctx.functions.has(start)) || ctx.reads.has(start)) {
        const names = ctx.reads.has(start) ? guardedNames(init) : [];
        if (names.length > 0) ctx.aliases.set(start, names);
        ctx.functionStack.push(start);
        try {
          visit(node.init, node, ctx);
        } finally {
          ctx.functionStack.pop();
        }
        return;
      }
      const names = guardedNames(init);
      if (names.length > 0 && init.type !== 'Identifier') ctx.aliases.set(start, names);
      break;
    }
    case 'Identifier': {
      if (ctx.globals.has(node.start) && !isWriteOnly(node, parent)) detectGlobalIdentifier(node, ctx);
      const declaration = ctx.bindings.get(node.start);
      if (declaration !== undefined && declaration !== node.start && (ctx.functions.has(declaration) || ctx.reads.has(declaration))) {
        const list = ctx.referenceGuards.get(declaration) ?? [];
        // `d?.x`, `d === y`, `!d`: a use of a stored read that is harmless when it is missing (spec 009).
        const harmless = ctx.reads.has(declaration) && (isOptionalObject(node, parent) || isComparedRead(node, parent) || (parent?.type === 'CallExpression' && parent.optional === true && parent.callee === node));
        list.push(harmless ? ANY_GUARD : ctx.guards.length > 0 ? [...ctx.guards] : EMPTY_GUARDS);
        ctx.referenceGuards.set(declaration, list);
      }
      return;
    }
    case 'MemberExpression': {
      const object = unwrap(node.object);
      const property = memberName(node);
      const globalObject = object.type === 'Identifier' && ctx.globals.has(object.start);
      if (property && !isWriteOnly(node, parent)) {
        if (globalObject && (isComparedRead(node, parent) || isOptionalObject(node, parent))) {
          ctx.typeofDepth++;
          detectGlobalMember(object.name, property, node, ctx);
          ctx.typeofDepth--;
        } else if (globalObject) detectGlobalMember(object.name, property, node, ctx);
        else if (parent?.type === 'CallExpression' && parent.callee === node) detectInstanceCall(node, object, property, ctx);
      }
      // The global object itself (`Object` in `Object.groupBy`) is not a separate use.
      if (!globalObject) visit(node.object, node, ctx);
      if (node.computed && isWellKnownSymbol(node.property, ctx) && isHarmlessSymbolKey(node, parent)) visitAsDetection(node.property, node, ctx);
      else if (node.computed) visit(node.property, node, ctx);
      return;
    }
    case 'Property':
    case 'MethodDefinition':
    case 'PropertyDefinition':
    case 'AccessorProperty': {
      if (!node.computed || !isWellKnownSymbol(node.key, ctx)) break;
      visitAsDetection(node.key, node, ctx);
      for (const key of Object.keys(node)) {
        if (key === 'key' || SKIP_KEYS.has(key)) continue;
        const value = node[key];
        if (isNode(value)) visit(value, node, ctx);
        else if (Array.isArray(value)) for (const child of value) if (isNode(child)) visit(child, node, ctx);
      }
      return;
    }
  }

  if (FUNCTION_TYPES.has(node.type)) {
    const named = node.type === 'FunctionDeclaration' && node.id && ctx.functions.has(node.id.start);
    if (named) ctx.functionStack.push(node.id.start);
    ctx.functionDepth++;
    try {
      visitChildren(node, ctx);
    } finally {
      ctx.functionDepth--;
      if (named) ctx.functionStack.pop();
    }
    return;
  }
  visitChildren(node, ctx);
}
