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

const isUndefined = (n: AstNode | null | undefined): boolean => {
  if (!n) return false;
  const node = unwrap(n);
  return (node.type === 'Identifier' && node.name === 'undefined') || (node.type === 'UnaryExpression' && node.operator === 'void') || (node.type === 'Literal' && node.value === null);
};

/**
 * Names a test checks for absence: after `if (test) return;` (or throw, break, continue) the rest of the
 * block runs only when they are present (spec 002: early exits in framework runtimes).
 *
 * Recognised: `!<guard>`, `typeof X.m === 'undefined'` (and `==`), `typeof X.m !== 'function' | 'object' |
 * 'symbol'` (and `!=`), `X.m === undefined | void 0 | null` (either side, `==` too), and `||` combinations.
 */
export function absentNames(test: AstNode): string[] {
  const node = unwrap(test.type === 'ChainExpression' ? test.expression : test);
  if (node.type === 'LogicalExpression' && node.operator === '||') return [...absentNames(node.left), ...absentNames(node.right)];
  if (node.type === 'UnaryExpression' && node.operator === '!') return guardedNames(node.argument);
  if (node.type !== 'BinaryExpression') return [];
  const positive = node.operator === '===' || node.operator === '==';
  const negative = node.operator === '!==' || node.operator === '!=';
  const typeofSide = [node.left, node.right].find((side: AstNode) => side?.type === 'UnaryExpression' && side.operator === 'typeof');
  const literalSide = [node.left, node.right].find((side: AstNode) => side?.type === 'Literal' && typeof side.value === 'string');
  if (typeofSide && literalSide) {
    const value = literalSide.value as string;
    if ((positive && value === 'undefined') || (negative && ['function', 'object', 'symbol'].includes(value))) return checkedName(typeofSide.argument);
    return [];
  }
  if (!positive) return [];
  if (isUndefined(node.right)) return checkedName(node.left);
  if (isUndefined(node.left)) return checkedName(node.right);
  return [];
}

const EXITS = new Set(['ReturnStatement', 'ThrowStatement', 'BreakStatement', 'ContinueStatement']);

/** `if (test) <exit>` with no else: the statements after it in the same block run only when `test` is false. */
export function earlyExitNames(statement: AstNode): string[] {
  if (statement.type !== 'IfStatement' || statement.alternate) return [];
  const body = statement.consequent;
  const last = body?.type === 'BlockStatement' ? body.body?.[body.body.length - 1] : body;
  return last && EXITS.has(last.type) ? absentNames(statement.test) : [];
}
