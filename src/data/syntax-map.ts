import type { FeatureId } from '../model/types.js';

/**
 * Display names for syntax features detected from AST node shapes (research R8).
 * The mapping from node shape to feature id lives in src/analysis/detectors/syntax.ts;
 * every id here must exist in the generated BCD data (checked by tests).
 */
export const SYNTAX_FEATURES: Readonly<Record<string, { id: FeatureId; name: string }>> = {
  optionalChaining: { id: 'javascript.operators.optional_chaining', name: 'optional chaining (?.)' },
  nullishCoalescing: { id: 'javascript.operators.nullish_coalescing', name: 'nullish coalescing (??)' },
  logicalAndAssignment: { id: 'javascript.operators.logical_and_assignment', name: 'logical AND assignment (&&=)' },
  logicalOrAssignment: { id: 'javascript.operators.logical_or_assignment', name: 'logical OR assignment (||=)' },
  nullishAssignment: { id: 'javascript.operators.nullish_coalescing_assignment', name: 'nullish coalescing assignment (??=)' },
  publicClassFields: { id: 'javascript.classes.public_class_fields', name: 'public class fields' },
  privateClassFields: { id: 'javascript.classes.private_class_fields', name: 'private class fields (#x)' },
  privateClassMethods: { id: 'javascript.classes.private_class_methods', name: 'private class methods (#m())' },
  staticClassFields: { id: 'javascript.classes.static.class_fields', name: 'static class fields' },
  staticBlocks: { id: 'javascript.classes.static.initialization_blocks', name: 'class static initialization blocks' },
  privateIn: { id: 'javascript.classes.private_class_fields_in', name: 'private field check (#x in obj)' },
  topLevelAwait: { id: 'javascript.operators.await.top_level', name: 'top-level await' },
  numericSeparators: { id: 'javascript.grammar.numeric_separators', name: 'numeric separators (1_000)' },
  bigintLiteral: { id: 'javascript.builtins.BigInt', name: 'BigInt literal (10n)' },
  regexpHasIndices: { id: 'javascript.builtins.RegExp.hasIndices', name: 'RegExp d flag (hasIndices)' },
  regexpDotAll: { id: 'javascript.builtins.RegExp.dotAll', name: 'RegExp s flag (dotAll)' },
  regexpUnicodeSets: { id: 'javascript.builtins.RegExp.unicodeSets', name: 'RegExp v flag (unicodeSets)' },
  hashbang: { id: 'javascript.grammar.hashbang_comments', name: 'hashbang comment (#!)' },
  importAttributes: { id: 'javascript.statements.import.import_attributes', name: 'import attributes (with { type })' },
  asyncFunction: { id: 'javascript.statements.async_function', name: 'async functions' },
  asyncGenerator: { id: 'javascript.statements.async_generator_function', name: 'async generator functions' },
  optionalCatchBinding: { id: 'javascript.statements.try_catch.optional_catch_binding', name: 'optional catch binding' },
  exponentiation: { id: 'javascript.operators.exponentiation', name: 'exponentiation (**)' },
  objectSpread: { id: 'javascript.operators.spread.spread_in_object_literals', name: 'object spread ({ ...o })' },
  importMeta: { id: 'javascript.operators.import_meta', name: 'import.meta' },
  using: { id: 'javascript.statements.using', name: 'using declarations' },
};
