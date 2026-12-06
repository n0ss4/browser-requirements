import { analyze } from '@typescript-eslint/scope-manager';
import type { TSESTree } from '@typescript-eslint/types';
import type { Program } from 'oxc-parser';

export interface ScopeInfo {
  /** Identifier start offset → name, for value references that resolve to the global scope. */
  globals: Map<number, string>;
  /** How many declarations each name has across all scopes of the file. */
  declarationCounts: Map<string, number>;
  /**
   * Identifier start offset (references and the declaration itself) → declaration start, for functions and
   * variables that are declared once and never reassigned: a flag or a function name means the same thing everywhere.
   */
  bindings: Map<number, number>;
  /** Declaration starts of such bindings that hold a function and are not exported from the module. */
  functions: Set<number>;
  /** …that hold a property read (`= X.m`, `= check && X.m`) and are not exported: tested before use or not. */
  reads: Set<number>;
}

interface InitLike {
  type: string;
  computed?: boolean;
  operator?: string;
  right?: InitLike;
  expression?: InitLike;
}

/** `X.m`, or `… && X.m`: the value is the property, read without calling it. */
function isPropertyRead(init: InitLike | null | undefined): boolean {
  if (!init) return false;
  if (init.type === 'ParenthesizedExpression') return isPropertyRead(init.expression);
  if (init.type === 'MemberExpression') return !init.computed;
  return init.type === 'LogicalExpression' && init.operator === '&&' && isPropertyRead(init.right);
}

const FUNCTION_INITS = new Set(['FunctionExpression', 'ArrowFunctionExpression']);

/** Starts of the names an `export function f` / `export const f = …` declaration exports. */
function exportedDeclarations(program: Program): Set<number> {
  const exported = new Set<number>();
  for (const statement of program.body as unknown as { type: string; declaration?: { type: string; id?: { start: number } | null; declarations?: { id: { type: string; start: number } }[] } | null }[]) {
    if (statement.type !== 'ExportNamedDeclaration' && statement.type !== 'ExportDefaultDeclaration') continue;
    const declaration = statement.declaration;
    if (!declaration) continue;
    if (declaration.id) exported.add(declaration.id.start);
    for (const declarator of declaration.declarations ?? []) if (declarator.id.type === 'Identifier') exported.add(declarator.id.start);
  }
  return exported;
}

/** Scope analysis with the TypeScript scope manager (research R3). Type-only references are excluded. */
export function analyzeScopes(program: Program, file: string): ScopeInfo {
  const isModule = program.sourceType === 'module' || /\.m[jt]s$/i.test(file);
  const manager = analyze(program as unknown as TSESTree.Program, {
    sourceType: isModule ? 'module' : 'script',
    jsxPragma: null,
    // No implicit lib globals: built-ins like Promise or structuredClone must stay unresolved.
    lib: [],
  });

  const globals = new Map<number, string>();
  for (const reference of manager.globalScope?.through ?? []) {
    if (!reference.isValueReference) continue;
    globals.set(reference.identifier.range[0], reference.identifier.name);
  }

  const declarationCounts = new Map<string, number>();
  for (const scope of manager.scopes) {
    for (const variable of scope.variables) {
      if (variable.defs.length === 0) continue;
      declarationCounts.set(variable.name, (declarationCounts.get(variable.name) ?? 0) + variable.defs.length);
    }
  }
  const bindings = new Map<number, number>();
  const functions = new Set<number>();
  const reads = new Set<number>();
  const exported = exportedDeclarations(program);
  for (const scope of manager.scopes) {
    for (const variable of scope.variables) {
      if (variable.defs.length !== 1) continue;
      const def = variable.defs[0]!;
      const declarator = def.node as { type: string; init?: InitLike | null };
      const isFunction = def.type === 'FunctionName' || (def.type === 'Variable' && FUNCTION_INITS.has(declarator.init?.type ?? ''));
      // Any kind: with one declaration and no other writes, a hoisted `var` read early is undefined, which
      // fails a check just as a missing feature does.
      const isVariable = def.type === 'Variable';
      if (!isFunction && !isVariable) continue;
      if (variable.references.some((reference) => reference.isWrite() && !reference.init)) continue;
      const start = def.name.range[0];
      bindings.set(start, start);
      for (const reference of variable.references) bindings.set(reference.identifier.range[0], start);
      if (exported.has(start)) continue;
      if (isFunction) functions.add(start);
      else if (isPropertyRead(declarator.init)) reads.add(start);
    }
  }
  return { globals, declarationCounts, bindings, functions, reads };
}

/** Identifier start offset → name, for value references that resolve to the global scope. */
export function findGlobalReferences(program: Program, file: string): Map<number, string> {
  return analyzeScopes(program, file).globals;
}
