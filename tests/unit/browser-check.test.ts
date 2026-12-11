import { describe, it, expect, vi } from 'vitest';
import { checkBrowser, compareVersions, identify, probe, type GuardData } from '../../src/browser/core.js';

describe('compareVersions', () => {
  it.each([
    ['15.4', '16', -1],
    ['16', '16.0', 0],
    ['10', '9', 1],
    ['21.0', '21', 0],
    ['18.17763', '18', 1],
    ['120.0.6099.43', '110', 1],
  ])('%s vs %s → %i', (a, b, expected) => {
    expect(Math.sign(compareVersions(a, b))).toBe(expected);
  });
});

// Real user-agent strings (research R5).
const UA = {
  edge: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36 Edg/120.0.2210.91',
  edgeLegacy: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/70.0.3538.102 Safari/537.36 Edge/18.17763',
  opera: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/119.0.0.0 Safari/537.36 OPR/105.0.0.0',
  samsung: 'Mozilla/5.0 (Linux; Android 13; SM-S918B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/23.0 Chrome/115.0.0.0 Mobile Safari/537.36',
  webview: 'Mozilla/5.0 (Linux; Android 13; Pixel 7; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/120.0.6099.43 Mobile Safari/537.36',
  androidBrowser: 'Mozilla/5.0 (Linux; U; Android 4.3; en-us; SCH-I535 Build/JSS15J) AppleWebKit/534.30 (KHTML, like Gecko) Version/4.0 Mobile Safari/534.30',
  chrome: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
  chromeAndroid: 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36',
  firefox: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:121.0) Gecko/20100101 Firefox/121.0',
  firefoxAndroid: 'Mozilla/5.0 (Android 14; Mobile; rv:121.0) Gecko/121.0 Firefox/121.0',
  safari: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/15.4 Safari/605.1.15',
  safariIos: 'Mozilla/5.0 (iPhone; CPU iPhone OS 16_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.4 Mobile/15E148 Safari/604.1',
  safariIos26: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1',
  chromeIos: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/120.0.6099.119 Mobile/15E148 Safari/604.1',
  chromeIosFrozen: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/140.0.7339.122 Mobile/15E148 Safari/604.1',
  firefoxIos: 'Mozilla/5.0 (iPhone; CPU iPhone OS 15_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) FxiOS/120.0 Mobile/15E148 Safari/605.1.15',
  operaAndroid: 'Mozilla/5.0 (Linux; Android 10; VOG-L29) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/119.0.0.0 Mobile Safari/537.36 OPR/79.0.4195.76764',
  ie11: 'Mozilla/5.0 (Windows NT 10.0; Trident/7.0; rv:11.0) like Gecko',
};

describe('identify (research R5)', () => {
  it.each([
    ['edge', 'edge', '120.0.2210.91'],
    ['edgeLegacy', 'edge', '18.17763'],
    ['opera', 'opera', '105.0.0.0'],
    ['samsung', 'samsunginternet_android', '23.0'],
    ['webview', 'webview_android', '120.0.6099.43'],
    ['androidBrowser', 'webview_android', '4.3'],
    ['chrome', 'chrome', '120.0.0.0'],
    ['chromeAndroid', 'chrome_android', '120.0.0.0'],
    ['firefox', 'firefox', '121.0'],
    ['firefoxAndroid', 'firefox_android', '121.0'],
    ['safari', 'safari', '15.4'],
    ['safariIos', 'safari_ios', '16.4'],
    ['safariIos26', 'safari_ios', '26.0'],
    ['chromeIos', 'safari_ios', '17.2'],
    ['firefoxIos', 'safari_ios', '15.6'],
    ['operaAndroid', 'opera_android', '79.0.4195.76764'],
  ] as const)('%s → %s %s', (name, id, version) => {
    expect(identify(UA[name])).toEqual({ id, version, frozen: false });
  });

  it('flags the iOS version frozen by user-agent reduction', () => {
    expect(identify(UA.chromeIosFrozen)).toEqual({ id: 'safari_ios', version: '18.6', frozen: true });
  });

  it('returns null for browsers it does not recognize', () => {
    expect(identify('curl/8.4.0')).toBeNull();
    expect(identify('')).toBeNull();
  });

  it('recognizes Internet Explorer, which the data never lists', () => {
    expect(identify(UA.ie11)).toEqual({ id: 'ie', version: '11.0', frozen: false });
    expect(identify('Mozilla/4.0 (compatible; MSIE 8.0; Windows NT 6.1; Trident/4.0)')).toEqual({ id: 'ie', version: '8.0', frozen: false });
  });

  it('prefers userAgentData brands when present', () => {
    const brands = [{ brand: 'Not_A Brand', version: '8' }, { brand: 'Chromium', version: '120' }, { brand: 'Microsoft Edge', version: '120' }];
    expect(identify(UA.chrome, { brands, mobile: false })).toEqual({ id: 'edge', version: '120', frozen: false });
    expect(identify(UA.chromeAndroid, { brands: [{ brand: 'Google Chrome', version: '121' }], mobile: true })).toEqual({ id: 'chrome_android', version: '121', frozen: false });
    expect(identify(UA.chrome, { brands: [], mobile: false })).toEqual({ id: 'chrome', version: '120.0.0.0', frozen: false });
  });
});

describe('probe', () => {
  const global = { Array: { prototype: { at: 1 } }, Object: { groupBy() {} }, nothing: null };

  it('finds a property path with `in`', () => {
    expect(probe(global, ['Array', 'prototype', 'at'])).toBe(true);
    expect(probe(global, ['Object', 'groupBy'])).toBe(true);
  });

  it('is false when any link is missing or not an object', () => {
    expect(probe(global, ['Array', 'prototype', 'toSorted'])).toBe(false);
    expect(probe(global, ['Map', 'groupBy'])).toBe(false);
    expect(probe(global, ['nothing', 'x'])).toBe(false);
  });

  it('never reads the last link, so prototype getters do not throw', () => {
    const proto = {};
    Object.defineProperty(proto, 'byteLength', { get() { throw new TypeError('illegal invocation'); } });
    expect(probe({ ArrayBuffer: { prototype: proto } }, ['ArrayBuffer', 'prototype', 'byteLength'])).toBe(true);
  });

  it('works against the real global object', () => {
    expect(probe(globalThis, ['Array', 'prototype', 'toSorted'])).toBe(true);
    expect(probe(globalThis, ['Array', 'prototype', 'notAMethod'])).toBe(false);
  });
});

const TO_SORTED = 'javascript.builtins.Array.toSorted';
const PRIVATE_FIELDS = 'javascript.classes.private_class_fields';

/** Data shaped like the tests/fixtures/guard file, plus a syntax feature and the special minimums. */
const DATA: GuardData = {
  schemaVersion: '1.0.0',
  generator: { name: 'browser-requirements', version: '0.0.0' },
  analyzed: 'source',
  datasets: { 'browser-compat-data': '8.1.12' },
  browsers: {
    chrome: { minimum: '110', limitedBy: [TO_SORTED] },
    firefox: { minimum: '115', limitedBy: [TO_SORTED] },
    safari: { minimum: '16', limitedBy: [TO_SORTED, PRIVATE_FIELDS] },
    safari_ios: { minimum: '26', limitedBy: [TO_SORTED] },
    opera: { minimum: 'not-supported', limitedBy: [TO_SORTED] },
    edge: { minimum: null, limitedBy: [] },
    samsunginternet_android: { minimum: 'unknown', limitedBy: [] },
  },
  features: {
    [PRIVATE_FIELDS]: { kind: 'syntax' },
    [TO_SORTED]: { kind: 'builtin', probe: ['Array', 'prototype', 'toSorted'] },
  },
};

const MODERN = { Array: { prototype: { toSorted() {} } } };
const OLD = { Array: { prototype: {} } };

describe('checkBrowser (research R6)', () => {
  it('supports a current browser with every probe present', () => {
    expect(checkBrowser(DATA, { userAgent: UA.chrome, global: MODERN })).toEqual({
      supported: true,
      browser: { id: 'chrome', version: '120.0.0.0' },
      needs: '110',
      missing: [],
      untested: [PRIVATE_FIELDS],
      decidedBy: ['identification', 'features'],
    });
  });

  it('a missing probe makes the browser unsupported, decided by features', () => {
    const result = checkBrowser(DATA, { userAgent: UA.chrome, global: OLD });
    expect(result).toMatchObject({ supported: false, missing: [TO_SORTED], decidedBy: ['features'] });
  });

  it('a version below the minimum makes it unsupported, decided by identification', () => {
    const result = checkBrowser(DATA, { userAgent: UA.safari, global: MODERN });
    expect(result).toMatchObject({ supported: false, browser: { id: 'safari', version: '15.4' }, needs: '16', missing: [], decidedBy: ['identification'] });
    expect(checkBrowser(DATA, { userAgent: UA.safari, global: OLD }).decidedBy).toEqual(['identification', 'features']);
  });

  it('a browser the data marks not-supported is unsupported at any version', () => {
    expect(checkBrowser(DATA, { userAgent: UA.opera, global: MODERN })).toMatchObject({ supported: false, needs: 'not-supported', decidedBy: ['identification'] });
  });

  it('a minimum of null or "unknown" never makes identification say unsupported', () => {
    expect(checkBrowser(DATA, { userAgent: UA.edgeLegacy, global: MODERN })).toMatchObject({ supported: true, needs: null });
    expect(checkBrowser(DATA, { userAgent: UA.samsung, global: MODERN })).toMatchObject({ supported: true, needs: null, decidedBy: ['features'] });
  });

  it('an unrecognized browser is decided by features alone', () => {
    expect(checkBrowser(DATA, { userAgent: 'curl/8.4.0', global: MODERN })).toMatchObject({ supported: true, browser: null, needs: null, decidedBy: ['features'] });
    expect(checkBrowser(DATA, { userAgent: 'curl/8.4.0', global: OLD })).toMatchObject({ supported: false, browser: null, decidedBy: ['features'] });
  });

  it('a frozen iOS version below the minimum is inconclusive, not unsupported', () => {
    expect(checkBrowser(DATA, { userAgent: UA.chromeIosFrozen, global: MODERN })).toMatchObject({ supported: true, needs: '26', decidedBy: ['features'] });
    expect(checkBrowser(DATA, { userAgent: UA.chromeIos, global: MODERN })).toMatchObject({ supported: false, decidedBy: ['identification'] });
  });

  it('a browser the data does not list is supported by identification', () => {
    expect(checkBrowser(DATA, { userAgent: UA.webview, global: MODERN })).toMatchObject({ supported: true, browser: { id: 'webview_android' }, needs: null, decidedBy: ['identification', 'features'] });
  });

  it('Internet Explorer is unsupported when the app needs Chromium Edge, inconclusive otherwise', () => {
    const needsChromiumEdge = { ...DATA, browsers: { ...DATA.browsers, edge: { minimum: '110', limitedBy: [TO_SORTED] } } };
    expect(checkBrowser(needsChromiumEdge, { userAgent: UA.ie11, global: MODERN })).toMatchObject({ supported: false, browser: { id: 'ie' }, needs: 'not-supported', decidedBy: ['identification'] });
    const legacyEdge = { ...DATA, browsers: { ...DATA.browsers, edge: { minimum: '18', limitedBy: [TO_SORTED] } } };
    expect(checkBrowser(legacyEdge, { userAgent: UA.ie11, global: MODERN })).toMatchObject({ supported: true, needs: null, decidedBy: ['features'] });
    expect(checkBrowser(legacyEdge, { userAgent: UA.ie11, global: OLD })).toMatchObject({ supported: false, decidedBy: ['features'] });
  });

  it('calls onUnsupported once, only when unsupported, and swallows its errors', () => {
    const onUnsupported = vi.fn(() => {
      throw new Error('analytics down');
    });
    const result = checkBrowser(DATA, { userAgent: UA.safari, global: MODERN, onUnsupported });
    expect(onUnsupported).toHaveBeenCalledTimes(1);
    expect(onUnsupported).toHaveBeenCalledWith(result);
    checkBrowser(DATA, { userAgent: UA.chrome, global: MODERN, onUnsupported });
    expect(onUnsupported).toHaveBeenCalledTimes(1);
  });

  it('refuses a data format it does not understand', () => {
    expect(() => checkBrowser({ ...DATA, schemaVersion: '2.0.0' }, { userAgent: UA.chrome })).toThrow(TypeError);
    expect(() => checkBrowser({} as GuardData, { userAgent: UA.chrome })).toThrow(TypeError);
  });

  it('changes nothing: data, global and navigator are left as they were (FR-008)', () => {
    const before = JSON.stringify(DATA);
    const global = { Array: { prototype: { toSorted() {} } } };
    const keys = Object.keys(global);
    const userAgent = globalThis.navigator?.userAgent;
    checkBrowser(DATA, { userAgent: UA.safari, global });
    expect(JSON.stringify(DATA)).toBe(before);
    expect(Object.keys(global)).toEqual(keys);
    expect(globalThis.navigator?.userAgent).toBe(userAgent);
  });

  it('defaults to the real navigator and global object', () => {
    // Node's user agent is not a browser: features decide, and Node has toSorted.
    expect(checkBrowser(DATA)).toMatchObject({ supported: true, browser: null, decidedBy: ['features'] });
  });
});

describe('nothing is sent anywhere (spec 003 FR-013, US4)', () => {
  it('the check never touches the network, with or without a callback', () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    const beacon = vi.fn();
    const global = { ...MODERN, fetch: vi.fn(), XMLHttpRequest: vi.fn(), navigator: { sendBeacon: beacon } };
    const received: unknown[] = [];
    checkBrowser(DATA, { userAgent: UA.safari, global });
    checkBrowser(DATA, { userAgent: UA.safari, global, onUnsupported: (r) => received.push(r) });
    checkBrowser(DATA, { userAgent: UA.chrome, global, onUnsupported: (r) => received.push(r) });
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(global.fetch).not.toHaveBeenCalled();
    expect(global.XMLHttpRequest).not.toHaveBeenCalled();
    expect(beacon).not.toHaveBeenCalled();
    expect(received).toHaveLength(1);
    expect(received[0]).toMatchObject({ browser: { id: 'safari', version: '15.4' }, needs: '16', missing: [] });
    fetchSpy.mockRestore();
  });
});

describe('ES3 engines (IE8)', () => {
  it('checkBrowser runs without Object.keys', () => {
    const keys = Object.keys;
    let result: unknown;
    (Object as { keys?: unknown }).keys = undefined;
    try {
      result = checkBrowser(DATA, { userAgent: 'Mozilla/4.0 (compatible; MSIE 8.0; Windows NT 6.1; Trident/4.0)', global: OLD });
    } finally {
      Object.keys = keys; // before asserting: the matchers use it
    }
    expect(result).toMatchObject({ supported: false, browser: { id: 'ie', version: '8.0' }, missing: [TO_SORTED], untested: [PRIVATE_FIELDS] });
  });
});
