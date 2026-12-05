import type { BrowserId } from '../model/types.js';

/** Browsers shown in reports by default, in report order (spec US1, research R11). */
export const DEFAULT_BROWSERS: readonly BrowserId[] = [
  'chrome',
  'edge',
  'firefox',
  'safari',
  'safari_ios',
  'samsunginternet_android',
  'opera',
  'chrome_android',
  'firefox_android',
];

/** Browsers whose support data is stored: defaults plus browsers that only appear as targets. */
export const DATA_BROWSERS: readonly BrowserId[] = [...DEFAULT_BROWSERS, 'opera_android', 'webview_android'];

export const BROWSER_NAMES: Readonly<Record<BrowserId, string>> = {
  chrome: 'Chrome',
  edge: 'Edge',
  firefox: 'Firefox',
  safari: 'Safari',
  safari_ios: 'Safari on iOS',
  samsunginternet_android: 'Samsung Internet',
  opera: 'Opera',
  chrome_android: 'Chrome for Android',
  firefox_android: 'Firefox for Android',
  opera_android: 'Opera for Android',
  webview_android: 'Android WebView',
};

const BROWSERSLIST_TO_BCD: Readonly<Record<string, BrowserId | null>> = {
  chrome: 'chrome',
  edge: 'edge',
  firefox: 'firefox',
  safari: 'safari',
  opera: 'opera',
  and_chr: 'chrome_android',
  and_ff: 'firefox_android',
  ios_saf: 'safari_ios',
  samsung: 'samsunginternet_android',
  op_mob: 'opera_android',
  android: 'webview_android',
  op_mini: null,
  kaios: null,
  and_uc: null,
  and_qq: null,
};

/** Maps a browserslist browser name to a BCD browser id; null when BCD has no data for it. */
export function fromBrowserslistName(name: string): BrowserId | null {
  return BROWSERSLIST_TO_BCD[name] ?? null;
}
