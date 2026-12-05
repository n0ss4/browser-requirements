import { analyze } from '@typescript-eslint/scope-manager';
import type { TSESTree } from '@typescript-eslint/types';
import type { Program } from 'oxc-parser';

/**
 * Finds identifier references that resolve to the global scope (research R3).
 * Returns a map from the identifier's start offset to its name. Type-only references are excluded.
 */
export function findGlobalReferences(program: Program, file: string): Map<number, string> {
  const isModule = program.sourceType === 'module' || /\.m[jt]s$/i.test(file);
  const manager = analyze(program as unknown as TSESTree.Program, {
    sourceType: isModule ? 'module' : 'script',
    jsxPragma: null,
    lib: [],
  });

  const globals = new Map<number, string>();
  for (const reference of manager.globalScope?.through ?? []) {
    if (!reference.isValueReference) continue;
    globals.set(reference.identifier.range[0], reference.identifier.name);
  }
  return globals;
}
