import { SYNTAX_FEATURES } from '../../data/syntax-map.js';
import type { AstNode } from '../ast.js';

type SyntaxKey = keyof typeof SYNTAX_FEATURES;

const FUNCTION_TYPES = new Set(['FunctionDeclaration', 'FunctionExpression', 'ArrowFunctionExpression']);

/** Syntax features used by this node (research R8). */
export function detectSyntax(node: AstNode, parent: AstNode | null, functionDepth: number): SyntaxKey[] {
  switch (node.type) {
    case 'Program':
      return node.hashbang ? ['hashbang'] : [];
    case 'ChainExpression':
      return ['optionalChaining'];
    case 'LogicalExpression':
      return node.operator === '??' ? ['nullishCoalescing'] : [];
    case 'AssignmentExpression':
      if (node.operator === '&&=') return ['logicalAndAssignment'];
      if (node.operator === '||=') return ['logicalOrAssignment'];
      if (node.operator === '??=') return ['nullishAssignment'];
      if (node.operator === '**=') return ['exponentiation'];
      return [];
    case 'BinaryExpression':
      if (node.operator === '**') return ['exponentiation'];
      if (node.operator === 'in' && node.left?.type === 'PrivateIdentifier') return ['privateIn'];
      return [];
    case 'PropertyDefinition':
    case 'AccessorProperty': {
      if (node.declare) return [];
      const keys: SyntaxKey[] = [node.key?.type === 'PrivateIdentifier' ? 'privateClassFields' : 'publicClassFields'];
      if (node.static) keys.push('staticClassFields');
      return keys;
    }
    case 'MethodDefinition':
      return node.key?.type === 'PrivateIdentifier' ? ['privateClassMethods'] : [];
    case 'StaticBlock':
      return ['staticBlocks'];
    case 'AwaitExpression':
      return functionDepth === 0 ? ['topLevelAwait'] : [];
    case 'ForOfStatement':
      return node.await && functionDepth === 0 ? ['topLevelAwait'] : [];
    case 'Literal': {
      const keys: SyntaxKey[] = [];
      if (typeof node.bigint === 'string') keys.push('bigintLiteral');
      if ((typeof node.value === 'number' || typeof node.bigint === 'string') && typeof node.raw === 'string' && node.raw.includes('_')) {
        keys.push('numericSeparators');
      }
      const flags: string = node.regex?.flags ?? '';
      if (flags.includes('d')) keys.push('regexpHasIndices');
      if (flags.includes('s')) keys.push('regexpDotAll');
      if (flags.includes('v')) keys.push('regexpUnicodeSets');
      return keys;
    }
    case 'ImportDeclaration':
    case 'ExportNamedDeclaration':
    case 'ExportAllDeclaration':
      return Array.isArray(node.attributes) && node.attributes.length > 0 ? ['importAttributes'] : [];
    case 'CatchClause':
      return node.param === null ? ['optionalCatchBinding'] : [];
    case 'SpreadElement':
      return parent?.type === 'ObjectExpression' ? ['objectSpread'] : [];
    case 'MetaProperty':
      return node.meta?.name === 'import' && node.property?.name === 'meta' ? ['importMeta'] : [];
    case 'VariableDeclaration':
      return node.kind === 'using' || node.kind === 'await using' ? ['using'] : [];
    default:
      if (FUNCTION_TYPES.has(node.type) && node.async) return [node.generator ? 'asyncGenerator' : 'asyncFunction'];
      return [];
  }
}
