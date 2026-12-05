# browser-requirements

**The minimum browser requirements of your web app, like the system requirements of a video game. And why.**

```text
$ npx browser-requirements ./dist

  Minimum browser requirements:

  Browser            Minimum   Limited by                     Where
  ─────────────────  ────────  ─────────────────────────────  ───────────────────────
  Chrome             110       Array.prototype.toSorted       src/list/sort.ts:42
  Edge               110       Array.prototype.toSorted       src/list/sort.ts:42
  Firefox            115       Array.prototype.toSorted       src/list/sort.ts:42
  Safari             16        Array.prototype.toSorted       src/list/sort.ts:42
  Safari on iOS      16        Array.prototype.toSorted       src/list/sort.ts:42
  Samsung Internet   21        Array.prototype.toSorted       src/list/sort.ts:42

  Baseline 2023 · covers 94.1% of global users (caniuse 2026-11)
  Without toSorted → Safari 15.4 (Array.prototype.findLast), 96.3% coverage
```

> ⚠️ **Status: being redesigned.** The output above is the target defined in
> [`specs/001-browser-requirements-report`](specs/001-browser-requirements-report/spec.md). The current code
> is an early prototype (see [Current prototype](#current-prototype)). Versions match MDN
> data; coverage figures are illustrative.

## Why this exists

Every web app has minimum browser requirements, but almost nobody knows what theirs are. One
recent method, such as `array.toSorted()`, is enough to break an app on Safari 15 while it works
fine on every developer machine.

Existing tools check your code against browsers you have already declared. If that is what you
need, use them:

| You want to… | Use |
| --- | --- |
| Lint source against the browsers you declared | [eslint-plugin-compat](https://github.com/amilajack/eslint-plugin-compat), [eslint-plugin-baseline-js](https://github.com/3ru/eslint-plugin-baseline-js), [eslint-plugin-es-x](https://github.com/eslint-community/eslint-plugin-es-x) |
| Check a bundle against the browsers you declared | [es-compat](https://github.com/robatwilliams/es-compat), [es-check](https://github.com/yowainwright/es-check) |
| Know which Baseline year your project meets | web-features-based CLIs such as `baseline-check` or `baseline-guard` |
| Know which ECMAScript version your code needs | [fast-brake](https://www.npmjs.com/package/fast-brake) |
| Polyfill what your targets lack | Babel `preset-env` + core-js (`useBuiltIns: "usage"`) |

What none of them gives you is the reverse view, explained and kept up to date:

- **"What is the oldest version of each browser that can run this, and why?"** Not yes/no against
  targets you had to guess, and not a single coarse label, but a version per browser with the feature
  that sets it and the line where it is used.
- **For what ships**, dependencies included, mapped back to source and blamed on the right package.
- **As a diff on every pull request**: *"This PR raises minimum Safari from 15.4 to 16
  (`toSorted` in `src/list/sort.ts:42`)."*
- **As a fact libraries can publish**, so apps inherit their requirements: `engines.node`, but for browsers.

This tool is complementary to linters: it tells you what targets to declare, and they enforce them.
Detection is reused from existing open-source work wherever possible; the new parts are computing,
explaining, diffing, and publishing the minimums.

## What it will do

1. **Compute your minimum browsers.** For every major browser: the minimum version, the
   limiting feature, and every place it is used. Uncertain findings (is `x.at()` an array?) are
   labeled *probable*, never hidden.
2. **Report changes on pull requests.** Compare against the base branch and comment only when a
   minimum moves, with the cause. Optionally fail when declared targets are exceeded.
3. **Analyze what ships.** Scan build output with source maps: syntax your bundler already
   lowered doesn't count; modern code from `node_modules` does, attributed to its package.
   Polyfills and feature-detection guards are recognized.
4. **Publish a compatibility manifest.** Libraries ship their computed minimums; apps merge them
   without re-scanning. The format is specified separately so other tools can adopt it.
5. **Show the cost and share it.** Percentage of users excluded (global or your own analytics),
   *what-if* ("remove `Object.groupBy` and Safari drops to 15.4"), and exports as a browserslist,
   Baseline label, or badge.

See [docs/VISION.md](docs/VISION.md) for the bigger ideas: the manifest as a standard, framework
and bundler integrations, and a runtime "your browser is too old" guard.

## Data sources

- [MDN browser-compat-data](https://github.com/mdn/browser-compat-data): per-browser, per-version
  support for every JavaScript built-in and Web API.
- [web-features](https://github.com/web-platform-dx/web-features): Baseline status ("Baseline
  2023", "Widely available").
- [browserslist](https://github.com/browserslist/browserslist) + caniuse-lite: target queries and
  global usage statistics.

Every report records the dataset versions it used, so results are reproducible.

## Roadmap

| Milestone | Scope | Spec |
| --- | --- | --- |
| **M1: Minimum browsers** | Per-browser minimums with reasons on JS/TS (reusing existing detectors); JSON report | [001](specs/001-browser-requirements-report/spec.md) · US1 |
| **M2: PR diff** | Compare revisions, PR comment when minimums change, optional target gate, suppressions | 001 · US2 |
| **M3: Ship-aware** | Scan bundles, source maps, dependency attribution, polyfill and guard detection | 001 · US3 |
| **M4: Manifest** | Standalone manifest spec; generate in libraries, merge in apps | 001 · US4 |
| **M5: Impact & exports** | Coverage %, custom usage stats, what-if; browserslist, Baseline label, badge | 001 · US5 |
| Later | CSS and HTML features, bundler plugins, runtime guard | to be specified |

## Development

This project uses **Spec-Driven Development** with [GitHub Spec Kit](https://github.com/github/spec-kit).
Specs are the source of truth; code follows them.

```text
.specify/memory/constitution.md   Project principles (read this first)
specs/NNN-feature/spec.md         What and why: user stories, requirements, success criteria
specs/NNN-feature/plan.md         How: architecture and technical decisions (generated by /speckit-plan)
specs/NNN-feature/tasks.md        Ordered, testable tasks (generated by /speckit-tasks)
```

With Claude Code (or another supported agent), the workflow is:

```text
/speckit-clarify     Resolve open questions in the current spec
/speckit-plan        Produce the technical plan
/speckit-tasks       Break the plan into tasks
/speckit-implement   Build it, task by task
```

Setup:

```bash
pnpm install
pnpm test
pnpm exec tsx src/bin/cli.ts --dir ./src   # run the prototype CLI
```

Requires Node.js 22.12+ and pnpm. Type checking and builds use TypeScript 7 (the native Go compiler); tests run on Vitest. To refresh Spec Kit templates, install the
[`specify` CLI](https://github.com/github/spec-kit) and run `specify init --here --integration claude`.

## Current prototype

The code in `src/` is the first prototype. It matches a fixed list of 15 features with regular
expressions and checks each against your browserslist targets via caniuse-lite. It does not
compute minimum versions, and its regex approach produces false positives (for example,
`.includes(` on strings counts as `Array.prototype.includes`). M1 replaces it with AST-based
analysis on MDN data.

```bash
npx tsx src/bin/cli.ts --dir ./src --features optional-chaining,nullish-coalescing --report json --output report.json
```

## License

ISC
