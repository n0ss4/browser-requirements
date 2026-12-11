import { parse } from 'parse5';
import type { DefaultTreeAdapterMap } from 'parse5';
import { byId } from '../data/features.js';
import type { Feature, Finding } from '../model/types.js';
import { analyzeCss, type CommentSource } from './css.js';
import type { ParseError } from './parse.js';
import { analyzeSource, type FileAnalysis } from './walk.js';

type Node = DefaultTreeAdapterMap['node'];
type Element = DefaultTreeAdapterMap['element'];

const SNIPPET_MAX = 120;
const HTML_NAMESPACE = 'http://www.w3.org/1999/xhtml';
/** `type` values of a script the browser runs as JavaScript (HTML spec, "JavaScript MIME type essence match"). */
const JS_TYPES = new Set(['', 'module', 'text/javascript', 'application/javascript', 'text/ecmascript', 'application/ecmascript', 'application/x-javascript', 'text/x-javascript']);
/** Attributes whose value is a space-separated list of tokens. */
const TOKEN_LISTS = new Set(['rel', 'sandbox', 'blocking', 'allow']);

export type HtmlAnalysis = Pick<FileAnalysis, 'findings' | 'errors' | 'specifiers' | 'installs'> & { parsed: CommentSource };

export interface HtmlOptions {
  kind?: 'source' | 'output';
  /** Analyse `<style>` blocks and `style` attributes (spec 007 FR-005). Default true. */
  css?: boolean;
}

export const isMarkup = (file: string) => /\.html?$/i.test(file);

/**
 * Finds the HTML features a document uses (spec 007 FR-002): elements, attributes and attribute values,
 * global attributes. `<style>` blocks and `style` attributes are analysed as CSS, and inline scripts as
 * JavaScript, at their positions in the document (FR-005, FR-006).
 */
export function analyzeHtml(file: string, code: string, options: HtmlOptions = {}): HtmlAnalysis {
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

  const result: HtmlAnalysis = { findings: [], errors: [], specifiers: [], installs: [], parsed: { comments: [], locate } };
  const report = (feature: Feature | undefined, offset: number) => {
    if (!feature) return;
    const location = { file, ...locate(offset) };
    result.findings.push({
      feature: feature.id,
      name: feature.name,
      location,
      confidence: 'certain',
      origin: { type: 'project' },
      guarded: false,
      snippet: lineText(location.line).trim().slice(0, SNIPPET_MAX),
    });
  };

  // Embedded CSS and JavaScript are analysed in a copy of the document where everything else is blanked
  // out, so their offsets, lines and columns are the document's own.
  const blank = code.replace(/[^\n\r]/g, ' ');
  const styles: { start: number; end: number; text: string }[] = [];
  const scripts: { start: number; text: string; module: boolean }[] = [];

  const attribute = (element: Element, name: string, value: string, offset: number) => {
    const tag = element.tagName;
    const own = byId(`html.elements.${tag}.${name}`);
    const id = own ? own.id : `html.global_attributes.${name}`;
    report(own ?? byId(id), offset);
    const normalized = value.trim().toLowerCase();
    if (tag === 'input' && name === 'type') report(byId(`html.elements.input.type_${normalized}`), offset);
    const tokens = TOKEN_LISTS.has(name) ? normalized.split(/\s+/) : [normalized];
    for (const token of new Set(tokens)) if (/^[a-z][a-z0-9-]*$/.test(token)) report(byId(`${id}.${token}`), offset);
  };

  const visit = (node: Node) => {
    if (node.nodeName === '#comment') {
      const { data, sourceCodeLocation: at } = node as DefaultTreeAdapterMap['commentNode'];
      if (at) result.parsed.comments.push({ value: data, start: at.startOffset, end: at.endOffset - 1 });
      return;
    }
    if (!('tagName' in node)) {
      if ('childNodes' in node) for (const child of node.childNodes) visit(child);
      return;
    }
    const element = node;
    const location = element.sourceCodeLocation;
    // SVG and MathML elements are not HTML features. Elements the parser created are not in the source.
    if (element.namespaceURI !== HTML_NAMESPACE || !location) return;
    const tag = element.tagName;
    report(byId(`html.elements.${tag}`), location.startOffset);
    for (const attr of element.attrs) {
      const at = location.attrs?.[attr.name];
      if (!at || attr.prefix) continue;
      attribute(element, attr.name, attr.value, at.startOffset);
      if (attr.name === 'style' && options.css !== false) {
        // `style="…"` becomes the rule `*{…}` in the copy: `*{` over the two characters before the value.
        const raw = code.slice(at.startOffset, at.endOffset);
        const quote = raw.at(-1);
        if ((quote === '"' || quote === "'") && raw.length >= attr.name.length + 3) {
          const valueStart = at.startOffset + raw.indexOf(quote) + 1;
          if (valueStart >= at.startOffset + 2) styles.push({ start: valueStart - 2, end: at.endOffset, text: `*{${code.slice(valueStart, at.endOffset - 1)}}` });
        }
      }
    }
    const type = element.attrs.find((a) => a.name === 'type')?.value.trim().toLowerCase() ?? '';
    const text = element.childNodes[0];
    const content = text?.nodeName === '#text' && text.sourceCodeLocation ? { start: text.sourceCodeLocation.startOffset, end: text.sourceCodeLocation.endOffset } : undefined;
    if (tag === 'style' && content && options.css !== false && (type === '' || type === 'text/css')) {
      styles.push({ ...content, text: code.slice(content.start, content.end) });
    } else if (tag === 'script' && content && JS_TYPES.has(type) && !element.attrs.some((a) => a.name === 'src')) {
      scripts.push({ start: content.start, text: code.slice(content.start, content.end), module: type === 'module' });
    }
    for (const child of element.childNodes) visit(child);
    if (tag === 'template') visit((element as DefaultTreeAdapterMap['template']).content);
  };
  visit(parse(code, { sourceCodeLocationInfo: true, scriptingEnabled: true }));

  if (styles.length > 0) {
    let css = '';
    let at = 0;
    for (const s of styles.sort((a, b) => a.start - b.start)) {
      css += blank.slice(at, s.start) + s.text;
      at = s.end;
    }
    css += blank.slice(at);
    const analysis = analyzeCss(file, css);
    merge(result, { ...analysis, specifiers: [], installs: [] });
  }
  for (const script of scripts) {
    // The virtual extension only chooses how the parser reads it: a module, or either kind of script.
    const analysis = analyzeSource(`${file}${script.module ? '.mjs' : '.js'}`, blank.slice(0, script.start) + script.text, { kind: options.kind ?? 'source' });
    for (const f of analysis.findings) f.location.file = file;
    for (const s of analysis.specifiers) s.location.file = file;
    for (const i of analysis.installs) i.location.file = file;
    merge(result, analysis);
  }
  result.findings.sort((a, b) => a.location.line - b.location.line || a.location.column - b.location.column);
  return result;
}

function merge(into: HtmlAnalysis, from: { findings: Finding[]; errors: ParseError[]; specifiers: HtmlAnalysis['specifiers']; installs: HtmlAnalysis['installs']; parsed: CommentSource }): void {
  for (const f of from.findings) into.findings.push(f);
  for (const e of from.errors) into.errors.push(e);
  for (const s of from.specifiers) into.specifiers.push(s);
  for (const i of from.installs) into.installs.push(i);
  for (const c of from.parsed.comments) into.parsed.comments.push({ value: c.value, start: c.start, end: c.end });
}
