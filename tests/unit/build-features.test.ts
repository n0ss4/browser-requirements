import { describe, it, expect } from 'vitest';
import { buildFeatures, type BuildInput } from '../../scripts/lib/build-features.js';
import { DATA_BROWSERS } from '../../src/data/browsers.js';

const sec = (frag: string) => `https://tc39.es/ecma262/multipage/x.html#sec-${frag}`;

const input: BuildInput = {
  bcd: {
    __meta: { version: '0.0.0-test' },
    javascript: {
      builtins: {
        Array: {
          __compat: { support: { chrome: { version_added: '1' } } },
          Array: { __compat: { spec_url: sec('array-constructor'), support: { chrome: { version_added: '1' } } } },
          toSorted: {
            __compat: {
              spec_url: sec('array.prototype.tosorted'),
              mdn_url: 'https://developer.mozilla.org/docs/Web/JavaScript/Reference/Global_Objects/Array/toSorted',
              support: { chrome: { version_added: '110' }, firefox: { version_added: '115' }, safari: [{ version_added: '16' }] },
            },
          },
          from: { __compat: { spec_url: sec('array.from'), support: { chrome: { version_added: '45' } } } },
        },
        Error: {
          __compat: { support: { chrome: { version_added: '1' } } },
          captureStackTrace: { __compat: { support: { chrome: { version_added: '3' } } } },
          stack: { __compat: { support: { chrome: { version_added: '3' } } } },
          serializable_object: { __compat: { support: { chrome: { version_added: '77' } } } },
          mystery: { __compat: { support: { firefox: { version_added: '1' } } } },
        },
        Odd: {
          __compat: { support: { chrome: { version_added: '1' } } },
          partial: {
            __compat: {
              spec_url: sec('odd.prototype.partial'),
              support: {
                safari: [{ version_added: '18' }, { version_added: '15', prefix: '-webkit-' }, { version_added: '14', partial_implementation: true }],
                chrome: [{ version_added: '120', flags: [{ type: 'preference', name: 'x' }] }],
                firefox: { version_added: '≤37' },
                edge: { version_added: '10', version_removed: '12' },
                opera: { version_added: false },
                chrome_android: { version_added: null },
                firefox_android: { version_added: 'preview' },
              },
            },
          },
        },
      },
      operators: {
        optional_chaining: { __compat: { support: { chrome: { version_added: '80' }, safari: { version_added: '13.1' } } } },
      },
    },
    api: {
      structuredClone: { __compat: { support: { safari: { version_added: '15.4' } } } },
      URL: {
        __compat: { support: { chrome: { version_added: '32' } } },
        canParse_static: { __compat: { support: { chrome: { version_added: '120' } } } },
        href: { __compat: { support: { chrome: { version_added: '32' } } } },
      },
      Navigator: {
        __compat: { support: { chrome: { version_added: '1' } } },
        share: { __compat: { support: { chrome: { version_added: '89' } } } },
      },
    },
  },
  webFeatures: {
    features: {
      'array-by-copy': {
        kind: 'feature',
        compat_features: ['javascript.builtins.Array.toSorted'],
        status: {
          baseline: 'high',
          baseline_low_date: '2023-07-04',
          by_compat_key: { 'javascript.builtins.Array.toSorted': { baseline: 'low', baseline_low_date: '2023-07-04' } },
        },
      },
      'old-name': { kind: 'moved' },
    },
  },
  overrides: {
    'javascript.builtins.Error.captureStackTrace': 'static',
    'javascript.builtins.Error.stack': 'instance',
    'javascript.builtins.Error.serializable_object': 'exclude',
  },
  singletonInterfaces: ['Navigator'],
};

const { features, warnings } = buildFeatures(input);
const byId = new Map(features.map((f) => [f.id, f]));
const get = (id: string) => {
  const f = byId.get(id);
  if (!f) throw new Error(`missing ${id}`);
  return f;
};

describe('buildFeatures: full support (Clarification Q4)', () => {
  const odd = get('javascript.builtins.Odd.partial');

  it('uses the first version_added without flags, prefix, alternative name, partial or removal', () => {
    expect(odd.support.safari).toBe('18');
    expect(get('javascript.builtins.Array.toSorted').support.safari).toBe('16');
  });

  it('records the earlier partial/prefixed/flagged version in partialSince', () => {
    expect(odd.partialSince?.safari).toBe('14');
  });

  it('treats flags-only, removed, false and preview as not supported', () => {
    expect(odd.support.chrome).toBe('not-supported');
    expect(odd.support.edge).toBe('not-supported');
    expect(odd.support.opera).toBe('not-supported');
    expect(odd.support.firefox_android).toBe('not-supported');
  });

  it('treats null and missing browsers as unknown', () => {
    expect(odd.support.chrome_android).toBe('unknown');
    expect(odd.support.samsunginternet_android).toBe('unknown');
  });

  it('reads ≤N as N', () => {
    expect(odd.support.firefox).toBe('37');
  });

  it('stores support for every data browser', () => {
    for (const f of features) expect(Object.keys(f.support).sort()).toEqual([...DATA_BROWSERS].sort());
  });
});

describe('buildFeatures: classification (research R4)', () => {
  it('classifies prototype members as instance members', () => {
    const f = get('javascript.builtins.Array.toSorted');
    expect(f).toMatchObject({ kind: 'builtin-instance', owner: 'Array', member: 'toSorted', name: 'Array.prototype.toSorted' });
    expect(f.mdnUrl).toContain('/Array/toSorted');
  });

  it('classifies other #sec- members as static members', () => {
    expect(get('javascript.builtins.Array.from')).toMatchObject({ kind: 'builtin-static', name: 'Array.from' });
  });

  it('represents top-level built-ins as globals and skips constructor duplicates', () => {
    expect(get('javascript.builtins.Array')).toMatchObject({ kind: 'builtin-global', name: 'Array' });
    expect(byId.has('javascript.builtins.Array.Array')).toBe(false);
  });

  it('applies overrides for members without a spec URL', () => {
    expect(get('javascript.builtins.Error.captureStackTrace').kind).toBe('builtin-static');
    expect(get('javascript.builtins.Error.stack').kind).toBe('builtin-instance');
    expect(byId.has('javascript.builtins.Error.serializable_object')).toBe(false);
  });

  it('excludes unclassifiable members with a warning', () => {
    expect(byId.has('javascript.builtins.Error.mystery')).toBe(false);
    expect(warnings.some((w) => w.includes('javascript.builtins.Error.mystery'))).toBe(true);
  });

  it('includes non-builtin JavaScript entries as syntax', () => {
    expect(get('javascript.operators.optional_chaining').kind).toBe('syntax');
  });

  it('includes top-level Web APIs, static members and singleton interface members only', () => {
    expect(get('api.structuredClone')).toMatchObject({ kind: 'web-api', name: 'structuredClone' });
    expect(get('api.URL')).toMatchObject({ kind: 'web-api', name: 'URL' });
    expect(get('api.URL.canParse_static')).toMatchObject({ kind: 'web-api', owner: 'URL', member: 'canParse', static: true, name: 'URL.canParse' });
    expect(get('api.Navigator.share')).toMatchObject({ kind: 'web-api', owner: 'Navigator', member: 'share', static: false });
    expect(byId.has('api.URL.href')).toBe(false);
  });
});

describe('buildFeatures: Baseline', () => {
  it('uses the per-key Baseline status from web-features', () => {
    expect(get('javascript.builtins.Array.toSorted').baseline).toEqual({ status: 'low', since: '2023-07-04', webFeatureId: 'array-by-copy' });
  });

  it('marks keys without web-features data as not Baseline', () => {
    expect(get('javascript.builtins.Array.from').baseline).toEqual({ status: false });
  });
});

describe('buildFeatures: output', () => {
  it('is sorted by feature id', () => {
    const ids = features.map((f) => f.id);
    expect(ids).toEqual([...ids].sort());
  });
});

describe('CSS entries (spec 006 research R2)', () => {
  const c = (url?: string) => ({ __compat: { ...(url ? { mdn_url: url } : {}), support: { safari: { version_added: '16' } } } });
  const V = 'https://developer.mozilla.org/docs/Web/CSS/Reference/Values';
  const { features } = buildFeatures({
    bcd: {
      __meta: { version: '0.0.0-test' },
      javascript: {},
      api: {},
      css: {
        properties: { display: { ...c(), grid: c(), is_animatable: c() }, '-webkit-box-flex': c(), 'custom-property': c() },
        selectors: { has: c('https://x/Selectors/:has'), backdrop: c('https://x/Selectors/::backdrop'), nesting: c('https://x/Nesting_selector'), class: c('https://x/Class_selectors'), '-moz-focusring': c('https://x/:-moz-focusring') },
        'at-rules': { container: c(), '-moz-document': c(), media: { ...c(), 'prefers-color-scheme': c(), range_syntax: c(), media_features: c() }, supports: { ...c(), selector: c() } },
        types: { color: { ...c(`${V}/color_value`), 'color-mix': c(`${V}/color_value/color-mix`) }, clamp: c(`${V}/clamp`), length: { ...c(`${V}/length`), lh: c(), viewport_percentage_units_dynamic: c(), Q: c() } },
      },
    },
    webFeatures: { features: {} },
  });
  const names = Object.fromEntries(features.filter((f) => f.kind === 'css').map((f) => [f.id, f.name]));

  it('generates the entries a construct maps to, named as written in CSS, and only those', () => {
    expect(names).toEqual({
      'css.properties.display': 'display',
      'css.properties.display.grid': 'display: grid',
      'css.properties.custom-property': 'custom properties (--*)',
      'css.selectors.has': ':has',
      'css.selectors.backdrop': '::backdrop',
      'css.selectors.nesting': 'CSS nesting',
      'css.at-rules.container': '@container',
      'css.at-rules.media': '@media',
      'css.at-rules.media.prefers-color-scheme': '@media (prefers-color-scheme)',
      'css.at-rules.media.range_syntax': '@media range syntax',
      'css.at-rules.supports': '@supports',
      'css.at-rules.supports.selector': '@supports selector()',
      'css.types.color.color-mix': 'color-mix()',
      'css.types.clamp': 'clamp()',
      'css.types.length': 'length()',
      'css.types.length.lh': 'lh unit',
      'css.types.length.viewport_percentage_units_dynamic': 'dynamic viewport units (dvh, dvw…)',
    });
    expect(features.find((f) => f.id === 'css.selectors.has')?.support.safari).toBe('16');
  });
});

describe('HTML entries (spec 007 research R2)', () => {
  const c = () => ({ __compat: { support: { safari: { version_added: '15.4' } } } });
  const { features } = buildFeatures({
    bcd: {
      __meta: { version: '0.0.0-test' },
      javascript: {},
      api: {},
      html: {
        elements: {
          dialog: { ...c(), open: c(), closedby: c() },
          input: { ...c(), type_date: c(), popovertarget: c() },
          script: { ...c(), type: { ...c(), module: c(), importmap: c() } },
          img: { ...c(), aspect_ratio_computed_from_attributes: c(), loading: c() },
        },
        global_attributes: { popover: { ...c(), hint: c() }, inert: c(), data_attributes: c() },
      },
    },
    webFeatures: { features: {} },
  });
  const names = Object.fromEntries(features.filter((f) => f.kind === 'html').map((f) => [f.id, f.name]));

  it('generates elements, attributes and attribute values, named as written in HTML, and only those', () => {
    expect(names).toEqual({
      'html.elements.dialog': '<dialog>',
      'html.elements.dialog.open': '<dialog open>',
      'html.elements.dialog.closedby': '<dialog closedby>',
      'html.elements.input': '<input>',
      'html.elements.input.type_date': '<input type="date">',
      'html.elements.input.popovertarget': '<input popovertarget>',
      'html.elements.script': '<script>',
      'html.elements.script.type': '<script type>',
      'html.elements.script.type.module': '<script type="module">',
      'html.elements.script.type.importmap': '<script type="importmap">',
      'html.elements.img': '<img>',
      'html.elements.img.loading': '<img loading>',
      'html.global_attributes.popover': 'popover attribute',
      'html.global_attributes.popover.hint': 'popover="hint"',
      'html.global_attributes.inert': 'inert attribute',
    });
    expect(features.find((f) => f.id === 'html.elements.dialog')?.support.safari).toBe('15.4');
  });
});
