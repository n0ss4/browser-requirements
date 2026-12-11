// @vitest-environment happy-dom
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { parse } from 'acorn';
import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest';
import { guardScript } from '../../src/output/guard-script.js';
import type { GuardData } from '../../src/model/types.js';
import { FIXTURES } from '../helpers.js';

// The DOM comes from happy-dom at run time; the project's TypeScript config has no DOM types.
const { document, window } = globalThis as unknown as { document: any; window: any };

const DATA = JSON.parse(fs.readFileSync(path.join(FIXTURES, 'guard', 'browser-requirements.json'), 'utf8')) as GuardData;
const SCRIPT = guardScript(DATA);

const OLD_SAFARI = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/15.4 Safari/605.1.15';
const CHROME = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';

const PAGE = `
  <div id="message" data-browser-unsupported hidden>
    This app needs Safari <span id="safari" data-browser-needs="safari">a recent version</span> or newer
    (you need version <span id="current" data-browser-needs></span>).
  </div>
  <div id="app"></div>`;

function setUserAgent(value: string): void {
  Object.defineProperty(window.navigator, 'userAgent', { value, configurable: true });
}

/** Runs the script as a classic <script> would: in the page's global scope. */
const runScript = () => new Function(SCRIPT)();

const byId = (id: string) => document.getElementById(id)!;

beforeEach(() => {
  document.documentElement.className = '';
  document.body.innerHTML = PAGE;
  delete window.browserRequirementsUnsupported;
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('pre-app script (spec 003 US3, research R7)', () => {
  it('parses as ES5', () => {
    expect(() => parse(SCRIPT, { ecmaVersion: 5 })).not.toThrow();
  });

  it('its code is at most 2 KB gzipped, and the fixture data adds under 0.5 KB (SC-004)', () => {
    const template = fs.readFileSync(path.join(import.meta.dirname, '..', '..', 'dist', 'browser', 'guard-script.template.js'));
    expect(zlib.gzipSync(template).length).toBeLessThanOrEqual(2048);
    expect(zlib.gzipSync(SCRIPT).length - zlib.gzipSync(template).length).toBeLessThan(512);
  });

  it('in an old browser: marks <html>, reveals the message and fills in the versions', () => {
    setUserAgent(OLD_SAFARI);
    runScript();
    expect(document.documentElement.className).toBe('browser-unsupported');
    expect(byId('message').hasAttribute('hidden')).toBe(false);
    expect(byId('safari').textContent).toBe('16');
    expect(byId('current').textContent).toBe('16');
  });

  it('in a current browser: only marks <html> as supported', () => {
    setUserAgent(CHROME);
    const before = document.body.innerHTML;
    runScript();
    expect(document.documentElement.className).toBe('browser-supported');
    expect(document.body.innerHTML).toBe(before);
  });

  it('keeps classes the page already has', () => {
    setUserAgent(CHROME);
    document.documentElement.className = 'no-js';
    runScript();
    expect(document.documentElement.className).toBe('no-js browser-supported');
  });

  it('shows no text of its own when the page has no marked elements (FR-012)', () => {
    setUserAgent(OLD_SAFARI);
    document.body.innerHTML = '<div id="app"></div>';
    const before = document.body.innerHTML;
    runScript();
    expect(document.documentElement.className).toBe('browser-unsupported');
    expect(document.body.innerHTML).toBe(before);
  });

  it('waits for the DOM when loaded from <head>', () => {
    setUserAgent(OLD_SAFARI);
    vi.spyOn(document, 'readyState', 'get').mockReturnValue('loading');
    runScript();
    expect(document.documentElement.className).toBe('browser-unsupported');
    expect(byId('message').hasAttribute('hidden')).toBe(true);
    document.dispatchEvent(new Event('DOMContentLoaded'));
    expect(byId('message').hasAttribute('hidden')).toBe(false);
  });

  it('calls window.browserRequirementsUnsupported once, and its errors never reach the page', () => {
    setUserAgent(OLD_SAFARI);
    const hook = vi.fn((_result: unknown) => {
      throw new Error('analytics down');
    });
    window.browserRequirementsUnsupported = hook;
    expect(runScript).not.toThrow();
    expect(hook).toHaveBeenCalledTimes(1);
    expect(hook.mock.calls[0]![0]).toMatchObject({ supported: false, browser: { id: 'safari', version: '15.4' }, needs: '16' });
    setUserAgent(CHROME);
    runScript();
    expect(hook).toHaveBeenCalledTimes(1);
  });

  it('never throws to the page, even without a DOM to change', () => {
    setUserAgent(OLD_SAFARI);
    vi.spyOn(document, 'documentElement', 'get').mockReturnValue(null );
    expect(runScript).not.toThrow();
  });
});

describe('nothing is sent anywhere (spec 003 FR-013, US4)', () => {
  it('the script never touches the network, with or without the hook', () => {
    const fetchSpy = vi.spyOn(window, 'fetch');
    const open = vi.spyOn(window.XMLHttpRequest.prototype, 'open');
    const beacon = vi.fn();
    Object.defineProperty(window.navigator, 'sendBeacon', { value: beacon, configurable: true });
    setUserAgent(OLD_SAFARI);
    runScript();
    window.browserRequirementsUnsupported = () => {};
    runScript();
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(open).not.toHaveBeenCalled();
    expect(beacon).not.toHaveBeenCalled();
  });
});

describe('guardScript', () => {
  it('embeds the data safely inside a script element', () => {
    const tricky = { ...DATA, generator: { name: 'browser-requirements', version: `</script><b>${String.fromCharCode(0x2028)}` } };
    const text = guardScript(tricky);
    expect(text).not.toContain('</script>');
    expect(text).not.toContain(String.fromCharCode(0x2028));
    expect(() => parse(text, { ecmaVersion: 5 })).not.toThrow();
  });

  it('embeds only what the check reads', () => {
    expect(SCRIPT).not.toContain('"generator"');
    expect(SCRIPT).not.toContain('"limitedBy"');
    expect(SCRIPT).toContain('"probe":["Array","prototype","toSorted"]');
  });

  it('is deterministic', () => {
    expect(guardScript(DATA)).toBe(SCRIPT);
  });
});
