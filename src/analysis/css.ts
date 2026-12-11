import postcss, { type AtRule, type Container, type Declaration, type Rule } from 'postcss';
import selectorParser from 'postcss-selector-parser';
import valueParser from 'postcss-value-parser';
import { CSS_UNIT_GROUPS } from '../data/css.js';
import { allFeatures, byId } from '../data/features.js';
import type { Feature, Finding } from '../model/types.js';
import type { ParseError } from './parse.js';

const SNIPPET_MAX = 120;

/** What inline suppressions need from a parsed file (src/config/suppressions.ts). */
export interface CommentSource {
  comments: { value: string; start: number; end: number }[];
  locate(offset: number): { line: number; column: number };
}

export interface CssAnalysis {
  findings: Finding[];
  errors: ParseError[];
  parsed: CommentSource;
}

export const CSS_EXTENSIONS = ['.css'] as const;

export const isStylesheet = (file: string) => file.toLowerCase().endsWith('.css');

let functionIndex: Map<string, Feature> | undefined;
let unitIndex: Map<string, Feature> | undefined;

/** `color-mix` → css.types.color.color-mix; the shortest id when a name is in several places (research R2). */
function functions(): Map<string, Feature> {
  if (functionIndex) return functionIndex;
  functionIndex = new Map();
  for (const f of allFeatures()) {
    if (f.kind !== 'css' || !f.id.startsWith('css.types.') || !f.name.endsWith('()')) continue;
    const name = f.name.slice(0, -2);
    const known = functionIndex.get(name);
    if (!known || f.id.length < known.id.length) functionIndex.set(name, f);
  }
  return functionIndex;
}

/** `dvh` → the dynamic viewport units entry; `lh` → css.types.length.lh. */
function units(): Map<string, Feature> {
  if (unitIndex) return unitIndex;
  unitIndex = new Map();
  for (const f of allFeatures()) {
    if (f.kind !== 'css' || !f.id.startsWith('css.types.length.')) continue;
    const key = f.id.slice('css.types.length.'.length);
    for (const unit of CSS_UNIT_GROUPS[key]?.units ?? [key]) unitIndex.set(unit, f);
  }
  return unitIndex;
}

const prefixed = (name: string) => name.startsWith('-');

/**
 * Finds the CSS features a stylesheet uses (spec 006 FR-002). Contents of a positive `@supports` block
 * are guarded and its condition is not analysed (FR-005); vendor-prefixed names are left out (FR-006).
 */
export function analyzeCss(file: string, code: string): CssAnalysis {
  const lineStarts = [0];
  for (let i = 0; i < code.length; i++) if (code.charCodeAt(i) === 10) lineStarts.push(i + 1);
  const locate = (offset: number) => {
    let lo = 0;
    let hi = lineStarts.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if ((lineStarts[mid] ?? 0) <= offset) lo = mid;
      else hi = mid - 1;
    }
    return { line: lo + 1, column: offset - (lineStarts[lo] ?? 0) + 1 };
  };
  const lineText = (line: number) => code.slice(lineStarts[line - 1] ?? code.length, lineStarts[line] ?? code.length).replace(/\r?\n$/, '');

  const parsed: CommentSource = { comments: [], locate };
  let root;
  try {
    root = postcss.parse(code, { from: undefined });
  } catch (error) {
    const e = error as { reason?: string; message: string; line?: number; column?: number };
    return { findings: [], errors: [{ message: e.reason ?? e.message, line: e.line ?? 1, column: e.column ?? 1 }], parsed };
  }

  const findings: Finding[] = [];
  const report = (feature: Feature | undefined, offset: number, guarded: boolean) => {
    if (!feature) return;
    const location = { file, ...locate(offset) };
    findings.push({
      feature: feature.id,
      name: feature.name,
      location,
      confidence: 'certain',
      origin: { type: 'project' },
      guarded,
      snippet: lineText(location.line).trim().slice(0, SNIPPET_MAX),
    });
  };
  const start = (node: { source?: { start?: { offset: number } } }) => node.source?.start?.offset ?? 0;

  const declaration = (decl: Declaration, guarded: boolean) => {
    const prop = decl.prop.toLowerCase();
    const at = start(decl);
    if (prop.startsWith('--')) return report(byId('css.properties.custom-property'), at, guarded);
    if (prefixed(prop)) return;
    report(byId(`css.properties.${prop}`), at, guarded);
    const valueAt = at + decl.prop.length + (decl.raws.between?.length ?? 1);
    valueParser(decl.value).walk((node) => {
      if (node.type === 'word') {
        const dimension = valueParser.unit(node.value);
        if (dimension && dimension.unit) report(units().get(dimension.unit.toLowerCase()), valueAt + node.sourceIndex, guarded);
        else if (!dimension) report(byId(`css.properties.${prop}.${node.value.toLowerCase()}`), valueAt + node.sourceIndex, guarded);
      } else if (node.type === 'function' && node.value !== '' && !prefixed(node.value)) {
        report(functions().get(node.value.toLowerCase()), valueAt + node.sourceIndex, guarded);
      }
    });
  };

  const rule = (node: Rule, guarded: boolean, nested: boolean) => {
    const at = start(node);
    let nesting = nested;
    try {
      selectorParser((selectors) => {
        selectors.walk((s) => {
          if (s.type === 'nesting') nesting = true;
          else if (s.type === 'pseudo') {
            const name = s.value.replace(/^::?/, '').toLowerCase();
            if (!prefixed(name)) report(byId(`css.selectors.${name}`), at + (s.sourceIndex ?? 0), guarded);
          }
        });
      }).processSync(node.selector);
    } catch {
      // An unreadable selector is ignored by browsers too.
    }
    if (nesting) report(byId('css.selectors.nesting'), at, guarded);
  };

  const media = (node: AtRule, paramsAt: number, guarded: boolean) => {
    let range = false;
    valueParser(node.params).walk((n) => {
      if (n.type !== 'function' || n.value !== '') return;
      const words = n.nodes.filter((c) => c.type === 'word');
      const first = words[0];
      if (!first || first.value.startsWith('(')) return;
      if (words.some((w) => /^[<>]=?$|^=$/.test(w.value))) range = true;
      const name = first.value.toLowerCase().replace(/^(min|max)-/, '');
      if (!prefixed(name) && !/^\d/.test(name)) report(byId(`css.at-rules.media.${name}`), paramsAt + first.sourceIndex, guarded);
    });
    if (range) report(byId('css.at-rules.media.range_syntax'), paramsAt, guarded);
  };

  const visit = (container: Container, guarded: boolean, inRule: boolean) => {
    for (const node of container.nodes ?? []) {
      if (node.type === 'comment') {
        parsed.comments.push({ value: node.text, start: start(node), end: (node.source?.end?.offset ?? start(node)) - 1 });
      } else if (node.type === 'decl') {
        declaration(node, guarded);
      } else if (node.type === 'rule') {
        rule(node, guarded, inRule);
        visit(node, guarded, true);
      } else if (node.type === 'atrule') {
        const name = node.name.toLowerCase();
        if (prefixed(name)) {
          visit(node, guarded, inRule);
          continue;
        }
        const at = start(node);
        report(byId(`css.at-rules.${name}`), at, guarded);
        const paramsAt = at + 1 + node.name.length + (node.raws.afterName?.length ?? 0);
        let childGuarded = guarded;
        if (name === 'media') media(node, paramsAt, guarded);
        else if (name === 'supports') {
          if (/\bselector\(/i.test(node.params)) report(byId('css.at-rules.supports.selector'), paramsAt + node.params.search(/selector\(/i), guarded);
          childGuarded = guarded || !/^\s*not\b/i.test(node.params);
        }
        visit(node, childGuarded, inRule);
      }
    }
  };
  visit(root, false, false);
  return { findings, errors: [], parsed };
}
