# browser-requirements

**Find out which browsers your web app actually works in, and which line of code decides it.**

Video games list *minimum system requirements*. Web apps have them too, but nobody writes them down.
`browser-requirements` reads your JavaScript or TypeScript and tells you the **oldest version of each
browser** that can run it, plus **the exact feature and line** responsible.

## The problem, in one example

You write this, and it works on your machine:

```ts
const cheapest = items.toSorted((a, b) => a.price - b.price)[0];
```

But `toSorted()` only exists since Safari 16. Anyone on an older iPhone gets a broken page, and you
don't find out until someone complains. This tool finds it before you ship.

## Quick start

No install needed (Node.js 22.12 or later):

```bash
npx browser-requirements analyze src
```

```text
Minimum browser requirements (source, 2 files, BCD 8.1.12)

Browser              Minimum  Limited by                Where
Chrome               110      Array.prototype.toSorted  src/list/sort.ts:3:10
Firefox              115      Array.prototype.toSorted  src/list/sort.ts:3:10
Safari               16       Array.prototype.toSorted  src/list/sort.ts:3:10
Safari on iOS        16       Array.prototype.toSorted  src/list/sort.ts:3:10
...

Baseline 2023 (widely available)
Guarded: 2 · Suppressed: 0 · Skipped files: 0
```

**How to read it:** your app needs at least Safari 16, because of `toSorted` in `src/list/sort.ts`,
line 3. Replace that call (or polyfill it) and the minimum drops to whatever the next feature needs.
Add `--details` to see that next feature and every other finding.

## What you can do with it

| Goal | Command |
| --- | --- |
| **Know** your minimum browsers and why | `analyze` |
| **Catch** a pull request that raises them | `compare`, or the [GitHub Action](#4-get-a-comment-on-every-pull-request) |
| **Block** code that breaks the browsers you support | `check` |
| **Check what actually ships**, dependencies included | `analyze dist --kind output` ([details](#5-analyse-your-build)) |

### 1. Find your minimum browsers

```bash
npx browser-requirements analyze src                  # readable table
npx browser-requirements analyze src --details        # every finding, not just the top one
npx browser-requirements analyze src --browsers chrome,safari
npx browser-requirements analyze dist --kind output   # analyse built files instead of source
npx browser-requirements analyze src --format json --output report.json
```

### 2. Fail when you break a browser you support

Tell it which browsers you support (a [browserslist](https://browsersl.ist) query) and it exits with
an error if the code needs something newer. Useful in CI.

```bash
npx browser-requirements check src --targets "safari >= 15.4"
```

```text
Targets: safari >= 15.4 (from --targets)
✗ Safari 15.4: needs 16
    Array.prototype.toSorted (Safari 16)
      src/list/sort.ts:3:10  return copy.toSorted((a, b) => a.price - b.price);
1 target not met
```

If you don't pass `--targets`, it uses, in order: `targets` in the config file, your project's
existing browserslist config, then browserslist's `defaults`.

Exit codes: `0` all good · `1` targets not met · `2` bad usage or config · `3` internal error.

### 3. See what a change does

Save a report on each branch, then compare them:

```bash
git switch main          && npx browser-requirements analyze src --format json --output base.json
git switch my-feature    && npx browser-requirements analyze src --format json --output head.json
npx browser-requirements compare base.json head.json --format markdown
```

```markdown
| Browser | Before | After | Cause |
| --- | --- | --- | --- |
| Safari | 15.4 | ⬆️ **16** | `Array.prototype.toSorted` at `src/list/sort.ts:3` |
```

If nothing changed, the output is empty.

### 4. Get a comment on every pull request

The GitHub Action does step 3 for you. It comments on a pull request only when it changes a minimum,
updates that comment on new pushes, and deletes it if the change is reverted.

```yaml
# .github/workflows/browser-requirements.yml
on: pull_request
permissions:
  contents: read
  pull-requests: write
jobs:
  browser-requirements:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v5
        with: { fetch-depth: 0 }
      - uses: n0ss4/browser-requirements@v0
        with:
          paths: src
          targets: "> 0.5%, not dead"   # optional: also fail the job, like `check`
```

| Input | Default | Meaning |
| --- | --- | --- |
| `paths` | `.` | Paths to analyse, space-separated |
| `kind` | `source` | `source` or `output` (built files) |
| `build-command` | | Run before analysing; needed for `kind: output` |
| `targets` | | browserslist query; if set, fail the job when not met |
| `comment` | `true` | Post, update or delete the comment |
| `github-token` | `github.token` | Used only to manage the comment |

Outputs: `changed` (`true` if any minimum moved), `report` and `comparison` (paths to the JSON files).

On other CI systems, run `analyze` on both revisions and post the output of
`compare --format markdown` yourself.

### 5. Analyse your build

Your source is not what users run. The build rewrites modern syntax for older browsers, and it pulls in
your dependencies, which may use newer features than your own code. Point the tool at the build output:

```bash
npm run build
npx browser-requirements analyze dist --kind output
```

```text
Browser   Minimum  Limited by                 Where
Safari    15.4     Array.prototype.findLast   node_modules/late-dep/index.js:1:32 (late-dep 1.0.0)
...
Guarded: 0 · Suppressed: 0 · Polyfilled: 2 · Skipped files: 0
```

- **Source maps are used automatically** (a `sourceMappingURL` comment, inline or a file, or `<file>.map`
  next to it), so locations point at your original files. Nothing is downloaded.
- **Dependencies are named**: a finding from `node_modules` shows the package and its installed version.
- **Syntax the build lowered does not count**: if optional chaining was compiled away, it is not in the
  output, so it does not raise anything.
- **Polyfills are recognized** and do not raise the minimums: core-js, es-shims packages (like
  `array.prototype.tosorted`) and a few others, plus hand-written ones such as
  `if (!Array.prototype.at) Array.prototype.at = …`. Pass `--include-polyfilled` to count them anyway.
- **Files without a source map are still analysed.** They are listed under `Unmapped` with the reason,
  and their findings stay at the build location with origin "unknown".

In minified code the tool can't see variable types, so it also counts method calls whose name belongs
to a single built-in and is distinctive, such as `x.toSorted()` or `x.padStart()`. Plain names like
`x.push()` or `x.dispose()` could be your own methods, so they stay *probable*.

With the GitHub Action, set `kind: output` and a `build-command`:

```yaml
      - uses: n0ss4/browser-requirements@v0
        with:
          kind: output
          build-command: npm ci && npm run build
          paths: dist
```

## Terms used in the report

| Term | Meaning |
| --- | --- |
| **Minimum** | The oldest version that *fully* supports every feature your code uses. |
| **Limited by** | The feature that sets that minimum. Fix it and the minimum goes down. |
| **Probable** | The tool can't be sure (e.g. `list.toSorted()` where `list` could be anything). Shown as "could rise to Safari 16", but it doesn't change the minimum. |
| **Guarded** | Used behind a feature check like `if (navigator.share)` or `x?.()`. Your code already handles old browsers here, so it doesn't count. |
| **Suppressed** | You told the tool to ignore it (see below). Still listed, never counted. |
| **Skipped files** | Files that couldn't be parsed. Always listed, never silently dropped. |
| **Polyfilled** | A polyfill for this feature is in your code or bundle, so it doesn't raise the minimum (unless you pass `--include-polyfilled`). |
| **Origin** | Where a finding's code comes from: your project, a named dependency, or "unknown" when a build file has no source map. |
| **Unmapped** | A build file analysed without a source map. Its findings are shown at their build location. |
| **Baseline** | The [web-features](https://web.dev/baseline) label for your code as a whole, e.g. "Baseline 2023". |
| **BCD** | [MDN browser-compat-data](https://github.com/mdn/browser-compat-data), where the version numbers come from. |

Strings, comments, TypeScript types and your own functions that happen to share a name with a Web API
are never counted.

## Ignoring a feature

Sometimes you polyfill something, or a file only runs in modern browsers. Ignore it inline, for the next
line (a reason after `--` is required):

```js
// browser-requirements-ignore javascript.builtins.Array.toSorted -- polyfilled in src/polyfills.ts
const sorted = items.toSorted();
```

Or for whole files, in `browser-requirements.config.json` (in the analysed directory or the current one):

```json
{
  "$schema": "./node_modules/browser-requirements/schemas/config-1.json",
  "browsers": ["chrome", "safari", "safari_ios", "firefox"],
  "targets": "> 0.5%, not dead",
  "ignore": ["**/*.test.ts"],
  "includePolyfilled": false,
  "suppressions": [
    { "feature": "api.structuredClone", "files": ["src/legacy/**"], "reason": "polyfilled with core-js" }
  ]
}
```

Feature ids (like `api.structuredClone`) are shown in the `--format json` output.

## Use it from code

```ts
import { analyze, compare, checkTargets, formatReport } from 'browser-requirements';

const report = await analyze({ paths: ['src'] });
console.log(formatReport(report, 'text'));
```

Reports follow [`schemas/report-1.json`](schemas/report-1.json) and comparisons
[`schemas/comparison-1.json`](schemas/comparison-1.json). The same input always gives the same output,
and every report records the data versions it used.

## How is this different from…?

Most tools answer *"does my code work in the browsers I chose?"*. This one answers the question you
need first: *"which browsers does my code work in?"*. Use it to pick your targets, then a linter to
enforce them.

| If you want to… | Use |
| --- | --- |
| Lint source against browsers you already chose | [eslint-plugin-compat](https://github.com/amilajack/eslint-plugin-compat), [eslint-plugin-baseline-js](https://github.com/3ru/eslint-plugin-baseline-js), [eslint-plugin-es-x](https://github.com/eslint-community/eslint-plugin-es-x) |
| Check a bundle against browsers you already chose | [es-compat](https://github.com/robatwilliams/es-compat), [es-check](https://github.com/yowainwright/es-check) |
| Know which ECMAScript version your code needs | [fast-brake](https://www.npmjs.com/package/fast-brake) |
| Add polyfills for what your browsers lack | Babel `preset-env` + core-js |
| **Know the minimum version of each browser, and the line that sets it** | **browser-requirements** |

## Status

Version 0.2: JavaScript and TypeScript source files and build output, with source maps, dependency names
and polyfill detection.

| Coming | What it adds |
| --- | --- |
| **Next** | Libraries publish their requirements and apps inherit them (like `engines.node`, for browsers) |
| Planned | "% of users covered", what-if analysis, export to browserslist, badges |
| Later | CSS and HTML features, bundler plugins, a runtime "your browser is too old" message |

Details: [roadmap spec](specs/001-browser-requirements-report/spec.md) and [docs/VISION.md](docs/VISION.md).

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md).

## License

ISC
