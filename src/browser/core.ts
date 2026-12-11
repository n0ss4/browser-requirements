/*
 * The runtime guard's decision core (spec 003, research R1, R5, R6). It runs in the browsers it exists to
 * catch, so it is written in ES5 only: `var`, `function`, no arrow functions, template literals, spread,
 * `let`/`const`, `for…of` or ES2015+ built-ins. Types are erased. Newer APIs are read behind an `in` check.
 * scripts/build-guard-script.ts bundles it with esbuild `target: 'es5'`, which fails on newer syntax.
 */

/** One brand of `navigator.userAgentData` (Chromium only). */
export interface Brand {
  brand: string;
  version: string;
}

export interface UserAgentData {
  brands?: Brand[];
  mobile?: boolean;
}

/** A browser identified from its user agent: a BCD browser id and the version it reports. */
export interface Identified {
  id: string;
  version: string;
  /** The version is a value frozen by user-agent reduction: a floor, not the real version. */
  frozen: boolean;
}

/** Compares dotted numeric versions: negative when a < b, 0 when equal ("16" = "16.0"), positive when a > b. */
export function compareVersions(a: string, b: string): number {
  var x = a.split('.');
  var y = b.split('.');
  var length = Math.max(x.length, y.length);
  for (var i = 0; i < length; i++) {
    var d = (parseInt(x[i] || '0', 10) || 0) - (parseInt(y[i] || '0', 10) || 0);
    if (d !== 0) return d;
  }
  return 0;
}

function version(userAgent: string, pattern: RegExp): string | null {
  var m = pattern.exec(userAgent);
  return m && m[1] ? m[1].replace(/_/g, '.') : null;
}

function found(id: string, v: string, frozen?: boolean): Identified {
  return { id: id, version: v, frozen: frozen === true };
}

/** Brands of userAgentData, most specific first: [brand, desktop id, mobile id]. */
var BRANDS: string[][] = [
  ['Microsoft Edge', 'edge', 'edge'],
  ['Opera', 'opera', 'opera_android'],
  ['Samsung Internet', 'samsunginternet_android', 'samsunginternet_android'],
  ['Android WebView', 'webview_android', 'webview_android'],
  ['Google Chrome', 'chrome', 'chrome_android'],
  ['Chromium', 'chrome', 'chrome_android'],
];

/** iOS reports this OS version in the user agent from iOS 26 on, whatever the real version (UA reduction). */
var FROZEN_IOS = '18.6';

function fromBrands(data: UserAgentData): Identified | null {
  var brands = data.brands;
  if (!brands || !brands.length) return null;
  for (var i = 0; i < BRANDS.length; i++) {
    var known = BRANDS[i] as string[];
    for (var j = 0; j < brands.length; j++) {
      var b = brands[j];
      if (b && b.brand === known[0] && b.version) return found((data.mobile ? known[2] : known[1]) as string, b.version);
    }
  }
  return null;
}

/**
 * The browser and version from a user-agent string (research R5), or null when it is not one of the
 * browsers the data describes. `userAgentData`, when present (Chromium), takes precedence.
 */
export function identify(userAgent: string, userAgentData?: UserAgentData | null): Identified | null {
  var branded = userAgentData ? fromBrands(userAgentData) : null;
  if (branded) return branded;
  var ua = userAgent || '';
  var v: string | null;

  // Every iOS browser is Safari's engine: the Safari version when given, else the OS version.
  if (/\b(?:iPhone|iPad|iPod)\b/.test(ua)) {
    v = version(ua, /\bVersion\/(\d+(?:\.\d+)*)/);
    if (v) return found('safari_ios', v);
    v = version(ua, /\bOS (\d+(?:_\d+)*)/);
    return v ? found('safari_ios', v, v === FROZEN_IOS) : null;
  }

  if (/\bAndroid\b/.test(ua)) {
    if ((v = version(ua, /\bOPR\/(\d+(?:\.\d+)*)/))) return found('opera_android', v);
    if ((v = version(ua, /\bSamsungBrowser\/(\d+(?:\.\d+)*)/))) return found('samsunginternet_android', v);
    if ((v = version(ua, /\bFirefox\/(\d+(?:\.\d+)*)/))) return found('firefox_android', v);
    if ((v = version(ua, /\bChrome\/(\d+(?:\.\d+)*)/))) return found(/; wv\)/.test(ua) ? 'webview_android' : 'chrome_android', v);
    // The pre-Chromium Android browser: BCD versions it by Android release.
    if (/\bVersion\/\d/.test(ua) && (v = version(ua, /\bAndroid (\d+(?:\.\d+)*)/))) return found('webview_android', v);
    return null;
  }

  if ((v = version(ua, /\bEdge?\/(\d+(?:\.\d+)*)/))) return found('edge', v);
  // Internet Explorer: not in the data, decided against Edge's minimum (see checkBrowser).
  if ((v = version(ua, /\bMSIE (\d+(?:\.\d+)*)/) || (/\bTrident\//.test(ua) ? version(ua, /\brv:(\d+(?:\.\d+)*)/) : null))) return found('ie', v);
  if ((v = version(ua, /\bOPR\/(\d+(?:\.\d+)*)/))) return found('opera', v);
  if ((v = version(ua, /\bFirefox\/(\d+(?:\.\d+)*)/))) return found('firefox', v);
  if ((v = version(ua, /\bChrome\/(\d+(?:\.\d+)*)/))) return found('chrome', v);
  if (/\bSafari\//.test(ua) && (v = version(ua, /\bVersion\/(\d+(?:\.\d+)*)/))) return found('safari', v);
  return null;
}

/**
 * Whether every link of a property path exists, starting at `global` (research R4). Uses `in` and never
 * reads the last link, so prototype getters are not invoked. An access that throws means the property
 * exists but is guarded (e.g. storage in a sandboxed frame): counted as present, never as missing.
 */
export function probe(global: unknown, path: string[]): boolean {
  var o: any = global;
  for (var i = 0; i < path.length; i++) {
    var type = typeof o;
    if (o === null || (type !== 'object' && type !== 'function')) return false;
    try {
      if (!((path[i] as string) in o)) return false;
      if (i < path.length - 1) o = o[path[i] as string];
    } catch (e) {
      return true;
    }
  }
  return true;
}

/** The data file the check reads, `browser-requirements.json` (schemas/guard-1.json). Loose enough that a JSON import type-checks. */
export interface GuardData {
  schemaVersion: string;
  generator?: { name: string; version: string };
  analyzed?: string;
  datasets?: Record<string, string>;
  browsers: Record<string, { minimum: string | null; limitedBy?: string[] }>;
  features: Record<string, { kind?: string; probe?: string[] }>;
}

export type Method = 'identification' | 'features';

export interface CheckResult {
  /** False when either method says unsupported. */
  supported: boolean;
  /** As identified from the user agent; null when not recognized. */
  browser: { id: string; version: string } | null;
  /** The current browser's minimum; null when unrecognized, not listed in the data or without a requirement. */
  needs: string | null;
  /** Limiting features whose probe failed. */
  missing: string[];
  /** Limiting features that cannot be tested in a running page (syntax, events…). */
  untested: string[];
  /** When unsupported, the methods that said so; when supported, the methods that ran. */
  decidedBy: Method[];
}

export interface CheckOptions {
  /** Defaults to navigator.userAgent (and navigator.userAgentData when present). For tests. */
  userAgent?: string;
  /** The object probes start from. Defaults to the global object. For tests. */
  global?: object;
  /** Called once, synchronously, when the result is unsupported. Errors it throws are swallowed. */
  onUnsupported?: (result: CheckResult) => void;
}

declare var self: object | undefined;
declare var window: object | undefined;

function globalObject(): object {
  if (typeof globalThis !== 'undefined') return globalThis;
  if (typeof self !== 'undefined' && self) return self;
  if (typeof window !== 'undefined' && window) return window;
  return {};
}

function hasOwn(object: object, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(object, key);
}

/**
 * Whether the current browser meets the requirements in `data` (spec 003 FR-005, FR-006, research R6):
 * by its identity against the minimums and by testing the limiting features. Reads `navigator` and the
 * probes; changes nothing (FR-008).
 */
export function checkBrowser(data: GuardData, options?: CheckOptions): CheckResult {
  var opts = options || {};
  var major = data && typeof data.schemaVersion === 'string' ? data.schemaVersion.split('.')[0] : null;
  if (major !== '1' || !data.browsers || !data.features) {
    throw new TypeError('browser-requirements: unsupported data, regenerate it');
  }

  var userAgent = opts.userAgent;
  var userAgentData: UserAgentData | null = null;
  if (userAgent === undefined) {
    var nav: any = typeof navigator !== 'undefined' ? navigator : null;
    userAgent = nav && typeof nav.userAgent === 'string' ? nav.userAgent : '';
    if (nav && 'userAgentData' in nav && nav.userAgentData) userAgentData = nav.userAgentData;
  }

  var result: CheckResult = { supported: true, browser: null, needs: null, missing: [], untested: [], decidedBy: [] };

  // Identification: 'unsupported', 'supported' or null (inconclusive).
  var byIdentity: string | null = null;
  var identified = identify(userAgent as string, userAgentData);
  if (identified) {
    result.browser = { id: identified.id, version: identified.version };
    if (hasOwn(data.browsers, identified.id)) {
      var minimum = (data.browsers[identified.id] as { minimum: string | null }).minimum;
      if (minimum === 'not-supported') {
        result.needs = minimum;
        byIdentity = 'unsupported';
      } else if (minimum === null || minimum === 'unknown') {
        byIdentity = minimum === null ? 'supported' : null;
      } else {
        result.needs = minimum;
        if (compareVersions(identified.version, minimum) >= 0) byIdentity = 'supported';
        else byIdentity = identified.frozen ? null : 'unsupported';
      }
    } else if (identified.id === 'ie') {
      // The data never lists Internet Explorer. An app that needs Chromium Edge (79+) certainly needs more
      // than IE11; below that, IE may or may not cope, so features decide.
      var edge = hasOwn(data.browsers, 'edge') ? (data.browsers.edge as { minimum: string | null }).minimum : null;
      if (edge === 'not-supported' || (edge !== null && edge !== 'unknown' && compareVersions(edge, '79') >= 0)) {
        result.needs = 'not-supported';
        byIdentity = 'unsupported';
      }
    } else {
      byIdentity = 'supported';
    }
  }

  // Features: every limiting feature with a probe.
  var probed = false;
  var global = opts.global || globalObject();
  // for…in, not Object.keys: ES3 engines (IE8) run this too.
  var ids: string[] = [];
  for (var key in data.features) if (hasOwn(data.features, key)) ids.push(key);
  ids.sort();
  for (var i = 0; i < ids.length; i++) {
    var id = ids[i] as string;
    var path = (data.features[id] as { probe?: string[] }).probe;
    if (!path || !path.length) {
      result.untested.push(id);
      continue;
    }
    probed = true;
    if (!probe(global, path)) result.missing.push(id);
  }

  if (byIdentity === 'unsupported' || result.missing.length > 0) {
    result.supported = false;
    if (byIdentity === 'unsupported') result.decidedBy.push('identification');
    if (result.missing.length > 0) result.decidedBy.push('features');
    if (typeof opts.onUnsupported === 'function') {
      try {
        opts.onUnsupported(result);
      } catch (e) {
        // The team's callback must never break the page.
      }
    }
  } else {
    if (byIdentity === 'supported') result.decidedBy.push('identification');
    if (probed) result.decidedBy.push('features');
  }
  return result;
}
