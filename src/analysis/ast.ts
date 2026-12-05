/** Loose ESTree / TS-ESTree node shape produced by oxc-parser with `astType: 'ts'`. */
export interface AstNode {
  type: string;
  start: number;
  end: number;
  // AST nodes carry heterogeneous properties; detectors check them structurally.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  [key: string]: any;
}

export const isNode = (value: unknown): value is AstNode =>
  typeof value === 'object' && value !== null && typeof (value as { type?: unknown }).type === 'string';

const WRAPPERS = new Set(['TSAsExpression', 'TSSatisfiesExpression', 'TSNonNullExpression', 'TSTypeAssertion', 'TSInstantiationExpression', 'ParenthesizedExpression']);

/** Removes TypeScript-only and parenthesis wrappers around an expression. */
export function unwrap(node: AstNode): AstNode {
  let current = node;
  while (WRAPPERS.has(current.type) && isNode(current.expression)) current = current.expression;
  return current;
}

/** Name of a non-computed member property, or of a computed string-literal property. */
export function memberName(node: AstNode): string | null {
  if (node.type !== 'MemberExpression') return null;
  const { property, computed } = node;
  if (!computed && property?.type === 'Identifier') return property.name;
  if (computed && property?.type === 'Literal' && typeof property.value === 'string') return property.value;
  return null;
}
