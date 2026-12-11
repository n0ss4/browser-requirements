/**
 * `browser-requirements/browser`: the runtime guard's in-app check (spec 003, contracts/browser.md).
 * No dependencies, ES5 only, safe to import in any app.
 */
export { checkBrowser } from './core.js';
export type { CheckOptions, CheckResult, GuardData, Method } from './core.js';
