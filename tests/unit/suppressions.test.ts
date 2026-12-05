import path from 'node:path';
import { describe, it, expect } from 'vitest';
import { analyze } from '../../src/index.js';
import { ConfigError, loadConfig } from '../../src/config/load.js';
import { parseInlineSuppressions } from '../../src/config/suppressions.js';
import { parseFile } from '../../src/analysis/parse.js';
import { FIXTURES } from '../helpers.js';

const TO_SORTED = 'javascript.builtins.Array.toSorted';

describe('inline suppressions (FR-010, research R14)', async () => {
  const report = await analyze({ paths: ['suppressed'], root: FIXTURES });
  const toSorted = report.findings.filter((f) => f.feature === TO_SORTED);

  it('suppress only the next line and keep the finding with its reason', () => {
    expect(toSorted.map((f) => [f.location.line, f.suppressed])).toEqual([
      [4, { reason: 'polyfilled in main.js', source: 'inline' }],
      [5, undefined],
    ]);
  });

  it('only suppress the named feature', () => {
    const code = '// browser-requirements-ignore api.fetch -- not this one\nexport const s = [1].toSorted();\n';
    const parsed = parseFile('a.js', code);
    const map = parseInlineSuppressions('a.js', parsed);
    expect(map.get(2)?.get(TO_SORTED)).toBeUndefined();
    expect(map.get(2)?.get('api.fetch')).toBe('not this one');
  });

  it('reject inline suppressions without a reason or with an unknown feature', () => {
    for (const comment of ['// browser-requirements-ignore javascript.builtins.Array.toSorted', '// browser-requirements-ignore javascript.builtins.Array.toSorted --  ', '// browser-requirements-ignore javascript.nope.nope -- why']) {
      expect(() => parseInlineSuppressions('a.js', parseFile('a.js', `${comment}\nx();\n`))).toThrow(ConfigError);
    }
  });
});

describe('config suppressions', async () => {
  const report = await analyze({ paths: ['suppressed-config'], root: FIXTURES });

  it('honour files globs relative to the config file and count matches', () => {
    const clones = report.findings.filter((f) => f.feature === 'api.structuredClone');
    expect(clones.map((f) => [f.location.file, f.suppressed?.source])).toEqual([
      ['suppressed-config/app.js', 'config'],
      ['suppressed-config/other.js', undefined],
    ]);
    expect(report.suppressions).toEqual([{ feature: 'api.structuredClone', files: ['app.js'], reason: 'polyfilled with core-js', matched: 1 }]);
  });

  it('exclude suppressed findings from minimums', async () => {
    const only = await analyze({ paths: ['suppressed-config/app.js'], root: FIXTURES, config: path.join(FIXTURES, 'suppressed-config', 'browser-requirements.config.json') });
    expect(only.browsers.every((b) => b.minimum === null)).toBe(true);
  });

  it('throw ConfigError for a suppression without a reason', async () => {
    expect(() => loadConfig(path.join(FIXTURES, 'bad-config', 'browser-requirements.config.json'))).toThrow(ConfigError);
    await expect(analyze({ paths: ['bad-config'], root: FIXTURES })).rejects.toThrow(ConfigError);
  });

  it('throw ConfigError for unknown feature ids and unknown keys', async () => {
    await expect(analyze({ paths: ['incident'], root: FIXTURES, config: { suppressions: [{ feature: 'api.NotAThing', reason: 'x' }] } })).rejects.toThrow(/unknown feature/i);
    await expect(analyze({ paths: ['incident'], root: FIXTURES, config: { nope: true } as never })).rejects.toThrow(ConfigError);
  });
});
