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
  /** > 0 while inside a `typeof` operand or a compared read: detection, never usage. */
  typeofDepth: number;
  functionDepth: number;
  findings: Finding[];
  /** Records an install pattern for a feature (research R19). */
  install(feature: Feature, at: AstNode): void;
  /** Records an import/require specifier. */
  specifier(value: string, at: AstNode): void;
  /** Records a finding; `guardKey` is the member or global name a guard must check. */
  report(feature: Feature, at: AstNode, confidence: Confidence, guardKey: string | null, name?: string): void;
}
