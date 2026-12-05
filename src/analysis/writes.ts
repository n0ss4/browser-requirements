import type { AstNode } from './ast.js';

/**
 * True when `node` is only written, never read for its value: assignment targets (including
 * compound and logical assignment), update operands and `delete` operands (research R7).
 */
export function isWriteOnly(node: AstNode, parent: AstNode | null): boolean {
  if (!parent) return false;
  if (parent.type === 'AssignmentExpression' && parent.left === node) return true;
  if (parent.type === 'UpdateExpression' && parent.argument === node) return true;
  if (parent.type === 'UnaryExpression' && parent.operator === 'delete' && parent.argument === node) return true;
  return false;
}
