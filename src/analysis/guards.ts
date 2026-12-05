import { type AstNode, memberName, unwrap } from './ast.js';

/**
 * Names checked by a feature-detection test (research R6). A finding is guarded when it is
 * evaluated inside the truthy branch of a test that checks the same member or global name.
 *
 * Recognised: `'m' in X`, `typeof X.m !== 'undefined'` (and `!=`), `typeof X.m === 'function' |
 * 'object' | 'symbol'` (and `==`), truthiness `X.m` / `g`, and `&&` combinations of those.
 */
export function guardedNames(test: AstNode): string[] {
  const node = unwrap(test.type === 'ChainExpression' ? test.expression : test);

  if (node.type === 'LogicalExpression' && node.operator === '&&') {
    return [...guardedNames(node.left), ...guardedNames(node.right)];
  }
  if (node.type === 'BinaryExpression') {
    if (node.operator === 'in' && node.left?.type === 'Literal' && typeof node.left.value === 'string') {
      return [node.left.value];
    }
    const typeofSide = [node.left, node.right].find((s: AstNode) => s?.type === 'UnaryExpression' && s.operator === 'typeof');
    const literalSide = [node.left, node.right].find((s: AstNode) => s?.type === 'Literal' && typeof s.value === 'string');
    if (typeofSide && literalSide) {
      const negative = node.operator === '!==' || node.operator === '!=';
      const positive = node.operator === '===' || node.operator === '==';
      const value = literalSide.value as string;
      if ((negative && value === 'undefined') || (positive && ['function', 'object', 'symbol'].includes(value))) {
        return checkedName(typeofSide.argument);
      }
    }
    return [];
  }
  return checkedName(node);
}

function checkedName(expr: AstNode | null | undefined): string[] {
  if (!expr) return [];
  const node = unwrap(expr.type === 'ChainExpression' ? expr.expression : expr);
  if (node.type === 'Identifier') return [node.name];
  const name = memberName(node);
  return name ? [name] : [];
}
