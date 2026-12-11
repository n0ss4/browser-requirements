import type { BrowserId, BuildTool, Remedy, Support, Version } from '../model/types.js';
import { browserName, formatSupport } from './markdown.js';

/** How to have a dependency transpiled, per build tool (spec 004, research R4). Advice only (FR-012). */
export function dependencyAdvice(tool: BuildTool | undefined, packages: readonly string[], code: (s: string) => string = (s) => s): string {
  const list = packages.join(', ');
  const alternation = packages.map((p) => p.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')).join('|');
  const webpack = `include it in the JS loader (${code(`exclude: /node_modules\\/(?!(${alternation})\\/)/`)})`;
  const next = code(`transpilePackages: [${packages.map((p) => `'${p}'`).join(', ')}]`);
  switch (tool) {
    case 'webpack':
    case 'rspack':
      return `${list} is probably not transpiled; ${webpack}`;
    case 'next':
      return `${list} is probably not transpiled; add ${next} to next.config`;
    case 'vite':
      return `Vite lowers dependencies to build.target: set it to include the browser, or use @vitejs/plugin-legacy`;
    case 'rollup':
    case 'rolldown':
      return `${list} is probably not transpiled; include it in the Babel plugin (its exclude / include options)`;
    case 'esbuild':
      return `esbuild lowers dependencies to its target option: set it to include the browser`;
    default:
      return `${list} is probably not transpiled; webpack: ${webpack}; Next.js: ${next}`;
  }
}

export interface RemedyTextContext {
  browser: BrowserId;
  /** The target version that is not met; absent in comparisons, which have no targets. */
  target?: Version;
  /** The feature's support in that browser: what the target would need without a fix. */
  support: Support | undefined;
  tool?: BuildTool;
  /** Append "(install core-js)" to this line (the first core-js polyfill of a violation). */
  installHint?: boolean;
  /** Wraps code (markdown backticks); identity in text. */
  code?: (s: string) => string;
}

const RUNTIME_GUARD = 'or tell old browsers with the runtime guard';

/** The `fix` line(s) under a blocking feature (contracts/output.md). */
export function remedyLines(remedy: Remedy, context: RemedyTextContext): string[] {
  const browser = browserName(context.browser);
  const code = context.code ?? ((s: string) => s);
  const require = context.support && context.support !== 'unknown' && context.support !== 'not-supported' ? `require ${browser} ${formatSupport(context.support)}, ` : '';
  const lines: string[] = [];
  if (remedy.kind === 'polyfill' && remedy.polyfill) {
    const { polyfill } = remedy;
    const others = polyfill.module ? polyfill.packages : polyfill.packages.slice(1);
    const alternatives = others.length > 0 ? ` or ${others.join(', ')}` : '';
    const install = context.installHint && polyfill.module && !polyfill.installed ? ' (install core-js)' : '';
    lines.push(`fix (${remedy.confidence}): ${code(polyfill.import)}${install}${alternatives}`);
  } else if (remedy.kind === 'transpile' && remedy.transpile) {
    const note = remedy.transpile.note ? ` (${remedy.transpile.note})` : '';
    if (remedy.transpile.by === 'bundler') lines.push(`fix (${remedy.confidence}): bundlers remove or replace it; this code was probably not bundled${note}`);
    else {
      const where: string[] = [];
      if (remedy.inProject || remedy.dependencies.length === 0) where.push(`make the transpiler's targets include ${context.target ? `${browser} ${context.target}` : 'the browsers you support'}`);
      if (remedy.dependencies.length > 0) where.push(dependencyAdvice(context.tool, remedy.dependencies, code));
      lines.push(`fix (${remedy.confidence}): transpilable; ${where.join('; ')}${note}`);
    }
  } else if (remedy.guard?.reason === 'css-fallback' || remedy.guard?.reason === 'css-undetectable') {
    const target = require ? `, or ${require.slice(0, -2)}` : '';
    lines.push(
      remedy.guard.reason === 'css-fallback' && remedy.example
        ? `fix: older browsers ignore it. Give a fallback with ${code(`${remedy.example} { … }`)}${target}`
        : `fix: cannot be detected with @supports. Accept that older browsers ignore it${target}`,
    );
  } else if (remedy.guard?.reason === 'html-ignored') {
    const target = require ? `, or ${require.slice(0, -2)}` : '';
    lines.push(`fix: older browsers ignore it; the page still loads, without what it adds. Accept that${target}`);
  } else if (remedy.guard?.reason === 'not-lowerable') {
    lines.push(`fix: cannot be lowered. Load that code with import() behind a check, ${require}${RUNTIME_GUARD}`);
  } else {
    const guard = remedy.example ? `Guard it with ${code(`if (${remedy.example}) { … }`)}, ` : 'Test for it before use, ';
    lines.push(`fix: no polyfill. ${guard}${require}${RUNTIME_GUARD}`);
  }
  if (remedy.equivalent) {
    const { before, after, condition } = remedy.equivalent;
    lines.push(`or rewrite: ${code(before)} → ${code(after)}${condition ? ` (${condition})` : ''}`);
  }
  return lines;
}
