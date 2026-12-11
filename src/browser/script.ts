/*
 * The runtime guard's pre-app script (spec 003 US3, research R7). Bundled by scripts/build-guard-script.ts
 * into an ES5 IIFE template; `guardScript(data)` puts the project's data where the placeholder is. It runs
 * before the app, in browsers that may not parse the app at all, so it is ES5 only (see core.ts) and
 * touches only what research R7 lists: the class on <html>, the marked elements, the team's hook.
 */
import { checkBrowser, type CheckResult, type GuardData } from './core.js';

declare var __BROWSER_REQUIREMENTS_DATA__: GuardData;
declare var document: any;
declare var window: any;

var DATA: GuardData = __BROWSER_REQUIREMENTS_DATA__;

function addClass(element: any, name: string): void {
  element.className = element.className ? element.className + ' ' + name : name;
}

function setText(element: any, text: string): void {
  if ('textContent' in element) element.textContent = text;
  else element.innerText = text;
}

/** The version a `data-browser-needs` placeholder shows; null keeps the team's own text. */
function needed(browser: string, result: CheckResult): string | null {
  var minimum = browser === '' ? result.needs : Object.prototype.hasOwnProperty.call(DATA.browsers, browser) ? (DATA.browsers[browser] as { minimum: string | null }).minimum : null;
  return minimum && minimum !== 'not-supported' && minimum !== 'unknown' ? minimum : null;
}

function reveal(result: CheckResult): void {
  var elements = document.getElementsByTagName('*');
  for (var i = 0; i < elements.length; i++) {
    var element = elements[i];
    if (element.getAttribute('data-browser-unsupported') !== null) element.removeAttribute('hidden');
    var browser = element.getAttribute('data-browser-needs');
    if (browser !== null) {
      var text = needed(browser, result);
      if (text) setText(element, text);
    }
  }
}

function whenReady(callback: () => void): void {
  var done = false;
  function once() {
    if (done) return;
    done = true;
    try {
      callback();
    } catch (e) {
      // Never break the page.
    }
  }
  if (document.readyState !== 'loading') once();
  else if (document.addEventListener) document.addEventListener('DOMContentLoaded', once, false);
  else if (document.attachEvent) {
    document.attachEvent('onreadystatechange', function () {
      if (document.readyState === 'complete') once();
    });
  }
}

function hook(result: CheckResult): void {
  if (typeof window !== 'undefined' && typeof window.browserRequirementsUnsupported === 'function') window.browserRequirementsUnsupported(result);
}

try {
  var result = checkBrowser(DATA, { onUnsupported: hook });
  addClass(document.documentElement, result.supported ? 'browser-supported' : 'browser-unsupported');
  if (!result.supported) {
    whenReady(function () {
      reveal(result);
    });
  }
} catch (e) {
  // A guard that fails must leave the page as it was.
}
