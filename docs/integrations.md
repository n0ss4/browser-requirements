# Build tool integrations

Add one plugin to your build and every production build ends with your minimum browsers. It can also fail
the build when the code needs more than the browsers you support, write report files, keep a library's
compatibility manifest up to date, and warn you during development.

The plugin only reads: it never changes your build's configuration, its output or the code it serves.
Anything the analysis can use from the build (source maps, esbuild's `metafile`) is yours to turn on;
without it the plugin still analyses what it can and tells you what is missing.

The plugin analyses exactly what the build emits, in memory, with the same rules as
`analyze <dist> --kind output` ([Analysing your build](build-output.md)). The report is the same one the CLI
would give on the same files, plus a `build` field naming the tool. Two differences, both because the
plugin knows what the bundler put in each file:

- A chunk made only of the bundler's own code (Vite's preload helper, for example) has no source to map
  to. The plugin counts its findings with origin `unknown`, as it does for bundler code inside other
  files; the CLI can't tell, and lists the file as `no-source-map`.
- Without source maps, the plugin still recognises bundled polyfill packages (core-js…) and bundled
  dependencies from the bundler's module list. The CLI only learns them from maps.
- The plugin analyses JavaScript chunks and [HTML pages](html.md) (Vite's `index.html`, html-webpack-plugin's
  pages), not CSS assets: run `analyze <dist> --kind output` for [stylesheets](css.md).

## Setup

One dev dependency, one line in your build config:

```bash
npm install --save-dev browser-requirements
```

| Build tool | Entry point | Versions |
| --- | --- | --- |
| [Vite](#vite) (also Nuxt, SvelteKit, Astro, React Router) | `browser-requirements/vite` | Vite 8 |
| [Rollup, Rolldown](#rollup-and-rolldown) | `browser-requirements/rollup` | Rollup 4, Rolldown 1 |
| [webpack](#webpack-and-rspack) | `browser-requirements/webpack` | webpack 5.90+ |
| [Rspack](#webpack-and-rspack) | `browser-requirements/rspack` | Rspack 2 |
| [esbuild](#esbuild) | `browser-requirements/esbuild` | esbuild 0.25+ |
| [Next.js](#nextjs) | `browser-requirements/next` | Next.js 16.5+ |

Bundlers are optional peer dependencies: an entry point never imports a bundler, so you only need the
one you already use. Angular's builder takes no plugins; see [Angular](#angular).

### Vite

```ts
// vite.config.ts
import { defineConfig } from 'vite';
import browserRequirements from 'browser-requirements/vite';

export default defineConfig({
  plugins: [browserRequirements()],
});
```

### Rollup and Rolldown

```js
// rollup.config.js (rolldown.config.js: the same)
import browserRequirements from 'browser-requirements/rollup';

export default { input: 'src/main.js', output: { dir: 'dist' }, plugins: [browserRequirements()] };
```

### webpack and Rspack

```js
// webpack.config.js (Rspack: import from 'browser-requirements/rspack', same options)
import BrowserRequirements from 'browser-requirements/webpack';

export default { plugins: [new BrowserRequirements()] };
```

### esbuild

```js
// build.mjs
import * as esbuild from 'esbuild';
import browserRequirements from 'browser-requirements/esbuild';

await esbuild.build({ entryPoints: ['src/main.ts'], bundle: true, outdir: 'dist', metafile: true, plugins: [browserRequirements()] });
```

esbuild tells plugins which files it wrote only through `metafile: true` (or keeps them in memory with
`write: false`). Without either, the plugin analyses nothing and says so.

## What you see after a build

By default (`summary: 'full'`) the build ends with the same text report as `analyze`:

```text
Minimum browser requirements (output, 1 file, BCD 8.1.12)

Browser              Minimum  Limited by                Where
Chrome               110      Array.prototype.toSorted  src/list/sort.js:2:31
Firefox              115      Array.prototype.toSorted  src/list/sort.js:2:31
Safari               16       Array.prototype.toSorted  src/list/sort.js:2:31
...

Baseline 2023 (widely available)
Guarded: 0 · Suppressed: 0 · Polyfilled: 1 · Skipped files: 0
```

Locations point at your original source when your build has [source maps](#source-maps), and at the
bundle otherwise. With `summary: 'line'` you get one line instead,
the same as `--format summary` on the CLI:

```text
✓ Runs on Chrome 110+ · Edge 110+ · Firefox 115+ · Safari 16+ · Safari on iOS 16+ · … (Baseline 2023 · limited by Array.prototype.toSorted)
```

`summary: false` prints nothing. Only the code that runs in the browser is analysed: server and SSR
outputs (Vite's server environments, webpack and Rspack `node` targets, esbuild `platform: 'node'` builds, Next.js server code) are left out and listed
in the report's `analyzed.build.excluded`.

## Options

Every entry point takes the same options. Configuration fields override
[`browser-requirements.config.json`](configuration.md) field by field; the file is still read.

| Option | Type | Default | What it does |
| --- | --- | --- | --- |
| `browsers`, `targets`, `ignore`, `includePolyfilled`, `suppressions`, `inherit`, `inheritDevDependencies` | as in the [config file](configuration.md#keys) | from the config file | Same meaning and validation as the config file. |
| `config` | `string \| false` | looked up in the project root | Path to a config file; `false` skips the lookup. |
| `summary` | `'full' \| 'line' \| false` | `'full'` (`'line'` for Next.js) | What is printed after a production build. |
| `report` | `{ json?, text?, markdown? }` | none | Report files to write, relative to the project root. |
| `check` | `boolean \| string` | `false` | Fail the build when the code needs more than the targets. A string is a browserslist query that replaces the targets. |
| `manifest` | `'write' \| 'check' \| false` | `false` | Write or check the package's [compatibility manifest](manifests.md) (libraries). |
| `guard` | `'write' \| 'check' \| false` | `false` | Write or check the [runtime guard](runtime-guard.md)'s data file and script. |
| `dev` | `boolean` | `false` | [Development warnings](#development-warnings). |
| `include` / `exclude` | `string[]` | every browser-facing JS output | Globs over output paths (root-relative). |
| `enabled` | `boolean` | `true` | `false` makes the plugin do nothing. So does the environment variable `BROWSER_REQUIREMENTS=off`. |
| `root` | `string` | the build tool's root | Project folder: locations and report files are relative to it. |

An unknown option or a wrong type stops the build when it starts, naming the option.

## Failing the build: `check`

```ts
browserRequirements({ check: true }) // targets from the config file or the project's browserslist config
browserRequirements({ check: 'safari >= 15.4, chrome >= 100' }) // or a query of its own
```

Targets come from the same places as for [`check` on the CLI](configuration.md#where-targets-come-from):
the `check` query, then `targets`, then the project's browserslist config, then browserslist's `defaults`.
When the code needs more, the build fails with the same explanation as the CLI:

```text
✗ Safari 15.4: needs 16
    Array.prototype.toSorted (Safari 16)
      src/list/sort.js:2:31  export const sorted = (xs) => xs.toSorted((a, b) => a - b);
1 target not met
```

Without `check`, declared targets that are not met are shown as warnings in the summary and the build
succeeds (`⚠ Safari 16 exceeds target 15.4 (Array.prototype.toSorted)`). If the analysis itself fails, the
build only fails when `check` is on: a check that did not run is never reported as passed.

To accept a finding, [suppress it](configuration.md#ignoring-findings) with a reason, as for the CLI.

## Report files

```ts
browserRequirements({ report: { json: 'reports/browsers.json', markdown: 'reports/browsers.md' } })
```

The JSON file follows [the report schema](reading-the-report.md#the-json-report) (1.3.0 or later), so it
works with `compare` and the [GitHub Action](ci.md) like a report from `analyze`.

## Library manifests

For a library built with one of these tools:

```ts
browserRequirements({ manifest: 'write' })  // updates browserRequirements in package.json after each build
browserRequirements({ manifest: 'check' })  // fails the build when it is out of date (for CI)
```

The result is the same as [`manifest --write` / `--check`](manifests.md) on the build output. Like the
CLI, the manifest describes only the package's own code.

## Runtime guard files

```ts
browserRequirements({ guard: 'write' })  // writes browser-requirements.json after each production build
browserRequirements({ guard: 'check' })  // fails the build when it is out of date (for CI)
```

The result is the same as [`guard --write` / `--check --kind output`](cli.md#guard) on the build output. The
paths, and whether a pre-app script is written too, come from [`guard` in the config
file](configuration.md#runtime-guard-files). Only these files are written: the build's output is unchanged.
See [Telling users their browser is too old](runtime-guard.md).

The files are computed from the finished build, so a build has already bundled the JSON and copied
`public/` when `guard: 'write'` updates them: **the build that writes them ships the previous version**.
Use `'write'` locally and commit the files, and `'check'` for the builds you deploy: a check that passes
means the files the build shipped match its code, and a stale file fails the build.

## Development warnings

```ts
browserRequirements({ dev: true })
```

With Vite's dev server, and with webpack or Rspack in `development` mode (dev server or watch), each of your
modules is read as it loads (webpack and Rspack: after each compilation, from the file on disk). When it
uses a feature above your targets, you get one warning in the terminal:

```text
[browser-requirements] Array.prototype.toSorted in src/list/sort.ts:42:18 needs Safari 16 (target 15.4)
```

- **Once per feature per session.** Reloading, or another module using the same feature, adds nothing.
- **Only with declared targets** (`targets`, `check` or a browserslist config). At startup, the dev server
  says which targets the hints use, or that they are off.
- Guarded, suppressed and polyfilled uses are not warned about. Uses the tool is not sure about say
  `(probable: receiver type unknown)`.
- Nothing is added to your build or to the code it serves: no loader, no extra code in the browser.
  Warnings never go through the bundler's own warnings, so webpack-dev-server's overlay never opens for
  them.

Limits: these are hints. Development code is not what ships: only your own modules are checked (never
`node_modules`), one module at a time, so a polyfill counts only from the moment its module has loaded.
Only `.js`, `.jsx`, `.ts`, `.tsx`, `.mjs`, `.cjs`, `.mts` and `.cts` files are checked, not Vue or Svelte
components. esbuild has no development warnings. The production build is the authoritative answer.

## Source maps

The plugin never turns source maps on. When your build already emits them, they are used as they are and
left untouched. Without them the minimums are still right, and bundled polyfills (core-js and the other
[known packages](build-output.md#polyfills)) are still recognised from the bundler's module list, so
`check` does not fail for features they cover. What is lost:

- findings show build locations (`dist/assets/index-3f2a.js:1:20481`), with origin `unknown`;
- inline suppressions do not apply (minifiers remove comments), and neither do config suppressions or
  `ignore` patterns limited to source paths (`src/…`). Config suppressions by feature still apply.

The full summary says how many files had no map, and a failed `check` says that its locations are the
build's and how to find the code (`browser-requirements analyze src`, which reads your sources).
Next.js is the exception: the adapter has no module list, so bundled polyfills need maps there. If you want maps, turn them on in your build tool, and
keep the `.map` files out of what you deploy: they contain your source code. Hidden maps (not referenced
from the bundles) are the usual choice:

| Build tool | Hidden source maps |
| --- | --- |
| Vite (and Nuxt, SvelteKit, Astro, React Router) | `build: { sourcemap: 'hidden' }` (Nuxt: `sourcemap: { client: 'hidden' }`) |
| Rollup, Rolldown | `output: { sourcemap: 'hidden' }` |
| webpack, Rspack | `devtool: 'hidden-source-map'` |
| esbuild | `sourcemap: 'external'` |

Hidden maps are still files in the output folder; delete them after the build, or leave them out of the
upload, if your host would serve them.

## Frameworks

### Next.js

Next.js builds with Turbopack by default, which takes no plugins, so the integration is a
build adapter (`adapterPath`):

```js
// next.config.mjs
export default {
  adapterPath: 'browser-requirements/next',
};
```

Findings point at `.next/static` unless your Next.js build emits browser source maps
(`productionBrowserSourceMaps`). Next.js serves those maps publicly; if you turn them on for the
analysis, delete `.next/static/**/*.map` after the build.

Next.js loads adapters by path, so the options go in `browser-requirements.config.json`, under `next`:

```json
{
  "targets": "safari >= 15.4",
  "next": { "summary": "line", "check": true, "report": { "json": "browsers.json" } }
}
```

`next` accepts `summary`, `check`, `report` and `adapter`. If you already use an adapter (for your host,
say), name it in `adapter` and it is called after this one:

```json
{ "next": { "adapter": "@my-org/next-adapter" } }
```

Only the client code in `.next/static` is analysed. Next.js's legacy polyfills, which load only in browsers
without module support, are left out.

### Nuxt

```ts
// nuxt.config.ts
import browserRequirements from 'browser-requirements/vite';

export default defineNuxtConfig({
  vite: { plugins: [browserRequirements({ summary: 'line' })] },
});
```

### SvelteKit

```js
// vite.config.js
import { sveltekit } from '@sveltejs/kit/vite';
import { defineConfig } from 'vite';
import browserRequirements from 'browser-requirements/vite';

export default defineConfig({ plugins: [sveltekit(), browserRequirements({ summary: 'line' })] });
```

### Astro

```js
// astro.config.mjs
import { defineConfig } from 'astro/config';
import browserRequirements from 'browser-requirements/vite';

export default defineConfig({ vite: { plugins: [browserRequirements({ summary: 'line' })] } });
```

### React Router

```js
// vite.config.js
import { reactRouter } from '@react-router/dev/vite';
import { defineConfig } from 'vite';
import browserRequirements from 'browser-requirements/vite';

export default defineConfig({ plugins: [reactRouter(), browserRequirements({ summary: 'line' })] });
```

In all four, the client and server builds produce one report about the client code; server code never
raises a minimum.

### Angular

Angular's application builder takes no plugins, so run the CLI after `ng build`, on the browser output:

```json
{
  "scripts": {
    "build": "ng build && browser-requirements analyze dist/my-app/browser --kind output --format summary"
  }
}
```

Use `check` instead of `analyze` to fail the build (`browser-requirements check dist/my-app/browser --kind
output`). Findings point at your source only when the production build emits source maps (in
`angular.json`, `"sourceMap": { "scripts": true, "hidden": true }`); delete the `.map` files from the
browser output after the analysis so they are not deployed.

## Performance

The analysis runs once per build, after the output is written to memory. On a generated app of about 5 MB
of source it adds well under the 10% (or 3 seconds) the project allows; `pnpm bench --integrations`
measures it on your machine.
