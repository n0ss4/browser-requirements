# Telling users their browser is too old

Static analysis tells *you* which browsers your app needs. Users on older browsers still get a blank or
broken page: the bundle fails to parse, or a missing built-in throws halfway through start-up, and nothing
explains why. The runtime guard lets you show **your own** "please update your browser" message instead,
using the minimums this tool already computes.

The tool never adds anything to your app, your pages or your build. It gives you a check and the data it
needs; you decide where the check runs and what users see.

There are two situations, and each needs the check in a different place:

| The browser… | Where the check runs | What you get |
| --- | --- | --- |
| runs your bundle but lacks a feature (a built-in or Web API) | **inside the app**, at start-up | `checkBrowser()`, so you can render your own component |
| can't even parse your bundle (modern syntax) | **before the app**, in a tiny ES5 script | your hidden markup is revealed, and `<html>` gets a class |

Use one or both.

## 1. Generate the data

```bash
npx browser-requirements guard dist --kind output --write
```

This writes `browser-requirements.json`: for each browser, the minimum version and the features that set
it, plus how to test each feature in a browser. Commit it. Analyse your build output (`--kind output`) when
you can, so dependencies count; `guard src --write` works too.

Keep it current in CI, like a lockfile:

```bash
npx browser-requirements guard dist --kind output --check   # exit 1 when it is out of date
```

Or let your build do it, with the [plugin](integrations.md) option `guard: 'write'` (locally) or
`guard: 'check'` (in CI). The files come from the finished build, so a build with `'write'` ships the
previous version: commit what it writes, and deploy only builds that pass `'check'`. See the
[CLI reference](cli.md#guard) for every option.

## 2. Inside the app

```ts
import { checkBrowser } from 'browser-requirements/browser';
import requirements from './browser-requirements.json' with { type: 'json' };

const result = checkBrowser(requirements);
if (!result.supported) {
  renderUnsupported(result); // your component
} else {
  renderApp();
}
```

`browser-requirements/browser` has no dependencies, is typed, and is written in ES5 with ES5 built-ins
only, so it never raises your app's minimums. The JSON import needs no cast and no generated code.

A React example:

```tsx
import { checkBrowser } from 'browser-requirements/browser';
import requirements from '../browser-requirements.json' with { type: 'json' };

const browser = checkBrowser(requirements);

export function Root() {
  if (!browser.supported) return <UpdateYourBrowser needs={browser.needs} missing={browser.missing} />;
  return <App />;
}
```

### The result

```ts
{
  supported: false,
  browser: { id: 'safari', version: '15.4' },   // null when not recognized
  needs: '16',                                  // this browser's minimum; null when unknown
  missing: [],                                  // features whose test failed
  untested: [],                                 // limiting features that can't be tested in a page
  decidedBy: ['identification'],                // or 'features', or both
}
```

The check uses two methods, and the browser is unsupported when either says so:

- **Identification**: the browser and version from its user agent, compared with the minimums.
- **Features**: each JavaScript built-in that sets a minimum is tested (`'toSorted' in Array.prototype`),
  when that can be done reliably. Web APIs are not tested: many exist only in workers or on https pages,
  so a test could fail in a browser that has them. Identification decides for those.

`decidedBy` tells you which one decided, so a wrongly identified browser can be told apart from a feature
that is really missing.

## 3. Before the app

Some browsers stop at the first modern syntax in your bundle, so nothing in it runs. For those, generate a
small script with the data embedded, into the folder your build serves as is (`public/` in Vite, Next.js,
Create React App…):

```bash
npx browser-requirements guard dist --kind output --write --script public/browser-guard.js
```

Load it before your app, and write your message in the page, hidden and marked:

```html
<head>
  <script src="/browser-guard.js"></script>
  <style>
    [data-browser-unsupported] { display: none }             /* for engines without `hidden` */
    .browser-unsupported [data-browser-unsupported] { display: block }
    .browser-unsupported #app { display: none }
  </style>
</head>
<body>
  <div data-browser-unsupported hidden>
    This app needs Safari <span data-browser-needs="safari">16</span> or newer.
    Please update your browser (you need version <span data-browser-needs></span>).
  </div>
  <div id="app"></div>
  <script type="module" src="/src/main.ts"></script>
</body>
```

What the script does, and nothing else:

1. Adds `browser-supported` or `browser-unsupported` to `<html>` straight away, so your CSS applies before
   the first paint.
2. When the browser is unsupported and the page is ready: removes `hidden` from every element with
   `data-browser-unsupported`, and fills every `data-browser-needs="<browser>"` with that browser's minimum
   (`data-browser-needs` with no value: the current browser's). Text you put there stays when the version is
   unknown.
3. Shows no text of its own. With no marked elements, it only sets the class.

The script parses in ES5 browsers, never throws to the page and makes no requests. Its code is about 2 KB
gzipped, plus a few hundred bytes of data. Add it to the same `--check` as the data (or set `guard.script` in
the [config file](configuration.md#runtime-guard-files)), so it never goes stale; upgrading this package
also asks for a rewrite.

## Knowing how often it fires

Nothing is ever sent anywhere by the guard. To count unsupported visits in your own analytics, pass a
callback:

```ts
checkBrowser(requirements, {
  onUnsupported: (result) => analytics.track('browser-unsupported', result),
});
```

For the script, define a function before it loads:

```html
<script>
  window.browserRequirementsUnsupported = function (result) { /* your analytics */ };
</script>
<script src="/browser-guard.js"></script>
```

Either is called once per page load, only when the browser is unsupported. An error inside it never breaks
the page.

## Limits

- **Scripts disabled**: neither part runs. Put the same message in a `<noscript>` element.
- **Unrecognized browsers** are never blocked by identification; only a failed feature test can mark them
  unsupported. A browser you didn't list in `browsers` is treated the same way.
- **Syntax can only be caught before the app.** If your app is running, its syntax already parsed, so the
  in-app check tests built-ins and APIs only. Syntax features are listed in `untested`.
- **Not every feature can be tested.** Web APIs, syntax, behaviour changes and properties that only exist
  on instances have no test (they are listed in `untested`); identification alone decides for them. An
  unrecognized browser that lacks only one of those is let through.
- **User agents can lie, or be frozen.** iOS reports `18_6` as its version from iOS 26 on; when that
  frozen value is below the minimum, identification says nothing rather than block a phone that may be
  current. Feature tests still apply.
- **Internet Explorer** is not in the data. It is treated as unsupported when your app needs Chromium Edge
  (Edge 79 or later); otherwise the feature tests decide.
