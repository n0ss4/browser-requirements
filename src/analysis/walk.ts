import { byId } from '../data/features.js';
import { SYNTAX_FEATURES } from '../data/syntax-map.js';
import type { FeatureId, Finding, Location } from '../model/types.js';
import { type AstNode, isNode, memberName, unwrap } from './ast.js';
import type { WalkContext } from './context.js';
import { detectInstanceCall, recordReceiver } from './detectors/builtins.js';
import { detectSyntax } from './detectors/syntax.js';
import { detectGlobalIdentifier, detectGlobalMember } from './detectors/web-apis.js';
import { absentNames, earlyExitNames, guardedNames } from './guards.js';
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

/** Reading a property only to compare it never throws when it is missing: that is detection (research R6, R7). */
const isComparedRead = (node: AstNode, parent: AstNode | null) =>
  parent?.type === 'BinaryExpression' && COMPARISONS.has(parent.operator) && (parent.left === node || parent.right === node);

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

  const { globals, declarationCounts } = analyzeScopes(parsed.program, file);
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
    typeofDepth: 0,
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
      findings.push({
        feature: feature.id,
        name: name ?? feature.name,
        location,
        confidence,
        origin: { type: 'project' },
        guarded: ctx.typeofDepth > 0 || (guardKey !== null && ctx.guards.includes(guardKey)),
        snippet: parsed.lineText(location.line).trim().slice(0, SNIPPET_MAX),
      });
    },
  };

  visit(parsed.program as unknown as AstNode, null, ctx);
  return { findings, installs, specifiers, errors: [], parsed };
}

function isTypeOnly(node: AstNode): boolean {
  if (TYPE_ONLY.has(node.type) || node.declare === true) return true;
  if (node.type.startsWith('TS') && (node.type.endsWith('Type') || node.type.endsWith('Keyword'))) return true;
  return (node.type === 'ImportDeclaration' && node.importKind === 'type') || (node.type === 'ExportNamedDeclaration' && node.exportKind === 'type');
}

function withGuards(ctx: WalkContext, names: string[], fn: () => void): void {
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
      const names = earlyExitNames(statement);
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
      const present = guardedNames(node.test);
      // The test is a check either way: `if (!X.m) return;` reads X.m only to test for it.
      withGuards(ctx, [...present, ...absentNames(node.test)], () => visit(node.test, node, ctx));
      withGuards(ctx, present, () => visit(node.consequent, node, ctx));
      if (isNode(node.alternate)) visit(node.alternate, node, ctx);
      return;
    }
    case 'LogicalExpression': {
      if (node.operator !== '&&') break;
      withGuards(ctx, guardedNames(node.left), () => {
        visit(node.left, node, ctx);
        visit(node.right, node, ctx);
      });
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
      if (!node.optional) break;
      withGuards(ctx, guardedNames(node.callee), () => visit(node.callee, node, ctx));
      for (const arg of node.arguments ?? []) if (isNode(arg)) visit(arg, node, ctx);
      return;
    }
    case 'VariableDeclarator':
      recordReceiver(node, parent, ctx);
      break;
    case 'Identifier':
      if (ctx.globals.has(node.start) && !isWriteOnly(node, parent)) detectGlobalIdentifier(node, ctx);
      return;
    case 'MemberExpression': {
      const object = unwrap(node.object);
      const property = memberName(node);
      const globalObject = object.type === 'Identifier' && ctx.globals.has(object.start);
      if (property && !isWriteOnly(node, parent)) {
        if (globalObject && isComparedRead(node, parent)) {
          ctx.typeofDepth++;
          detectGlobalMember(object.name, property, node, ctx);
          ctx.typeofDepth--;
        } else if (globalObject) detectGlobalMember(object.name, property, node, ctx);
        else if (parent?.type === 'CallExpression' && parent.callee === node) detectInstanceCall(node, object, property, ctx);
      }
      // The global object itself (`Object` in `Object.groupBy`) is not a separate use.
      if (!globalObject) visit(node.object, node, ctx);
      if (node.computed) visit(node.property, node, ctx);
      return;
    }
  }

  if (FUNCTION_TYPES.has(node.type)) {
    ctx.functionDepth++;
    visitChildren(node, ctx);
    ctx.functionDepth--;
    return;
  }
  visitChildren(node, ctx);
}
