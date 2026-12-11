import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect } from 'vitest';
import { analyzeCss } from '../../src/analysis/css.js';
import { FIXTURES } from '../helpers.js';

const FILE = 'src/styles.css';
const code = fs.readFileSync(path.join(FIXTURES, 'css', FILE), 'utf8');
const { findings, parsed } = analyzeCss(FILE, code);
const at = (feature: string) => findings.filter((f) => f.feature === feature).map((f) => `${f.location.line}:${f.location.column}${f.guarded ? ' guarded' : ''}`);

describe('CSS detection (spec 006 FR-002, SC-001)', () => {
  it('finds each construct at its line and column', () => {
    expect(at('css.selectors.has')).toEqual(['1:6']);
    expect(at('css.properties.aspect-ratio')).toEqual(['2:3']);
    expect(at('css.properties.display.grid')).toEqual(['3:12']);
    expect(at('css.selectors.nesting')).toEqual(['4:3', '5:3']);
    expect(at('css.types.color.color-mix')).toEqual(['4:21']);
    expect(at('css.types.length.viewport_percentage_units_dynamic')).toEqual(['5:19']);
    expect(at('css.at-rules.container')).toEqual(['7:1']);
    expect(at('css.types.clamp')).toEqual(['8:24']);
    expect(at('css.types.length.container_query_length_units')).toEqual(['8:37']);
    expect(at('css.at-rules.media.range_syntax')).toEqual(['10:8']);
    expect(at('css.at-rules.media.prefers-color-scheme')).toEqual(['10:30']);
    expect(at('css.selectors.backdrop')).toEqual(['11:9']);
    expect(findings.every((f) => f.confidence === 'certain' && f.snippet.length > 0)).toBe(true);
  });

  it('guards the contents of a positive @supports block, not of @supports not, and skips the condition (FR-005)', () => {
    expect(at('css.properties.text-wrap.balance')).toEqual(['14:19 guarded']);
    expect(at('css.properties.display.grid')).toEqual(['3:12']);
    expect(at('css.properties.float')).toEqual(['17:11']);
  });

  it('ignores look-alikes in comments and strings, custom property names and vendor prefixes (FR-006)', () => {
    expect(findings.filter((f) => f.location.line === 19)).toEqual([]);
    expect(at('css.selectors.has')).toHaveLength(1);
    expect(at('css.properties.aspect-ratio')).toHaveLength(1);
    expect(at('css.properties.custom-property')).toEqual(['20:51']);
    expect(at('css.properties.backdrop-filter')).toEqual([]);
    expect(findings.filter((f) => f.location.line === 21)).toEqual([]); // a prefixed declaration is a fallback, values included
  });

  it('exposes comments for inline suppressions (FR-007)', () => {
    const comment = parsed.comments.find((c) => c.value.startsWith('browser-requirements-ignore'))!;
    expect(parsed.locate(comment.end).line).toBe(23);
  });

  it('reports a file it cannot parse as an error', () => {
    expect(analyzeCss('x.css', 'a { color: red').errors[0]).toMatchObject({ message: 'Unclosed block', line: 1 });
    expect(analyzeCss('x.css', 'a { color: "red }').errors[0]).toMatchObject({ line: 1 });
  });
});
