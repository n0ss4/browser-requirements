# Contract: browser-side check and pre-app script

## `browser-requirements/browser`

```ts
import { checkBrowser, type GuardData, type CheckResult } from 'browser-requirements/browser';
import requirements from './browser-requirements.json' with { type: 'json' };

const result: CheckResult = checkBrowser(requirements, {
  onUnsupported(result) { /* team's analytics, optional */ },
});
if (!result.supported) showUnsupported(result.needs, result.missing);
```

```ts
function checkBrowser(data: GuardData, options?: CheckOptions): CheckResult;

interface CheckOptions {
  /** Defaults to navigator.userAgent (and navigator.userAgentData when present). For tests. */
  userAgent?: string;
  /** Object probes are resolved from. Defaults to the global object. For tests. */
  global?: object;
  /** Called once, synchronously, when the result is unsupported. Errors it throws are swallowed. */
  onUnsupported?: (result: CheckResult) => void;
}
```

- Throws `TypeError` when `data.schemaVersion` has a major other than 1 (never guesses).
- Pure apart from reading `navigator` and the probes, and calling `onUnsupported`: it changes no page,
  global or network state (FR-008).
- `GuardData` and `CheckResult`: see [data-model.md](../data-model.md). `GuardData` is typed loosely
  enough (strings, not literal unions) that a JSON import type-checks without casts.
- No runtime dependencies; ES5 syntax and built-ins only (research R1, R8).

## Pre-app script (`guard --write --script public/browser-guard.js`)

```html
<head>
  <script src="/browser-guard.js"></script>  <!-- before the app's scripts -->
  <style>.browser-unsupported #app { display: none }</style>
</head>
<body>
  <div data-browser-unsupported hidden>
    This app needs Safari <span data-browser-needs="safari"></span> or newer
    (you need version <span data-browser-needs></span> of your browser).
  </div>
  <div id="app"></div>
</body>
```

Behaviour (research R7):

1. Sets `browser-supported` or `browser-unsupported` on `<html>` immediately.
2. When the DOM is ready and the browser is unsupported: removes `hidden` from every
   `[data-browser-unsupported]`, fills every `[data-browser-needs]`.
3. If `window.browserRequirementsUnsupported` is a function, calls it once with the result.
4. Changes nothing else; shows no text of its own; parses in ES5 engines; never throws to the page.
