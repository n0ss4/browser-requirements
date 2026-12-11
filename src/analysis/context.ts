import type { Confidence, Feature, Finding, Location } from '../model/types.js';
import type { AstNode } from './ast.js';

export interface WalkContext {
  file: string;
  kind: 'source' | 'output';
  globals: Map<number, string>;
  declarationCounts: Map<string, number>;
  /** const bindings initialised with a value of a known built-in type: name → owner (null = ambiguous). */
  receivers: Map<string, string | null>;
  /** Names checked by enclosing feature-detection tests (research R6). */
  guards: string[];
  /** See ScopeInfo: identifier start → declaration start, and the non-exported function bindings. */
  bindings: Map<number, number>;
  functions: Set<number>;
  reads: Set<number>;
  /** Method and property names the file defines itself (`toArray() {}`, `X.prototype.toArray = …`): spec 009. */
  definedNames: Set<string>;
  /** Flags: declaration start of a const holding a check (`const ok = typeof X.m === 'function'`) → names. */
  aliases: Map<number, string[]>;
  /**
   * Bindings whose references decide whether the code being walked runs or matters: the named functions
   * being walked, and a property read being stored (`const c = navigator.connection`). Outermost first.
   */
  functionStack: number[];
  /** Guards in force at each reference to such a binding, by declaration start. */
  referenceGuards: Map<number, string[][]>;
  /** > 0 while inside a `typeof` operand or a compared read: detection, never usage. */
  typeofDepth: number;
  /** > 0 while visiting the value a `return` gives back (spec 009: getter functions). */
  returnDepth: number;
  functionDepth: number;
  findings: Finding[];
  /** Records an install pattern for a feature (research R19). */
  install(feature: Feature, at: AstNode): void;
  /** Records an import/require specifier. */
  specifier(value: string, at: AstNode): void;
  /** Records a finding; `guardKey` is the member or global name a guard must check. */
  report(feature: Feature, at: AstNode, confidence: Confidence, guardKey: string | null, name?: string): void;
}
