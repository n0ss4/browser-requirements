import type { FeatureId } from '../model/types.js';

/**
 * What transpilers and bundlers can do with each syntax feature the detectors emit (spec 004, research
 * R3). Transpiler capabilities, not browser versions (constitution III); every emitted id must be here
 * (tests/unit/remedy-data.test.ts).
 */
export interface SyntaxRemedy {
  /** `transpiler`: Babel, SWC, esbuild or TypeScript lower it; `bundler`: bundlers remove or replace it; `no`: nothing can. */
  lowerable: 'transpiler' | 'bundler' | 'no';
  note?: string;
}

export const SYNTAX: Readonly<Record<FeatureId, SyntaxRemedy>> = {
  'javascript.classes.private_class_fields': { lowerable: 'transpiler' },
  'javascript.classes.private_class_methods': { lowerable: 'transpiler' },
  'javascript.classes.private_class_fields_in': { lowerable: 'transpiler' },
  'javascript.classes.public_class_fields': { lowerable: 'transpiler' },
  'javascript.classes.static.class_fields': { lowerable: 'transpiler' },
  'javascript.classes.static.initialization_blocks': { lowerable: 'transpiler' },
  'javascript.operators.optional_chaining': { lowerable: 'transpiler' },
  'javascript.operators.nullish_coalescing': { lowerable: 'transpiler' },
  'javascript.operators.logical_and_assignment': { lowerable: 'transpiler' },
  'javascript.operators.logical_or_assignment': { lowerable: 'transpiler' },
  'javascript.operators.nullish_coalescing_assignment': { lowerable: 'transpiler' },
  'javascript.operators.exponentiation': { lowerable: 'transpiler' },
  'javascript.operators.spread.spread_in_object_literals': { lowerable: 'transpiler' },
  'javascript.grammar.numeric_separators': { lowerable: 'transpiler' },
  'javascript.statements.try_catch.optional_catch_binding': { lowerable: 'transpiler' },
  'javascript.statements.async_function': { lowerable: 'transpiler', note: 'below ES2015 it needs a generator runtime (regenerator)' },
  'javascript.statements.async_generator_function': { lowerable: 'transpiler', note: 'Babel; esbuild cannot lower it below ES2018' },
  'javascript.statements.using': { lowerable: 'transpiler', note: 'Babel or esbuild; needs Symbol.dispose (core-js)' },
  'javascript.builtins.RegExp.dotAll': { lowerable: 'transpiler', note: 'Babel only; esbuild keeps the s flag' },
  'javascript.builtins.RegExp.unicodeSets': { lowerable: 'transpiler', note: 'Babel only, for most patterns' },
  'javascript.grammar.hashbang_comments': { lowerable: 'bundler' },
  'javascript.operators.import_meta': { lowerable: 'bundler' },
  'javascript.statements.import.import_attributes': { lowerable: 'bundler' },
  'javascript.operators.await.top_level': { lowerable: 'no' },
  'javascript.builtins.RegExp.hasIndices': { lowerable: 'no' },
  'javascript.builtins.BigInt': { lowerable: 'no' },
};

/** Older expressions that are exactly equivalent under `condition` (research R5). */
export const EQUIVALENTS: Readonly<Record<FeatureId, { before: string; after: string; condition?: string }>> = {
  'javascript.builtins.Array.at': { before: 'arr.at(i)', after: 'arr[i < 0 ? arr.length + i : i]', condition: 'integer i' },
  'javascript.builtins.String.at': { before: 'str.at(i)', after: 'str[i < 0 ? str.length + i : i]', condition: 'integer i' },
  'javascript.builtins.Array.toSorted': { before: 'arr.toSorted(cmp)', after: '[...arr].sort(cmp)' },
  'javascript.builtins.Array.toReversed': { before: 'arr.toReversed()', after: '[...arr].reverse()' },
  'javascript.builtins.Object.hasOwn': { before: 'Object.hasOwn(o, k)', after: 'Object.prototype.hasOwnProperty.call(o, k)' },
};

/**
 * Polyfill packages for HTML features that apply themselves when imported (spec 007 research R5). Packages
 * that need a call per element (dialog-polyfill) are not listed: an import alone would not fix anything.
 */
export const HTML_POLYFILLS: Readonly<Record<FeatureId, string>> = {
  'html.global_attributes.popover': '@oddbird/popover-polyfill',
  'html.global_attributes.inert': 'wicg-inert',
};
