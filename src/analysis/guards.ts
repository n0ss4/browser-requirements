import { type AstNode, memberName, unwrap } from './ast.js';

/** A string literal's value, also for template literals without expressions (`` `function` ``, as minifiers write). */
function stringValue(node: AstNode | null | undefined): string | null {
  if (node?.type === 'Literal' && typeof node.value === 'string') return node.value;
  if (node?.type === 'TemplateLiteral' && node.expressions?.length === 0 && node.quasis?.length === 1) return node.quasis[0].value?.cooked ?? null;
  return null;
}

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
    const literalSide = [node.left, node.right].find((s: AstNode) => stringValue(s) !== null);
    if (typeofSide && literalSide) {
      const negative = node.operator === '!==' || node.operator === '!=';
      const positive = node.operator === '===' || node.operator === '==';
      const value = stringValue(literalSide)!;
      if ((negative && value === 'undefined') || (positive && ['function', 'object', 'symbol'].includes(value))) {
        return checkedName(typeofSide.argument);
      }
      if (minifiedTypeofTest(node) === 'present') return checkedName(typeofSide.argument);
    }
    return [];
  }
  return checkedName(node);
}

/**
 * Terser writes `typeof X !== 'undefined'` as `'u' > typeof X` (or `typeof X < 'u'`): only "undefined" sorts
 * after "u". `'u' < typeof X` and `typeof X > 'u'` test for absence (spec 009).
 */
function minifiedTypeofTest(node: AstNode): 'present' | 'absent' | null {
  if (node.type !== 'BinaryExpression' || !['<', '>'].includes(node.operator)) return null;
  const typeofLeft = node.left?.type === 'UnaryExpression' && node.left.operator === 'typeof';
  const typeofRight = node.right?.type === 'UnaryExpression' && node.right.operator === 'typeof';
  const literal = typeofLeft ? node.right : typeofRight ? node.left : null;
  if (!literal || stringValue(literal) !== 'u') return null;
  // `'u' > typeof X` ≡ `typeof X < 'u'`: present.
  const lessThanU = typeofLeft ? node.operator === '<' : node.operator === '>';
  return lessThanU ? 'present' : 'absent';
}

function checkedName(expr: AstNode | null | undefined): string[] {
  if (!expr) return [];
  const node = unwrap(expr.type === 'ChainExpression' ? expr.expression : expr);
  if (node.type === 'Identifier') return [node.name];
  const name = memberName(node);
  return name ? [name] : [];
}

/**
 * `undefined` or `void 0`; `null` only when `loose` (`==`): a missing property is `undefined`, so
 * `X.m === null` is false when `m` is absent and is no absence test.
 */
const isUndefined = (n: AstNode | null | undefined, loose: boolean): boolean => {
  if (!n) return false;
  const node = unwrap(n);
  return (node.type === 'Identifier' && node.name === 'undefined') || (node.type === 'UnaryExpression' && node.operator === 'void') || (loose && node.type === 'Literal' && node.value === null);
};

/**
 * Names a test checks for absence: after `if (test) return;` (or throw, break, continue) the rest of the
 * block runs only when they are present (spec 002: early exits in framework runtimes).
 *
 * Recognised: `!<guard>`, `typeof X.m === 'undefined'` (and `==`), `typeof X.m !== 'function' | 'object' |
 * 'symbol'` (and `!=`), `X.m === undefined | void 0` (either side, `==` too), `X.m == null`, and `||` combinations.
 */
export function absentNames(test: AstNode): string[] {
  const node = unwrap(test.type === 'ChainExpression' ? test.expression : test);
  if (node.type === 'LogicalExpression' && node.operator === '||') return [...absentNames(node.left), ...absentNames(node.right)];
  if (node.type === 'UnaryExpression' && node.operator === '!') return guardedNames(node.argument);
  if (node.type !== 'BinaryExpression') return [];
  const positive = node.operator === '===' || node.operator === '==';
  const negative = node.operator === '!==' || node.operator === '!=';
  const typeofSide = [node.left, node.right].find((side: AstNode) => side?.type === 'UnaryExpression' && side.operator === 'typeof');
  const literalSide = [node.left, node.right].find((side: AstNode) => stringValue(side) !== null);
  if (typeofSide && literalSide) {
    const value = stringValue(literalSide)!;
    if ((positive && value === 'undefined') || (negative && ['function', 'object', 'symbol'].includes(value))) return checkedName(typeofSide.argument);
    if (minifiedTypeofTest(node) === 'absent') return checkedName(typeofSide.argument);
    return [];
  }
  if (!positive) return [];
  const loose = node.operator === '==';
  if (isUndefined(node.right, loose)) return checkedName(node.left);
  if (isUndefined(node.left, loose)) return checkedName(node.right);
  return [];
}

const EXITS = new Set(['ReturnStatement', 'ThrowStatement', 'BreakStatement', 'ContinueStatement']);

/** `if (test) <exit>` with no else: the statements after it in the same block run only when `test` is false. */
export function isEarlyExit(statement: AstNode): boolean {
  if (statement.type !== 'IfStatement' || statement.alternate) return false;
  const body = statement.consequent;
  const last = body?.type === 'BlockStatement' ? body.body?.[body.body.length - 1] : body;
  return Boolean(last && EXITS.has(last.type));
}

/** Identifiers a test requires to be truthy (`ok`, `ok && x`), or falsy for `absent` (`!ok`, `!ok || x`). */
export function testedIdentifiers(test: AstNode, absent: boolean): AstNode[] {
  const node = unwrap(test);
  if (absent) {
    if (node.type === 'LogicalExpression' && node.operator === '||') return [...testedIdentifiers(node.left, true), ...testedIdentifiers(node.right, true)];
    if (node.type === 'UnaryExpression' && node.operator === '!') return testedIdentifiers(node.argument, false);
    return comparedIdentifier(node, ['===', '==']);
  }
  const compared = comparedIdentifier(node, ['!==', '!=']);
  if (compared.length > 0) return compared;
  if (node.type === 'LogicalExpression' && node.operator === '&&') return [...testedIdentifiers(node.left, false), ...testedIdentifiers(node.right, false)];
  // `if (d?.x)` is true only when `d` is there (spec 009).
  const chain = node.type === 'ChainExpression' ? unwrap(node.expression) : null;
  if (chain?.type === 'MemberExpression' && chain.optional === true) return testedIdentifiers(chain.object, false);
  return node.type === 'Identifier' ? [node] : [];
}

/** `ok === undefined` / `void 0 === ok` (`== null` too) with the given operators: the identifier compared (spec 009). */
function comparedIdentifier(node: AstNode, operators: string[]): AstNode[] {
  if (node.type !== 'BinaryExpression' || !operators.includes(node.operator)) return [];
  const loose = node.operator.length === 2;
  const left = unwrap(node.left);
  const right = unwrap(node.right);
  if (left.type === 'Identifier' && isUndefined(right, loose)) return [left];
  if (right.type === 'Identifier' && isUndefined(left, loose)) return [right];
  return [];
}
