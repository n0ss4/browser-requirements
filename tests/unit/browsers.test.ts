import { describe, it, expect } from 'vitest';
import { BROWSER_NAMES, DATA_BROWSERS, DEFAULT_BROWSERS, fromBrowserslistName } from '../../src/data/browsers.js';

describe('browsers', () => {
  it('has the default list in report order', () => {
    expect(DEFAULT_BROWSERS).toEqual([
      'chrome', 'edge', 'firefox', 'safari', 'safari_ios',
      'samsunginternet_android', 'opera', 'chrome_android', 'firefox_android',
    ]);
  });

  it('stores data for every default browser plus target-only browsers', () => {
    for (const b of DEFAULT_BROWSERS) expect(DATA_BROWSERS).toContain(b);
    expect(DATA_BROWSERS).toContain('opera_android');
    expect(DATA_BROWSERS).toContain('webview_android');
  });

  it('has a display name for every data browser', () => {
    for (const b of DATA_BROWSERS) expect(BROWSER_NAMES[b]).toBeTruthy();
    expect(BROWSER_NAMES.safari_ios).toBe('Safari on iOS');
  });

  it('maps browserslist names to BCD ids', () => {
    expect(fromBrowserslistName('and_chr')).toBe('chrome_android');
    expect(fromBrowserslistName('and_ff')).toBe('firefox_android');
    expect(fromBrowserslistName('ios_saf')).toBe('safari_ios');
    expect(fromBrowserslistName('samsung')).toBe('samsunginternet_android');
    expect(fromBrowserslistName('op_mob')).toBe('opera_android');
    expect(fromBrowserslistName('android')).toBe('webview_android');
    expect(fromBrowserslistName('chrome')).toBe('chrome');
    expect(fromBrowserslistName('safari')).toBe('safari');
  });

  it('maps browsers without BCD data to null', () => {
    for (const name of ['op_mini', 'kaios', 'and_uc', 'and_qq']) expect(fromBrowserslistName(name)).toBeNull();
  });
});
