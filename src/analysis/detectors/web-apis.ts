import { globalApi, staticMember } from '../../data/features.js';
import { GLOBAL_SINGLETONS } from '../../data/globals.js';
import type { AstNode } from '../ast.js';
import type { WalkContext } from '../context.js';

const GLOBAL_OBJECTS = new Set(['globalThis', 'window', 'self']);

/**
 * A reference to a global (resolved by scope analysis): Web API functions and interfaces
 * (`structuredClone`, `new Response()`) and global built-ins (`WeakRef`).
 */
export function detectGlobalIdentifier(node: AstNode, ctx: WalkContext): void {
  const feature = globalApi(node.name);
  if (feature) ctx.report(feature, node, 'certain', node.name);
}

/**
 * A member of a global object: `globalThis.fetch`, members of singletons (`navigator.share`),
 * static members of built-ins (`Object.groupBy`) and Web API interfaces (`URL.canParse`).
 */
export function detectGlobalMember(objectName: string, property: string, node: AstNode, ctx: WalkContext): void {
  if (GLOBAL_OBJECTS.has(objectName)) {
    const viaGlobal = globalApi(property);
    if (viaGlobal) {
      ctx.report(viaGlobal, node, 'certain', property);
      return;
    }
  }
  const singleton = GLOBAL_SINGLETONS[objectName];
  const feature = singleton ? staticMember(singleton, property) : staticMember(objectName, property);
  if (feature) ctx.report(feature, node, 'certain', property);
}
