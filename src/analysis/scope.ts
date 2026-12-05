import { analyze } from '@typescript-eslint/scope-manager';
import type { TSESTree } from '@typescript-eslint/types';
import type { Program } from 'oxc-parser';

export interface ScopeInfo {
  /** Identifier start offset → name, for value references that resolve to the global scope. */
  globals: Map<number, string>;
  /** How many declarations each name has across all scopes of the file. */
  declarationCounts: Map<string, number>;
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
  return { globals, declarationCounts };
}

/** Identifier start offset → name, for value references that resolve to the global scope. */
export function findGlobalReferences(program: Program, file: string): Map<number, string> {
  return analyzeScopes(program, file).globals;
}
