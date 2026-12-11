import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect } from 'vitest';
import { analyzeHtml } from '../../src/analysis/html.js';
import { parseInlineSuppressions } from '../../src/config/suppressions.js';
import { FIXTURES } from '../helpers.js';

const FILE = 'index.html';
const code = fs.readFileSync(path.join(FIXTURES, 'html', FILE), 'utf8');
const result = analyzeHtml(FILE, code);
const at = (feature: string) => result.findings.filter((f) => f.feature === feature).map((f) => `${f.location.line}:${f.location.column}`);

describe('HTML detection (spec 007 FR-002, SC-001)', () => {
  it('finds elements, attributes and attribute values at their line and column', () => {
    expect(at('html.elements.dialog')).toEqual(['14:3']);
    expect(at('html.elements.dialog.closedby')).toEqual(['14:11']);
    expect(at('html.global_attributes.popover')).toEqual(['15:8']);
    expect(at('html.global_attributes.popover.hint')).toEqual(['15:8']);
    expect(at('html.elements.img.loading')).toEqual(['16:20']);
    expect(at('html.elements.input.type_date')).toEqual(['17:10']);
    expect(at('html.elements.link.rel.preload')).toEqual(['4:9']);
    expect(at('html.elements.script.type.importmap')).toEqual(['11:11']);
    expect(at('html.global_attributes.inert')).toEqual(['19:12']);
    expect(result.findings.every((f) => f.confidence === 'certain' && f.snippet.length > 0 && f.location.file === FILE)).toBe(true);
    expect(result.errors).toEqual([]);
  });

  it('reads <template> contents, and not SVG elements, comments or text (edge cases)', () => {
    expect(at('html.elements.search')).toEqual(['20:13']);
    expect(at('html.elements.a')).toEqual([]);
    expect(result.findings.filter((f) => f.location.line >= 22).map((f) => f.feature)).toEqual(['html.elements.p']);
  });

  it('analyses <style> blocks and style attributes as CSS at their positions (FR-005)', () => {
    expect(at('css.selectors.has')).toEqual(['6:10']);
    expect(at('css.properties.inset')).toEqual(['15:30']);
  });

  it('analyses inline scripts as JavaScript, not JSON ones (FR-006)', () => {
    expect(at('javascript.builtins.Array.toSorted')).toEqual(['9:20']);
    expect(result.findings.filter((f) => f.location.line === 11 && !f.feature.startsWith('html.'))).toEqual([]);
  });

  it('reads suppressions from HTML comments (FR-008)', () => {
    const inline = parseInlineSuppressions(FILE, result.parsed);
    expect(inline.get(19)?.get('html.global_attributes.inert')).toBe('the panel is decorative');
  });

  it('leaves embedded CSS out when asked (css off)', () => {
    expect(analyzeHtml(FILE, code, { css: false }).findings.some((f) => f.feature.startsWith('css.'))).toBe(false);
  });
});
