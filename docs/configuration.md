# Configuration

Everything works without configuration. A config file is useful when you want the same browsers, targets
and exceptions for everyone on the team and in CI.

## The config file

Create `browser-requirements.config.json`:

```json
{
  "$schema": "./node_modules/browser-requirements/schemas/config-1.json",
  "browsers": ["chrome", "edge", "firefox", "safari", "safari_ios"],
  "targets": "> 0.5%, last 2 versions, not dead",
  "ignore": ["**/*.test.ts", "**/*.stories.tsx", "src/legacy/**"],
  "includePolyfilled": false,
  "suppressions": [
    {
      "feature": "api.structuredClone",
      "files": ["src/workers/**"],
      "reason": "workers only run in browsers we ship the modern bundle to"
    }
  ]
}
```

The `$schema` line gives you autocompletion and validation in editors such as VS Code.

### Where it is looked up

1. the file given with `--config <file>`;
2. otherwise `browser-requirements.config.json` in the folder you analyse, if you pass exactly one folder
   (`analyze src` looks in `src/`);
3. otherwise `browser-requirements.config.json` in the current directory.

An invalid file (bad JSON, an unknown key, a wrong type, a suppression without a reason) stops the command
with exit code `2` and a message saying what is wrong.

### Keys

| Key | Type | Default | Description |
| --- | --- | --- | --- |
| `browsers` | string[] | the 9 default browsers | Which browsers the report shows. `--browsers` overrides it. |
| `targets` | string | | A browserslist query for `check`. `--targets` overrides it. |
| `ignore` | string[] | | Files and folders to skip. `--ignore` adds to it. |
| `includePolyfilled` | boolean | `false` | Count polyfilled features toward the minimums. `--include-polyfilled` turns it on. |
| `suppressions` | object[] | | Findings to ignore, each with a reason. See [below](#ignoring-findings). |
| `inherit` | boolean | `true` | Merge the [compatibility manifests](manifests.md) of your dependencies. `--no-inherit` turns it off. |
| `inheritDevDependencies` | boolean | `false` | Also follow `devDependencies` when inheriting, for apps that bundle libraries listed there. `--inherit-dev-dependencies` turns it on. |
| `css` | string | `"report"` | [Stylesheets](css.md): `"report"` (their own minimums), `"count"` (like any feature) or `"off"`. `--css` overrides it. |
| `html` | string | `"report"` | [HTML pages](html.md): `"report"` (their own minimums), `"count"` (like any feature) or `"off"`. `--html` overrides it. |
| `usage` | string | `"global"` | Who [coverage](reading-the-report.md#coverage) is computed for: `"global"`, a country code (`"ES"`), or a browserslist statistics file, relative to the config file. `--usage` overrides it. |
| `next` | object | | Options of the [Next.js adapter](integrations.md#nextjs). See [below](#nextjs-adapter-options). |
| `guard` | object | | Files of the [runtime guard](runtime-guard.md). See [below](#runtime-guard-files). |

### Next.js adapter options

Next.js loads [build adapters](integrations.md#nextjs) by path, without options, so the adapter reads
them from the `next` object of this file:

```json
{
  "targets": "safari >= 15.4",
  "next": { "summary": "line", "check": true, "report": { "json": "browsers.json" }, "adapter": "@my-org/next-adapter" }
}
```

| Key | Type | Default | Description |
| --- | --- | --- | --- |
| `summary` | `"full"`, `"line"` or `false` | `"line"` | What is printed after `next build`. |
| `check` | boolean or string | `false` | Fail the build when the targets aren't met; a string is a browserslist query. |
| `report` | object | | Report files to write: `json`, `text`, `markdown` (paths relative to the project). |
| `adapter` | string | | Another adapter (a module specifier) to call after this one. |
| `guard` | `"write"`, `"check"` or `false` | `false` | Write or check the [runtime guard](runtime-guard.md) files after `next build`. |

The other keys of the file (`browsers`, `targets`, `suppressions`…) apply to the Next.js build too. Other
build tools take these options directly in their config; see [Build tool integrations](integrations.md).

### Runtime guard files

Where `guard` and the plugins' `guard` option write the [runtime guard](runtime-guard.md)'s files, relative
to the config file:

```json
{ "guard": { "data": "src/browser-requirements.json", "script": "public/browser-guard.js" } }
```

| Key | Default | Description |
| --- | --- | --- |
| `data` | `browser-requirements.json` | The data file you import in the app. |
| `script` | | The pre-app script. Without it, no script is written or checked. |

`--data` and `--script` on the command line take precedence.

### Browser ids

Browsers use MDN browser-compat-data ids:

| Id | Browser | Shown by default |
| --- | --- | --- |
| `chrome` | Chrome | ✓ |
| `edge` | Edge | ✓ |
| `firefox` | Firefox | ✓ |
| `safari` | Safari | ✓ |
| `safari_ios` | Safari on iOS | ✓ |
| `samsunginternet_android` | Samsung Internet | ✓ |
| `opera` | Opera | ✓ |
| `chrome_android` | Chrome for Android | ✓ |
| `firefox_android` | Firefox for Android | ✓ |
| `opera_android` | Opera for Android | |
| `webview_android` | Android WebView | |

### Ignoring files

`ignore` and `--ignore` take globs matched against paths relative to the directory you run the command
from: `*` matches within one folder, `**` across folders, and `?` one character. A pattern that matches a
folder skips everything inside it, so `"dist/legacy"` and `"dist/legacy/**"` are equivalent.

When analysing source, `node_modules` and `.git` are always skipped. When analysing
[build output](build-output.md), only `.git` is.

In [build output](build-output.md), a pattern matches both the build files (`dist/legacy/**`) and, when the
build has source maps, the original sources they contain (`src/legacy/**`): what an ignored source
contributes to the bundle is left out. Without source maps, only build file paths can match.

## Where targets come from

`check` compares the minimums with the browsers you promise to support. It takes them from the first of:

1. `--targets "<query>"`;
2. `targets` in the config file;
3. your project's browserslist config: `.browserslistrc`, or `"browserslist"` in `package.json`;
4. the browserslist `defaults` query. The output then says `No targets declared`, so this is never silent.

Queries use [browserslist syntax](https://browsersl.ist): `"safari >= 15.4"`, `"> 0.5%, not dead"`,
`"last 2 versions"`, `"defaults and fully supports es6-module"`, and so on. For each browser, the lowest
version the query selects is the target.

Unless you pass `--browsers`, `check` shows exactly the browsers your targets mention. Browsers that
browserslist knows but MDN has no data for (Opera Mini, KaiOS, UC Browser, QQ Browser) are listed as
`No data, not checked`, never as met.

Using your browserslist config as the source of truth keeps everything aligned: Babel, Autoprefixer and
this tool all read the same list.

## Ignoring findings

Sometimes a finding is fine: you polyfill it in a way the tool doesn't recognize, or the code only runs in
modern browsers. Suppress it, **with a reason**. Suppressed findings stay in the report with their reason
and never count toward minimums or targets.

Feature ids are MDN browser-compat-data keys, such as `javascript.builtins.Array.toSorted` or
`api.structuredClone`. To find the id for a finding, run with `--format json` and look at its `feature`,
or see [Recipes](recipes.md#find-the-feature-id-of-a-finding).

### In the config file

```json
{
  "suppressions": [
    { "feature": "javascript.builtins.Array.toSorted", "reason": "polyfilled with core-js in src/main.ts" },
    { "feature": "api.structuredClone", "files": ["src/workers/**"], "reason": "workers ship only to modern browsers" }
  ]
}
```

- `feature` (required): the feature id. An unknown id is an error, so typos don't go unnoticed.
- `reason` (required): why it's safe. It appears in every report.
- `files` (optional): globs, relative to the config file's folder. Without `files`, the suppression
  applies everywhere.

The report shows each suppression and how many findings it matched:

```text
Guarded: 2 · Suppressed: 1 · Skipped files: 0
  suppressed Array.prototype.toSorted at src/cart/sort.ts:5:10 (config): polyfilled with core-js in src/main.ts
```

### Inline suppressions

For a single line, put a comment right above it:

```ts
// browser-requirements-ignore javascript.builtins.Array.toSorted -- polyfilled in src/polyfills.ts
const sorted = items.toSorted(byPrice);
```

The format is `browser-requirements-ignore <feature-id> -- <reason>`, and it applies to the next line
only. Block comments work too (`/* browser-requirements-ignore … -- … */`). A comment without a reason, or
with an unknown feature id, is an error (exit code `2`).

In build output, inline suppressions are read from your original sources inside the source maps
(`sourcesContent`), because bundles usually remove comments.

### Suppress, polyfill or guard?

| Situation | Best option |
| --- | --- |
| The feature is optional, with a fallback | A feature check: `if (navigator.share) … else …`. It's recognized automatically (*guarded*). |
| You load a polyfill | Nothing to do if it's core-js, an es-shims package or a standard install pattern. See [polyfills](build-output.md#polyfills). Otherwise, suppress it with the reason. |
| That code only runs in modern browsers (an admin page, a worker…) | A config suppression with `files` and the reason. |
| The finding is wrong (your own method has a built-in's name) | An inline suppression explaining it. |
