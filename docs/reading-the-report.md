# Reading the report

This page explains every part of the text report, the vocabulary it uses, and the JSON format for
scripts.

## The text report, line by line

```text
Minimum browser requirements (source, 3 files, BCD 8.1.12)          ← 1

Browser              Minimum  Limited by                Where       ← 2
Chrome               110      Array.prototype.toSorted  src/cart/sort.ts:5:10
Safari               16       Array.prototype.toSorted  src/cart/sort.ts:5:10
...

Baseline 2023 (widely available)                                     ← 3
Could rise to Safari 17.4 if 1 probable finding is confirmed (see --details)   ← 4
Guarded: 2 · Suppressed: 1 · Polyfilled: 2 · Skipped files: 0        ← 5
  suppressed Array.prototype.toSorted at src/cart/sort.ts:5:10 (config): polyfilled with core-js   ← 6
```

1. **Header**: what was analysed (`source` or `output`), how many files, and the version of
   [MDN browser-compat-data](https://github.com/mdn/browser-compat-data) (BCD) the versions come from.
2. **The table**, one row per browser:
   - **Minimum**: the oldest version that fully supports everything your code uses. `any` means nothing
     in your code limits that browser. `not supported` means some feature has never shipped there.
     `unknown` means the data has no entry for that browser, which is never treated as supported.
     A note like `16 (partial 15.4)` means partial support exists from 15.4, but only full support counts.
   - **Limited by**: the feature (or features, when tied) that sets the minimum.
   - **Where**: the first place it is used, as `file:line:column`. `(+3 more)` means there are more places.
     For code from a dependency, the package is shown: `node_modules/late-dep/index.js:1:32 (late-dep 1.0.0)`.
     When a dependency's [compatibility manifest](manifests.md) sets the minimum, the package is shown
     instead: `list-utils 2.0.0 (manifest)`, plus `BCD 7.2.0` when it was computed with other data.
3. **Baseline**: the [Baseline](https://web.dev/baseline) status of your code as a whole. "Widely
   available" means every feature you use has worked across major browsers for 30 months, "newly
   available" means at least one became available recently, and "Not Baseline" means at least one feature
   isn't in all major browsers yet.
4. **Could rise to…** appears only when *probable* findings would raise a minimum if they turned out to be
   real (see below).
5. **Counters** for findings that don't count toward the minimums, so you can review them. `Polyfilled`
   only appears when polyfills were found.
6. **Suppressions** are always listed with their reason, so nothing is hidden.

When analysing build output, an `Unmapped:` section can appear after the table. See
[Analysing your build](build-output.md#files-without-a-source-map).

An `Inherited:` line after the table counts the manifests used, the bundled dependencies measured by the
analysis instead, and the dependencies without a manifest, followed by `⚠` warnings and invalid
manifests. See [Publishing and inheriting requirements](manifests.md).

### `--details`

Adds, per browser, the next features in line (what the minimum would become without the top one), the
probable finding that could raise it, every polyfill found, and a table with every finding:

```text
Safari:
  next: structuredClone 15.4
  next: Navigator.clipboard 13.1
polyfilled Array.prototype.at by an install pattern at src/polyfills.ts:2:6
polyfilled Array.prototype.toSorted by core-js (node_modules/core-js/modules/es.array.to-sorted.js:1:1)

Findings
Where                  Feature                   Confidence  Notes
src/cart/sort.ts:5:10  Array.prototype.toSorted  certain     polyfilled (core-js)
src/cart/sort.ts:8:44  Array.prototype.at        probable
src/ui/share.ts:2:7    Navigator.share           certain     guarded
```

In build output, the **Notes** column also shows where each finding sits in the built file
(`built at dist/main.js:1:453`).

## Vocabulary

### Certain and probable

JavaScript has no types at runtime, so the tool can't always know what a value is.

- **certain**: the tool knows which feature this is. `Object.groupBy(...)`, `structuredClone(...)`,
  `[3, 1].toSorted()` and `"text".replaceAll(...)` are certain, and so is `copy.toSorted()` when `copy` is a
  `const` holding an array literal.
- **probable**: it looks like a built-in method but the value could be anything. In
  `function cheapest(list) { return list.at(0); }`, `list` might be an array, a string, or your own class
  with an `at()` method.

**Only certain findings set the minimums.** Probable ones are never hidden: they appear in `--details`,
and when they would raise a minimum the report says so in the "Could rise to" line.

In minified build output, where almost nothing has a known type, a call also counts as certain when the
method name is distinctive and belongs to one built-in, such as `x.toSorted()` or `x.padStart()`. See
[How it works](how-it-works.md#confidence).

### Guarded

A use inside a feature check. Your code already handles browsers without the feature, so it never raises
a minimum:

```js
if (navigator.share) navigator.share({ url });          // guarded
if ('groupBy' in Object) Object.groupBy(items, byType); // guarded
navigator.share?.({ url });                             // guarded
typeof structuredClone !== 'undefined' && structuredClone(state); // guarded
const ok = !!document.startViewTransition;               // a check, not a use
X.prototype[Symbol.dispose] = close;                     // defining it is harmless
```

### Optional

Only in the analysis of a [published site](sites.md#a-site-that-works-today) (`options.worksToday`): the
feature is missing in the current release of the browsers in `optional.missingIn`, and the site works
there, so it uses the feature only where available. It never counts.

### Suppressed

A finding you told the tool to ignore, with a reason. It stays in the report but never counts. See
[Configuration](configuration.md#ignoring-findings).

### Polyfilled

A polyfill for this feature is in your code or bundle (core-js, an es-shims package, or code like
`if (!Array.prototype.at) Array.prototype.at = …`), so it doesn't raise the minimum. One polyfill covers
the feature everywhere in the analysis. `--include-polyfilled` counts them anyway. See
[Analysing your build](build-output.md#polyfills).

### Styles

With `.css` files, a **Styles need …** line gives the browser versions that render the stylesheets as
written, apart from the minimums above: unsupported styles are ignored, not fatal. See [Stylesheets](css.md).

### Markup

With `.html` files, a **Markup needs …** line gives the browser versions that support the pages'
elements and attributes, when that is more than the code needs. Like styles, unsupported markup is ignored,
not fatal. See [HTML pages](html.md).

### Coverage

Under the Baseline line, the share of users the minimums leave in:

```text
Covers 94.16% of global usage (caniuse-lite 1.0.30001830)
  Left out: Chrome 1.55%, Safari on iOS 0.84%, Safari 0.80%
  Most users recovered by: Document.startViewTransition 0.97% (guard, certain), Object.groupBy 0.35% (polyfill, certain)
  Unknown: 2.03% (browsers without data)
```

- **Audience**: global usage by default, from the usage data browserslist installs (its version is shown,
  so a result can be reproduced). `--usage ES` (or config `usage`) uses a country. For your own users, pass a
  statistics file in [browserslist's format](https://github.com/browserslist/browserslist#custom-usage-data),
  `{ "safari": { "17.0": 3.5, "16.6": 1.2 }, … }`, which exporters such as browserslist-ga produce from your
  analytics. Shares are of the file's total.
- **Left out**: the share of each browser below its minimum (largest first).
- **Most users recovered by**: the features whose removal alone would recover the most users, with their
  [fix](#fixes). Removing one can reveal the next: the list doesn't add up.
- **Unknown**: browsers the tool has no data for (Opera Mini, UC Browser, …) and browsers outside the report.
  Never counted as covered.

The [one-line summary](cli.md#one-line-summary) ends with the share, and a
[pull request comment](ci.md) adds the estimated impact of the change, when both reports used the same
audience.

### Fixes

When a feature makes a target fail, `check` says how to remove it. `analyze --details` lists the same for
the features that set a minimum. There are three kinds:

| Kind | When | What it says |
| --- | --- | --- |
| polyfill | core-js, or a reviewed polyfill package, covers it | The exact line to add, e.g. `import 'core-js/actual/array/to-sorted';` (the narrowest core-js entry), other packages that cover it, and whether core-js is already a dependency |
| transpile | Syntax that transpilers can lower | In your code: make the transpiler's targets include the browser. In a dependency: it is probably excluded from transpilation, and the option of your build tool that includes it (`transpilePackages` in Next.js, the loader's `exclude` in webpack and Rspack, `build.target` in Vite) |
| guard | Nothing can be added: a Web API without a polyfill, or syntax no transpiler can lower (top-level await, the RegExp `d` flag, `BigInt`) | A feature-detection test the analysis recognises (`if ('startViewTransition' in document) { … }`), the version the target would need, and the [runtime guard](runtime-guard.md) |

Each fix has a confidence. **certain**: the tool's own data proves it covers the feature (core-js `es.*`
modules; for guards, that nothing can be added). **likely**: it depends on what the tool can't see, such as
your transpiler's configuration, or a web polyfill that covers common cases but not every input
(`structuredClone`). For a few built-ins, an exactly equivalent older expression is shown too:
`arr.toSorted(cmp)` → `[...arr].sort(cmp)`.

Fixes are advice: the tool never changes your code, dependencies or build configuration.

### Origin

Where a finding's code comes from:

| Origin | Meaning |
| --- | --- |
| `project` | Your code. Always the case when analysing source. |
| `dependency` | Code from a package in `node_modules`, with its version when it is installed. |
| `unknown` | Build output without a usable source map. The tool never guesses. |

### Skipped files

Files that couldn't be parsed (a syntax error, for example). They are listed with the reason and never
dropped silently, and they never make the command fail.

## The JSON report

`--format json` produces a stable, versioned document that follows
[`schemas/report-1.json`](../schemas/report-1.json). The same input always produces the same bytes: no
timestamps, no absolute paths, sorted arrays.

```bash
npx browser-requirements analyze src --format json --output report.json
```

Abridged example:

```json
{
  "schemaVersion": "1.8.0",
  "tool": { "name": "browser-requirements", "version": "0.3.0" },
  "analyzed": { "kind": "source", "root": ".", "files": 3 },
  "datasets": { "browser-compat-data": "8.1.12", "web-features": "3.49.0", "core-js-compat": "3.51.0" },
  "browsers": [
    {
      "browser": "safari",
      "minimum": "16",
      "codeMinimum": "16",
      "limitedBy": ["javascript.builtins.Array.toSorted"],
      "limitedByPackages": [],
      "next": [
        { "feature": "api.structuredClone", "version": "15.4" },
        { "feature": "api.Navigator.clipboard", "version": "13.1" }
      ]
    }
  ],
  "baseline": { "status": "high", "year": 2023 },
  "findings": [
    {
      "feature": "javascript.builtins.Array.toSorted",
      "name": "Array.prototype.toSorted",
      "location": { "file": "src/cart/sort.ts", "line": 5, "column": 10 },
      "confidence": "certain",
      "origin": { "type": "project" },
      "guarded": false,
      "snippet": "return copy.toSorted((a, b) => a.price - b.price);"
    }
  ],
  "suppressions": [],
  "skipped": [],
  "polyfills": [],
  "unmapped": [],
  "options": { "includePolyfilled": false, "inheritDevDependencies": false },
  "inherited": { "status": "read", "packages": [], "withoutManifest": ["react"], "invalid": [], "missing": [] },
  "remedies": [
    {
      "feature": "javascript.builtins.Array.toSorted", "kind": "polyfill", "confidence": "certain",
      "polyfill": { "module": "es.array.to-sorted", "import": "import 'core-js/actual/array/to-sorted';", "packages": [], "installed": false },
      "example": "'toSorted' in Array.prototype", "inProject": true, "dependencies": [],
      "equivalent": { "before": "arr.toSorted(cmp)", "after": "[...arr].sort(cmp)" }
    }
  ]
}
```

| Field | Meaning |
| --- | --- |
| `schemaVersion` | Version of the report format. Minor versions only add fields. |
| `analyzed` | `kind` (`source` or `output`) and number of files. Paths in the report are relative to the directory you ran from. Reports from a [build tool integration](integrations.md) add `build` (since 1.3.0): the `tool` (`vite`, `rollup`, `rolldown`, `webpack`, `rspack`, `esbuild` or `next`), the `environment` when the tool has several, and `excluded`, the outputs not analysed with their `reason` (`server-output`, `not-javascript`, `excluded-by-option` or `nomodule-polyfill`, Next.js's legacy polyfills). Reports of a [published site](sites.md) add `url` (since 1.8.0): the `page` after redirects and the `userAgent` it was fetched with. |
| `datasets` | Versions of the data used, so a result can be reproduced and explained later. |
| `browsers[]` | Per browser: `minimum` (a version, `"not-supported"`, `"unknown"`, or `null` for "any"), `limitedBy` (feature ids), `next` (up to 5 next features), and optionally `couldRiseTo` (with `package` when it comes from a manifest) and `partialSince`. With inheritance, `codeMinimum` is the minimum of your code alone and `limitedByPackages` lists the dependencies (`package`, `version`, `features`) whose manifest sets `minimum`. |
| `baseline` | `status` is `"high"` (widely available), `"low"` (newly available) or `false`, with the `year`. |
| `findings[]` | Every use found. `feature` is the BCD key. Optional fields: `generated` (position in the build file, when mapped), `suppressed` (`reason`, `source`), `polyfilled` (`via`, `package`, `location`). |
| `suppressions[]` | Config suppressions and how many findings each one `matched`. |
| `skipped[]` | Files that couldn't be parsed, with the reason. |
| `polyfills[]` | One entry per polyfilled feature: `via` (`package` or `pattern`), `package`, and `location`. |
| `unmapped[]` | Build files without a usable source map, with `reason` and `detail`. |
| `options` | Choices that change the minimums (`includePolyfilled`, `inheritDevDependencies`). |
| `styles` | Since 1.6.0, with [stylesheets](css.md) in `report` mode: `browsers`, the minimums of the CSS findings alone, rows as in `browsers`. `options.css` says whether CSS findings count (`count`) or not (`report`). |
| `markup` | Since 1.7.0, with [HTML pages](html.md) in `report` mode: `browsers`, the minimums of the HTML findings alone. `options.html` says whether HTML findings count (`count`) or not (`report`). |
| `coverage` | Since 1.5.0: `audience` (`kind`: `global`, `region` or `file`, and `name`), `data` (the usage data version, or `file`), `covered`, `notCovered` and `unknown` (percent, 2 decimals, summing to 100), `browsers` (`browser`, `notCovered`) and `recoveries` (`feature`, `share`, and the fix's `kind` and `confidence`). See [Coverage](#coverage). |
| `remedies[]` | Since 1.4.0: one per feature that counts, sorted. `kind` (`polyfill`, `transpile`, `guard`), `confidence` (`certain`, `likely`), and per kind `polyfill` (`module`, `import`, `packages`, `installed`), `transpile` (`by`: `transpiler` or `bundler`, `note`) or `guard` (`reason`: `no-polyfill` or `not-lowerable`); `example` (a feature-detection test), `inProject`, `dependencies`, and `equivalent` (`before`, `after`, `condition`). See [Fixes](#fixes). |
| `inherited` | Dependencies' manifests: `status` (`read`, `disabled`, `no-package-json`, `not-installed`), `packages` (each with its manifest path, `used`: `manifest` or `analysis`, its minimums, `limitedBy`, `missingBrowsers`, `datasets`, and `disagreements` when a bundled package's analysis differs from its manifest: `analysis-higher` or `analysis-lower`), `withoutManifest`, `invalid` (with the `reason`) and `missing`. |

**Feature ids** are MDN browser-compat-data keys: `javascript.builtins.Array.toSorted`,
`api.structuredClone`, `javascript.operators.optional_chaining`. You use the same ids in
[suppressions](configuration.md#ignoring-findings).

### Reading it with `jq`

```bash
# Minimum Safari version
jq -r '.browsers[] | select(.browser == "safari") | .minimum' report.json

# Every certain, counting use of a feature, as file:line
jq -r '.findings[] | select(.feature == "javascript.builtins.Array.toSorted") | "\(.location.file):\(.location.line)"' report.json

# Which dependencies set requirements
jq -r '[.findings[] | select(.origin.type == "dependency") | .origin.package] | unique[]' report.json
```
