# Research: Build Tool Integrations

Decisions for [plan.md](plan.md). Versions checked on 2026-12-06: Vite 8.4 (bundles with Rolldown 1.x),
Rollup 4.70, Rolldown 1.4, webpack 5.113, Rspack 2.3, esbuild 0.28, Next.js 16.5, Nuxt 4.7,
SvelteKit 3.5, Astro 7.4, Angular (`@angular/build`) 22.3, React Router 8.5, unplugin 3.7.

Items marked **spike** are decided, but the first implementation task must confirm them on a fixture
before the rest is built on them.

## R1. One engine path for disk and memory

- **Decision**: split `analyze()` into three internal steps: *collect units* (file name, code, optional
  source-map JSON and its directory), *analyse units* (the current per-file loop, unchanged), *assemble the
  report*. `analyze()` collects units from disk; a new public `analyzeOutput()` receives units from a build
  tool. `loadSourceMap()` is split into *locate* (disk lookup, as today) and *decode* (`decode(json, mapDir,
  root)`, already a separate function), so an in-memory map goes through the same normalization.
- **Rationale**: FR-003 asks for results identical to `analyze --kind output`. Sharing every step after
  "read the bytes" makes that true by construction, and the equivalence test (SC-002) only guards the
  collection step.
- **Alternatives considered**: writing chunks and maps to a temporary directory and calling `analyze()`
  (doubles I/O on large builds, and paths in the report would point at the temp directory); a second,
  bundler-specific analysis loop (would drift from the CLI).

## R2. Unit paths and the analysis root

- **Decision**: the root is the build's project directory (Vite/Rollup: `config.root` or `process.cwd()`;
  webpack/Rspack: `compiler.context`; esbuild: `absWorkingDir` or `process.cwd()`). Each chunk's file name
  is its output path made relative to that root (`dist/assets/index-3f2a.js`), and its map directory is the
  directory the map would be written to. Units are sorted by file name.
- **Rationale**: the report then matches running `browser-requirements analyze dist --kind output` from the
  project directory, byte for byte except `analyzed.build` (R9). Source paths in maps resolve exactly as
  they do from disk (research 001, R17).

## R3. Hand-written hosts, not unplugin

- **Decision**: three small hosts sharing one core: a **Rollup-API plugin** (Rollup, Vite, Rolldown), a
  **webpack-API plugin** (webpack and Rspack, which implement the same `Compiler`/`Compilation` hooks), and
  an **esbuild plugin**. No bundler is a runtime dependency: hosts receive the bundler through its API
  objects (`compiler.webpack` / `compiler.rspack`), and bundlers are optional peer dependencies used for
  types only.
- **Rationale**: the work happens at the *output* stage (final chunks and maps), where every bundler's API
  is different; unplugin's shared hooks cover the *transform* stage and would only route us to the same
  bundler-specific escape hatches, while adding a runtime dependency. Rollup's plugin interface already
  covers three hosts, and webpack's covers two.
- **Alternatives considered**: unplugin (see above; reconsider if more hosts such as Farm are requested);
  one package per bundler (more releases to keep in sync with the engine; spec assumption says one package).

## R4. Source maps the build does not emit (FR-002)

- **Decision (2026-12-07, replaces the first one)**: the integrations never turn maps on. The build's own
  maps are used as they are (Rollup/Rolldown/Vite `chunk.map`, webpack/Rspack map assets, esbuild map files
  or `outputFiles`); without them the analysis runs on the emitted code alone: right minimums, build
  locations, origin `unknown`, files listed in `unmapped`, and the full summary says what is lost and that
  `.map` files should stay out of the deploy if the project turns them on.
- **Rationale**: policy FR-002a, set by the project owner: browser-requirements is an analyser; the build's
  configuration, output and served code are the project's. Generating maps inside the build also risked
  publishing them (other plugins and the output folder could see them).
- **What was tried before**: hidden maps forced in `outputOptions` / `SourceMapDevToolPlugin` / esbuild's
  `sourcemap`, then removed before the output was written; then the same behind an opt-in
  `generateSourceMaps` option. The forcing worked (spike T005) but changed the build: Vite needed
  `build.sourcemap` changed for Vue's plugin, which made React Router warn about maps it would never ship.
  Both versions are gone.
- **Source paths rewritten for the deploy folder** (Nuxt's `sourcemapPathTransform` writes paths for
  `.output/public` while the map is analysed in `.nuxt/dist/client`): the host used to wrap the build's
  transform to learn the real paths; it now leaves it alone, and the engine (`normalizeSource`) looks for a
  relative source that does not exist from the map's folder upwards, without its leading `../`, as it does
  for Turbopack. Read-only, and the CLI gets the same result.

- **Bundled polyfills without maps (2026-12-07)**: without maps, core-js and the other known polyfill
  packages were not recognised, so `check` could fail in CI for features they cover. Every host reports
  which modules each output contains, read only: Rollup/Rolldown/Vite `chunk.modules` (rendered length > 0)
  or `chunk.moduleIds`, webpack/Rspack `chunkGraph.getChunkModulesIterable(chunk)` (concatenated modules
  expanded), esbuild `metafile.outputs[…].inputs` (bytes in output > 0; needs the project's `metafile`).
  The engine takes them as `OutputUnit.modules`, only for files without a map, and recognises polyfill
  packages and bundled dependencies from them exactly as from a map's sources. Verified on all six hosts
  with a core-js module that no install pattern matches. Not available to the CLI or the Next.js adapter.
- **`ignore` over original sources (2026-12-07)**: in build analysis `ignore` matched only output paths, so
  `src/legacy/**` had no effect. It now also drops findings and polyfills whose mapped source matches
  (and modules, without maps), in the CLI and the plugins alike.

## R5. Which outputs are browser-facing (FR-015)

- **Decision**:
  - Vite: analyse only environments whose `consumer` is `'client'` (Vite environment API); skip SSR
    environments. Nuxt, SvelteKit, Astro and React Router all build their client through such an environment.
  - Rollup / Rolldown direct use: everything is analysed; an `include`/`exclude` option narrows it.
  - webpack / Rspack: skip compilations whose `target` is node-like (`node*`, `async-node*`,
    `electron-main`, `electron-preload`); analyse `web`, `webworker`, `browserslist*` and `electron-renderer`.
  - esbuild: skip when `platform` is `'node'`.
- Every skipped output is recorded with its reason (R9).

- **Spike outcome (T005)**: Vite 8 exposes `this.environment.name` and `this.environment.config.consumer`
  in `generateBundle`: `client:client` for the default build, `ssr:server` for `build.ssr`. Confirmed.
  In an app build (`builder: {}`), Vite 8's default `builder.buildApp` does nothing and the environments
  are built *after* every plugin `buildApp` hook, so an `order: 'post'` hook runs before any output exists.
  The Vite plugin first built the environments itself; under FR-002a it no longer drives the build: when
  none is built at its `buildApp` hook, it waits for Vite to build them and analyses after the last one's
  `closeBundle`; when a framework's `builder.buildApp` built them, it analyses at once.

- **Framework fixtures outcome (T039–T046)**: all six fixtures report Safari 16 limited by the app's
  `toSorted`, with none of their server-only code. What they revealed, and what changed:
  - **Nuxt 4.7** runs two plain `vite.build()` calls (client, then SSR) although it sets `config.builder`,
    so "is this an app build" is now decided by a `buildApp` hook having run (a `pre` hook sets it), not by
    `config.builder`. The client run ends after the client output; the SSR output then has no run to join,
    so Nuxt reports list no `server-output` exclusions. Nuxt lowers Vite's log level to `warn`; the summary
    then goes straight to stdout (never when `silent`). Nuxt points Vite's `root` at `app/`: report files and
    locations are relative to the closest `package.json` above Vite's root. Its client build sets
    `build.sourcemap: false` and writes map sources for `.output/public` through `sourcemapPathTransform`.
    With the project's own maps (`sourcemap: { client: 'hidden' }`), those paths are resolved by the engine
    (R4); without them, findings show build locations.
  - **SvelteKit 3** takes its config through `sveltekit({...})`; `svelte.config.js` is an error. Its adapters
    fail on Node 25 in 3.5 (`styleText('grey')`), so the fixture builds without one.
  - **Next.js 16.5** (Turbopack): sources are `turbopack:///[project]/…`, relative to Turbopack's root, so
    they resolve from the closest ancestor where the file exists. `polyfillFiles` in `build-manifest.json`
    are `<script nomodule>` core-js bundles that module browsers never run: excluded with reason
    `nomodule-polyfill`. Next.js's own runtime still raises Safari to 16.4 (class static blocks).
  - **Angular 22**: the documented post-build CLI step works as decided in R6.
  - **Feature detection in framework runtimes** (spec 001's guard rule, R6 there, extended with fixtures in
    `tests/fixtures/guarded/`): early exits (`if (!X.m) return;` guards the rest of the block); flags
    (`const ok = typeof X.m === 'function'`, also `var` and template literals); functions referenced only
    where a check holds (devalue's `native ? decode_native : …`); stored reads used only behind tests of the
    variable (Vue's `const tt = … && window.trustedTypes`, Nuxt's `navigator.connection`, nostics'
    `captureStackTrace?.()`); optional-chained reads (`navigator.connection?.saveData`); `!c || c.m`; and
    companions: a check on one member covers members of the same web-features feature with identical
    support (devalue checks `fromBase64`, calls `toBase64`). Bindings are resolved through scope analysis
    (declared once, never reassigned, not exported).

## R6. Frameworks whose build cannot host a plugin (FR-016)

- **Next.js**: its default bundler (Turbopack) accepts no webpack or Vite plugins. Next.js 16.5 has a
  stable build adapter API (`adapterPath` in `next.config`, or `NEXT_ADAPTER_PATH`) whose
  `onBuildComplete` receives the build's outputs, including `staticFiles`. **Decision**: ship
  `browser-requirements/next` as a Next.js adapter that analyses the client chunks under `.next/static`
  after `next build`, prints the summary and honours the gate by throwing. Because a project can set only
  one `adapterPath` (deployment platforms use it too), the adapter accepts an optional `adapter` to
  delegate to, and calls its hooks after ours. Source maps: only used when the project already emits them
  (`productionBrowserSourceMaps`); otherwise findings keep build locations with origin `unknown` and the
  existing unmapped warning, and the docs say how to enable hidden maps. Forcing maps would leave stale
  `sourceMappingURL` comments in deployed files.
- **Angular**: the application builder (esbuild) accepts no plugins without third-party builders.
  **Decision**: documented post-build step `ng build && browser-requirements analyze dist/<app>/browser
  --kind output --format summary`, with `--check` for the gate. No Angular-specific code.
- **Alternatives considered**: `next build --webpack` with the webpack plugin (not the default build, so it
  would miss most Next.js users); wrapping `next.config` with `withBrowserRequirements()` (cannot run after
  the build).

## R7. Output and the one-line summary (FR-006, FR-007)

- **Decision**: add a `'summary'` format to `formatReport` and `--format summary` to `analyze` and `check`:
  one line, for example `✓ Runs on Chrome 110+ · Edge 110+ · Firefox 115+ · Safari 16+ (Baseline 2023 ·
  limited by Array.prototype.toSorted)`, plus a second line only when there are warnings (exceeded targets,
  unmapped files, invalid manifests). Integrations print the existing `text` report by default (`summary:
  'full'`) and the one line with `summary: 'line'`; the Next.js adapter uses the line by default to sit
  next to Next's own summary. Text goes through the host's logger where it has one (Vite `config.logger`,
  webpack infrastructure logger), else stdout. `report: { json?, text?, markdown? }` writes files.
- **Rationale**: tool-first principle: the new output is also a CLI format and a library format.

## R8. The gate and errors (FR-011 – FR-013)

- **Decision**: `check: true` (or a target query string) resolves targets with `resolveTargets()` and runs
  `checkTargets()`. Violations fail through the host: Rollup `this.error()` in `generateBundle`, webpack
  `compilation.errors.push(new WebpackError(...))`, esbuild `onEnd` returning `errors`, Next.js adapter
  throwing from `onBuildComplete`. The message is the `check` text output. With `check` off, violations
  are printed as warnings. An exception inside the integration is a warning when `check` is off and a
  build error ("browser requirements could not be checked: …") when it is on.

## R9. Report schema: `analyzed.build` (minor, 1.2.0 → 1.3.0)

- **Decision**: add an optional `analyzed.build` object: `{ tool, environment?, excluded: { file,
  reason }[] }`, where `tool` is `vite | rollup | rolldown | webpack | rspack | esbuild | next` and
  `reason` is `server-output | not-javascript | excluded-by-option`. Absent in CLI reports.
- **Rationale**: FR-008/FR-015 ask the report to say what was analysed and skipped. `skipped` keeps its
  meaning (files that could not be analysed). Adding an optional field is a minor version (constitution V).

## R10. Development warnings (FR-017 – FR-019)

- **Decision**: analyse each project module (never `node_modules`) as **source** when the dev server loads
  it, compare its counting findings with the resolved targets, and warn once per feature per session (a
  `Set` of feature ids on the plugin instance).
  - Vite: a `transform` hook with `enforce: 'pre'` and `apply: 'serve'` that reads the code and always
    returns `null` (the module is never changed), so the code is the original source (the parser handles
    TS/JSX) and locations need no map.
  - webpack / Rspack (dev server or `watch` in `development` mode): `compilation.hooks.finishModules`;
    each project module whose file changed since the last check is read from disk (its original source).
    Nothing is added to the build (no loader, no rule).
  - esbuild: no development warnings (no HMR client or dev-server lifecycle to attach to); documented.
  - Terminal only: the host logger. Never pushed to the bundler's warnings, because webpack-dev-server
    shows warnings in its overlay by default (FR-019).
  - **Changed 2026-12-07** (FR-002a): the first version also put each warning in the browser console, by
    appending one `console.warn(...)` to the served module, and used a pre-loader added to `module.rules`
    for webpack and Rspack. Both changed the build and were removed.
- **Rationale**: source analysis of the module is the same code path as `analyze` in source mode, so a
  warning means the same as a CLI finding. Development output is not the shipped output, so warnings say
  "development hint" once at startup (spec assumption).

## R11. Library manifests from the build (FR-009)

- **Decision**: `manifest: 'write' | 'check'` runs `createManifest(report)` and `writeManifest()` (or
  `manifestDiff()` for `check`, failing like the gate) on the package's `package.json` after the build.

## R12. Disabling and configuration (FR-004, FR-010)

- **Decision**: options are the `Config` fields (`browsers`, `targets`, `ignore`, `includePolyfilled`,
  `suppressions`, `inherit`, `inheritDevDependencies`) plus integration options (`config` path, `summary`,
  `report`, `check`, `manifest`, `dev`, `include`, `exclude`, `enabled`). Inline options override the
  config file field by field. `enabled: false` or `BROWSER_REQUIREMENTS=off` turns the integration into a
  no-op. In `development` builds (not dev server) it is silent unless `dev` is on. The Next.js adapter is
  loaded by path and takes no arguments, so its options live in a new `next` object of the configuration
  file (config schema minor change).

## R13. Testing

- **Decision**:
  - Unit: the core (options merge, target checks, summary format, dedupe of dev warnings) without bundlers.
  - Integration (in `pnpm test`): one fixture app (`tests/fixtures/integrations/app`, the `toSorted`
    incident plus a dependency and a polyfill) built with each host through its JS API: Vite, Rollup,
    Rolldown, webpack, Rspack, esbuild. Each test asserts the summary and checks equivalence with
    `analyze --kind output` on the same build with maps written (SC-002). Bundlers are devDependencies.
  - Frameworks (separate CI job, not in `pnpm test`): `tests/frameworks/<name>/` minimal apps with their
    own `package.json`, built in CI for Next.js, Nuxt, SvelteKit, Astro, Angular and React Router. Each
    has `toSorted` in client code and a newer feature only in server code (SC-004).
  - Dev warnings: start the Vite dev server and webpack/Rspack in watch mode programmatically, load a module,
    assert one terminal warning and an unchanged module, load again, assert no second warning.
  - Performance: extend `scripts/bench.ts` to time a fixture build with and without the integration (SC-003).
- **Rationale**: constitution VI; framework installs are too heavy for every `pnpm test` run.
- **Benchmark outcome (SC-003, 2026-12-07, re-run after the read-only change)**: `pnpm bench --integrations` on an Apple Silicon laptop,
  Node 25.8, medians of 5 production builds per side. The large app is generated by the script: 400
  modules, a ~4.9 MB build, ~166,000 findings (much denser than real code).

  | App | Host | Without | With | Added | Allowed |
  | --- | --- | --- | --- | --- | --- |
  | fixture | Vite 8 | 0.004 s | 0.005 s | < 0.01 s | 3 s |
  | fixture | webpack 5 | 0.07 s | 0.06 s | < 0.01 s | 3 s |
  | large | Vite 8 | 0.23 s | 2.41 s | 2.19 s | 3 s |
  | large | webpack 5 | 9.26 s | 11.30 s | 2.04 s | 3 s |

  SC-003 holds, with little margin on the large app: the cost is the analysis itself (~2 s for 5 MB,
  the same as `analyze --kind output` on the files), so it grows with output size; a ~9 MB build of the
  same app adds ~4 s. The first run also found a stack overflow (`push(...findings)` on a file with
  more than ~120,000 findings) in the shared engine, fixed with a regression test in
  tests/integration/analyze-output.test.ts.
