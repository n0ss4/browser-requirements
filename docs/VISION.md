# Vision: browser compatibility as a declared, verified property

Today a web project's browser support is usually *a guess written in a config file*. A team picks
a `browserslist` query ("last 2 versions", "defaults"), the transpiler trusts it, and nobody checks
whether the code that actually ships agrees. Dependencies add modern code silently. The first
signal is a user with a blank page.

The goal of this project is to make browser compatibility work like `engines.node` or TypeScript
types: **computed from the code, declared in a standard place, verified in CI, and inherited
through dependencies.**

These ideas are not committed scope. Each one becomes a numbered spec under `specs/` when we
decide to build it.

## 1. A compatibility manifest that packages publish

> **Shipped in 0.3.0.** See [Publishing and inheriting requirements](manifests.md) and the
> [manifest specification](manifest-spec.md). Differences from the proposal below: `schemaVersion` is a
> semver string (`"1.0.0"`) instead of a number; `browsers` holds one object per browser
> (`{ minimum, limitedBy, partialSince?, couldRiseTo? }`) instead of a flat `minimum` map with a global
> `limitedBy`; `datasets` replaces `data`, and `baseline` is `{ status, year }`; it adds `generator`,
> `analyzed`, `where` and `suppressions`; and libraries run `browser-requirements manifest --write` /
> `--check` instead of a `publish` command, so the tool doesn't wrap a package manager.

`package.json` has `engines.node` to say which Node versions a package needs. There is no
equivalent for browsers, so every app has to rediscover what its dependencies require.

Proposal: a small, versioned manifest that the tool generates and that a package publishes.

```jsonc
// package.json
{
  "browserRequirements": {
    "schema": 1,
    "minimum": { "chrome": "110", "firefox": "115", "safari": "16", "safari_ios": "16" },
    "baseline": "2023",
    "limitedBy": ["javascript.builtins.Array.toSorted"],
    "data": { "browser-compat-data": "8.1.12" }
  }
}
```

- **Libraries** run `browser-requirements publish` in `prepublishOnly`; the manifest is computed, never hand-written.
- **Apps** merge their dependencies' manifests with their own requirements, without re-scanning `node_modules`.
- **Registries and package sites** (npm, jsr, bundlephobia-style tools) could show a
  "Runs on Safari 16+ · Baseline 2023" line next to bundle size.
- Keys use MDN browser-compat-data browser and feature identifiers, so the format does not
  invent its own vocabulary.

Path to a standard: ship it in this tool, get two or three libraries to publish it, then propose it
to the WebDX Community Group (owners of web-features / Baseline), which is already defining how
the ecosystem talks about feature availability.

## 2. Framework and bundler integrations

> **Shipped in 0.4.0.** See [Build tool integrations](integrations.md). Differences from the proposal
> below: plugins for Vite, Rollup, Rolldown, webpack, Rspack and esbuild analyse the whole build once, at its
> end, rather than chunk by chunk, and only read the build: they never change its configuration, output
> or served code (source maps are used when the project emits them). Next.js is
> supported through a build adapter (`adapterPath`), since Turbopack takes no plugins; Nuxt, SvelteKit,
> Astro and React Router through the Vite plugin; Angular, whose builder takes no plugins, through a CLI
> step after `ng build`. Development warnings go to the terminal only (Vite, webpack, Rspack), never to an
> overlay or the served code, and esbuild has none. The editor hover is out of scope.

The best place for the check is the build, where the final code exists.

- **Bundler plugins** (Vite / Rollup, webpack, esbuild, Rspack): analyze the output chunk-by-chunk
  after transforms, with source maps for free. Print the minimum requirements at the end of every production build.
- **Framework CLIs** (Next.js, Nuxt, SvelteKit, Astro, Angular): show the minimum requirements in the build summary
  alongside bundle sizes, e.g. `✓ Compiled · runs on Safari 16+ (Baseline 2023)`.
- **Dev overlay**: in development, warn the first time a feature newer than the declared targets is
  used, with the browsers it breaks.
- **Editor**: hover over `toSorted` and see "Safari 16+, Baseline 2023, breaks 3 of your targets".
  This overlaps with existing linters, so it should reuse or contribute to them rather than compete.

## 3. Close the loop with the transpiler

> **Shipped in 0.5.0.** See [Fixes](reading-the-report.md#fixes). Under each feature
> that breaks a target, `check`, the plugins' gate and the PR comment say how to remove it: the narrowest
> core-js import (from core-js's own entry table), whether the syntax can be transpiled and, for a
> dependency, the build tool's option that includes it, or that nothing can be added and how to guard it;
> with a confidence, and the minimum left after the certain polyfills. Only reviewed polyfill packages are
> suggested, never names derived to recognise imports.

Babel and SWC already lower *syntax* for the declared targets, and core-js can polyfill
*built-ins*, but both trust the declared targets blindly. This tool can verify the result:

- After the build, report anything that still exceeds the targets (a non-polyfilled built-in, a
  dependency excluded from transpilation, a Web API that cannot be polyfilled).
- Suggest the exact fix: "add the core-js polyfill for `Array.prototype.toSorted`" or "replace with
  `[...arr].sort()`".

## 4. Runtime guard: fail gracefully instead of blank pages

> **Shipped in 0.4.0.** See [Telling users their browser is too old](runtime-guard.md).
> Differences from the proposal below: the open questions are settled (both methods, user agent and
> feature tests, and the result says which decided; the script ships no message of its own). The pre-app
> script is generated with the data embedded (`guard --write --script`) instead of a fixed file, so it needs
> no second request and `guard --check` catches it going stale; the data embedded in it is trimmed to what
> the check reads. Features are only tested when a test can't wrongly fail in a browser that supports them.
> Internet Explorer, which the data doesn't cover, is unsupported when the app needs Chromium Edge.

Static analysis prevents most problems; the rest should fail politely: "Your browser is too old for this
app, please update", with the team's own message and design, instead of a broken page. The tool already
knows the minimums and the features that set them, so it can provide the check. It never puts anything
into the app or the build (the integration policy, FR-002a in spec 002): the team decides where the check
runs and what it shows.

Proposed design (2026-12-07):

- **Code and data apart.** A typed, dependency-free library entry, `browser-requirements/browser`, with
  `checkBrowser(requirements)` → `{ supported, missing, needs }`, written to run in old browsers. Only the
  data is generated: `browser-requirements.json` (minimums and limiting features), imported as JSON, so
  TypeScript projects (React, Angular, Vue, Svelte…) need no generated code.
- **Kept current like the manifest.** A new option and CLI command write the JSON (`write`, locally, then
  committed) or fail the build when it is out of date (`check`, in CI).
- **Two places, two cases.** Inside the app, for browsers that load it but miss a feature: the team's own
  component. Before the app, for browsers that cannot even parse the bundle: a ready-made ES5 script served
  from `public/`, never imported, that reveals elements marked `data-browser-unsupported` (the `<noscript>`
  idea, which HTML lacks for old browsers) and sets `browser-supported` / `browser-unsupported` on
  `<html>` for CSS; optional slots such as `data-browser-needs="safari"` fill in the version.
- **Open questions.** What to check: feature detection for the limiting features (reliable, but syntax
  can't be tested cleanly), the user agent against the minimums (covers syntax, but can be spoofed and is
  less and less detailed), or both (current preference). Whether the ready-made script ships a default
  message or only reveals the team's markup.

Optionally the guard reports how often it fires, which tells the team the real cost of their requirements
with their real users.

## 5. Decisions with real users, not global averages

> **Shipped in 0.5.0.** See [Coverage](reading-the-report.md#coverage): the share of
> an audience (global, a country, or the team's own browserslist statistics file) the minimums cover, what
> each browser leaves out, and the features whose removal recovers the most users, with their fix. The
> trend over time is not built: it needs historical usage data the tool doesn't have offline.

Global usage statistics are a poor proxy for a specific audience (a B2B app on locked-down corporate
Windows machines is not the global average). Accept exports from common analytics tools and compute:

- coverage of the current requirements for *this* audience,
- the cheapest changes that would raise coverage the most ("polyfilling `Object.groupBy` recovers
  2.8% of your sessions"),
- a trend over time: as browsers update, the same code covers more users; the report can say when a
  feature becomes safe for a given coverage target.

## 6. PR feedback

> **Built**: the GitHub Action comments only when minimums change, and since specs 004 and 005 the
> comment says how to fix each new feature and the estimated impact on users. The project's history is
> built for the next release: `history` lists the commits that moved a minimum, with the feature and line
> ([How the requirements moved](history.md)).

A GitHub Action that comments on pull requests only when the minimum requirements change:

> This PR raises the minimum Safari version from 15.4 to 16 (`toSorted` in `src/list/sort.ts:42`).
> Estimated impact: −1.9% of users. [What-if: polyfill →]

Trend lines over the project's history show when and why the requirements moved.

## 7. Beyond JavaScript

> **CSS shipped in 0.5.0, HTML in 0.6.0.** See [Stylesheets](css.md) and [HTML pages](html.md): CSS
> features, and HTML elements and attributes, with their own minimums by default, because unsupported styles
> and markup degrade instead of breaking; `css: "count"` and `html: "count"` count them. Inline scripts and
> styles of a page are analysed as JavaScript and CSS.

The same model (feature → per-browser minimum → limiting feature → location) applies to CSS
(`:has()`, container queries, nesting) and HTML (`<dialog>`, `popover`). MDN browser-compat-data and
web-features already cover both, so the report format and the manifest are designed to include them
later without breaking changes.

## 8. Any published site, from its address

> **Built for the next release**: `site example.com` and the web page of `serve`
> ([Checking a published site](sites.md)).

Give the tool an address instead of a project: it downloads the page, its scripts and stylesheets as a
browser would, and reports the browsers the site needs with the same table. Useful to check a site you
don't build, a competitor's, or your own production as it is served. A small server hosts a page where
anyone pastes an address; it only fetches public addresses, so it can be put on the internet.

## Positioning

Most compatibility *checking* already exists and is maintained. This project should reuse it, not
compete with it. Its own contribution is narrow: per-browser minimums with reasons, diffs across
revisions, and the manifest.

| Tool | What it does | How this project relates |
| --- | --- | --- |
| eslint-plugin-compat, eslint-plugin-es-x | Lint source against declared targets | Complementary: we tell you which targets to declare; they enforce them |
| eslint-plugin-baseline-js | Lints JS against a Baseline target using web-features | Candidate to reuse for detection and feature mapping |
| es-compat, es-check | Check a bundle against declared targets / an ES version | Yes/no answers; we compute the per-browser minimum and explain it |
| baseline-check, baseline-guard and similar CLIs | Report the Baseline status of a project | One coarse label; we report a version per browser, the cause, and changes per PR |
| fast-brake | Minimum ECMAScript version for some code | ES version, not browser versions; no explanation per browser |
| browserslist-generator | Browserslist from a list of features | Complementary: the step after detection; could produce our target-list export |
| Babel preset-env + core-js | Polyfills what declared targets lack | We verify the result after the build and report what is still missing |
| doiuse | Lints CSS against targets | Same model, for CSS; a possible future integration |
| Baseline / web-features | Defines feature availability across browsers | Our main data source and vocabulary; the manifest proposal is meant to build on it |

Nothing found in the prior-art review covers the PR diff of minimums or a publishable browser
compatibility manifest. Those are the two ideas worth the most effort.
