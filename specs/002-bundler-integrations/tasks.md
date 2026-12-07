---

description: "Task list for Build Tool Integrations (spec 002)"
---

# Tasks: Build Tool Integrations

**Input**: Design documents from `specs/002-bundler-integrations/`

**Prerequisites**: [plan.md](plan.md), [spec.md](spec.md), [research.md](research.md),
[data-model.md](data-model.md), [contracts/integrations.md](contracts/integrations.md), [quickstart.md](quickstart.md)

**Tests**: Included and mandatory. Constitution principle VI: tests are written first and must fail before
the implementation. Bundler tests build real fixtures through each bundler's JS API; no network.

**Organization**: Tasks are grouped by user story. Within each phase, test tasks come first.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependency on unfinished tasks)
- **[Story]**: User story the task belongs to (US1–US4)
- Paths are relative to the repository root

## Conventions used by every task

- Same as spec 001: TypeScript 7 strict, ESM, `.js` extensions in relative imports, `import type` for types,
  Vitest under `tests/`, BCD keys as feature ids, 1-based `{ file, line, column }` with POSIX root-relative
  paths, deterministic output (no timestamps, no absolute paths, stable sorting).
- **Never import a bundler at runtime** from `src/integrations/*`: use `import type` only, and reach bundler
  classes through the objects the host passes in (`compiler.webpack`, `compiler.rspack`, `this` in Rollup hooks).
- Integration code only reads the build (FR-002a, policy since 2026-12-07): it never changes the build tool's
  configuration, its emitted or served code, or drives the build, and adds no output files except the
  `report`/`manifest` files the user asked for. Its options only change browser-requirements' own behaviour.
- Every behaviour difference between an integration report and `analyze --kind output` on the same files is a
  bug (FR-003), except `analyzed.build` and chunks made only of virtual modules (contracts/integrations.md).

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: dependencies, package layout, fixture app

- [X] T001 Add devDependencies `vite@^8`, `rollup@^4`, `rolldown@^1`, `webpack@^5.90`, `webpack-dev-server@^5`, `@rspack/core@^2`, `@rspack/dev-server@^2` (webpack and Rspack ship their own types); bump `esbuild` to `^0.28`; add the same bundlers plus `next@>=16.5` as optional `peerDependencies` with `peerDependenciesMeta.<name>.optional: true` in package.json; run `pnpm install` and commit pnpm-lock.yaml
- [X] T002 Add subpath exports `./vite`, `./rollup`, `./webpack`, `./rspack`, `./esbuild`, `./next` (each `{ types: ./dist/integrations/<name>.d.ts, default: ./dist/integrations/<name>.js }`) in package.json, and create empty modules `src/integrations/{core,dev,rollup,vite,webpack,webpack-loader,esbuild,next}.ts` exporting nothing yet so `pnpm build` passes
- [X] T003 [P] Create the fixture app `tests/fixtures/integrations/app/` in plain JavaScript (so Rollup and webpack need no loaders): `package.json` (name `integrations-app`, private), `src/main.js` importing `./list/sort.js`, `late-dep`, `./guarded.js` and `./polyfills.js` (hand-written `Array.prototype.at` install); `src/list/sort.js` using `toSorted` on line 2; `src/guarded.js` with a `'findLastIndex' in Array.prototype` check; `src/server-only.js` using `Iterator.prototype.toArray` (imported only by `src/server.js`); `index.html` loading `src/main.ts`; `node_modules/late-dep/{package.json (version 1.0.0),index.js using findLast}` committed as fixture files (reuse the pattern of `tests/fixtures/ship`)
- [X] T004 [P] Add a test helper `tests/integration/integrations/helpers.ts`: `copyFixture()` into a temp dir under `os.tmpdir()`, `captureLogs()` for stdout/stderr and a logger stub, `readReport(dir)`, and `cliReport(dir, outDir)` that runs `analyze <outDir> --kind output --format json` with `tests/integration/cli.ts`

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: spike, engine split, shared integration core. No user story can start before this phase ends.

- [X] T005 Spike (research R4, R5): in `scripts/spike-integrations.ts`, build the fixture with Vite 8, Rollup, Rolldown, webpack, Rspack and esbuild with source maps **off**, applying the R4 technique for each, and print for each: chunk count, whether every chunk has a map, the map assets/files left in the output (must be none), and whether emitted code is byte-identical to a build without the technique; for Vite also print each environment's `config.consumer`. Record the outcome (confirmed or the alternative chosen) as a "Spike outcome" paragraph under R4 and R5 in specs/002-bundler-integrations/research.md, then delete the script
- [X] T006 [P] Write failing unit tests in tests/unit/units.test.ts: `OutputUnit` collection sorts by `file`; a unit with `map: null` yields `unmapped` reason `no-source-map`; a unit whose `map` is a parsed object and one whose `map` is JSON text give identical findings; `mapDir` defaults to the directory of `file`
- [X] T007 [P] Write a failing equivalence test in tests/integration/analyze-output.test.ts: build `tests/fixtures/ship` sources (or reuse its committed build) and assert `analyzeOutput({ root, units })` built from the files and their `.map` files deep-equals `analyze({ paths: [outDir], kind: 'output', root })`
- [X] T008 Split `loadSourceMap` in src/analysis/sourcemaps.ts into `locateSourceMap(file, code, root)` (disk lookup, returns `{ json, mapDir } | { unmapped }`, same reasons as today) and the existing `decode(json, mapDir, root)` exported; `decode` also accepts an already parsed object. `loadSourceMap` stays as `locate` + `decode` so current callers are unchanged
- [X] T009 Create src/analysis/units.ts: `interface OutputUnit { file: string; code: string; map?: string | object | null; mapDir?: string }` ("`file`: Output path relative to `root`, POSIX separators. Unique within a call."; "`map`: `null` → treated as 'no source map'"; "`mapDir`: Default: directory of `file`"), `sortUnits()`, and `unitsFromDisk(files, root)` that reads code and leaves map lookup to `locateSourceMap`
- [X] T010 Refactor src/analysis/analyze.ts into `collect` → `analyseUnits(units, ctx)` (the current per-file loop body, unchanged, taking the map from the unit when present and from `locateSourceMap` otherwise) → `assembleReport(...)`; `analyze()` keeps its signature and output; add `export async function analyzeOutput(options: Omit<AnalyzeOptions, 'paths' | 'kind'> & { units: OutputUnit[]; build?: BuildInfo }): Promise<Report>` that always uses kind `output` and throws `ConfigError` on duplicate `file`; make T006 and T007 pass and keep the whole existing suite green
- [X] T011 Add `BuildTool = 'vite' | 'rollup' | 'rolldown' | 'webpack' | 'rspack' | 'esbuild' | 'next'`, `ExcludedOutput { file; reason: 'server-output' | 'not-javascript' | 'excluded-by-option' }`, `BuildInfo { tool; environment?; excluded: ExcludedOutput[] }` and optional `analyzed.build?: BuildInfo` in src/model/types.ts; bump `REPORT_SCHEMA_VERSION` to `'1.3.0'`; set `analyzed.build` in `assembleReport` only when given
- [X] T012 [P] Update schemas/report-1.json (the file the contract tests read) to 1.3.0 with the optional `analyzed.build` object (`tool` enum, `environment` string, `excluded` array of `{ file, reason enum }`, `additionalProperties: false`); extend tests/contract/report-schema.test.ts with a report that has `analyzed.build`
- [X] T013 Export `analyzeOutput` and the types `OutputUnit`, `BuildInfo`, `BuildTool`, `ExcludedOutput` from src/index.ts
- [X] T014 [P] Write failing unit tests in tests/unit/integrations/core.test.ts for options: inline Config fields override the config file field by field; `config: false` skips lookup; unknown keys and wrong types throw `ConfigError` naming the key; `enabled: false` and `BROWSER_REQUIREMENTS=off` make `isEnabled()` false; defaults are `summary: 'full'`, `check: false`, `manifest: false`, `dev: false`
- [X] T015 Implement in src/integrations/core.ts: `IntegrationOptions` (data-model.md table), `resolveOptions(options, root)` (validation via `validateConfig` for Config fields plus integration fields), `isEnabled()`, and `class BuildRun { tool; root; units; excluded; addedMaps; addUnit(); exclude(file, reason); }` with include/exclude glob filtering through `globToRegExp` from src/analysis/files.ts; make T014 pass

**Checkpoint**: `analyzeOutput()` gives CLI-identical reports from memory; options and BuildRun ready.

---

## Phase 3: User Story 1 - See the minimum browsers at the end of every production build (Priority: P1) 🎯 MVP

**Goal**: every production build with an integration ends with the minimums, the limiting feature and its
original location; report files on request; library manifests from the build.

**Independent Test**: build the fixture with each host, maps off, no other options; output ends with Chrome
110, Firefox 115, Safari 16 limited by `toSorted` at `src/list/sort.ts:<line>`, no `.map` in the output, and
the JSON report equals the CLI's on the same build (quickstart US1).

### Tests for User Story 1

- [X] T016 [P] [US1] Write failing unit tests in tests/unit/summary.test.ts for `formatReport(report, 'summary')`: one line `✓ Runs on Chrome 110+ · … (Baseline 2023 · limited by Array.prototype.toSorted)` for the incident report; `not supported` browsers rendered as `Browser ✗`; null minimum rendered as `any`; a second line only when there are unmapped files, invalid manifests or exceeded targets passed in options; no ANSI codes unless `color: true`
- [X] T017 [P] [US1] Write failing tests in tests/integration/integrations/rollup.test.ts (Rollup and Rolldown, parametrized): build the fixture with `browserRequirements()` and `sourcemap: false`; assert the captured summary, that no `.map` asset is in the output, that emitted chunk code equals a build without the plugin, and (with `report: { json: 'br.json' }`) equality with `cliReport()` on a second build with `sourcemap: true`, ignoring `analyzed.build`; `analyzed.build.tool` is `rollup`/`rolldown`
- [X] T018 [P] [US1] Write failing tests in tests/integration/integrations/vite.test.ts: same assertions as T017 through `vite.build()` (Vite 8); additionally with `build.ssr`/an SSR environment the SSR outputs are in `analyzed.build.excluded` with reason `server-output` and `Iterator.prototype.toArray` is absent; the summary goes through `config.logger.info`
- [X] T019 [P] [US1] Write failing tests in tests/integration/integrations/webpack.test.ts (webpack and Rspack, parametrized, `devtool: false`): same assertions as T017; a `target: 'node'` compilation and a `mode: 'development'` build are left alone (each compiler has its own plugin instance, so a server compiler cannot add exclusions to the client's report); summary on stdout (the infrastructure logger prefixes every line)
- [X] T020 [P] [US1] Write failing tests in tests/integration/integrations/esbuild.test.ts: `write: true` and `write: false`, `sourcemap` off; same assertions as T017; `platform: 'node'` builds are excluded entirely (`server-output`); no `.map` file on disk and none in `outputFiles` afterwards
- [X] T021 [P] [US1] Write failing tests in tests/integration/integrations/manifest.test.ts: with `manifest: 'write'` a Rollup library build writes `browserRequirements` to the fixture's package.json equal to `browser-requirements manifest --write` on the same output; `manifest: 'check'` passes when equal and fails the build with the `manifest --check` diff when not
- [X] T022 [P] [US1] Write failing tests in tests/integration/integrations/lifecycle.test.ts: a build that fails before output prints nothing; `enabled: false` leaves sourcemap options untouched; two builds with the same plugin instance (as in watch mode) print two summaries; a Vite build with client + SSR environments prints one summary per run; an exception inside the analysis (forced through a broken `config`) is a warning and the build succeeds

### Implementation for User Story 1

- [X] T023 [US1] Implement src/output/summary.ts (`reportToSummary(report, { color?, warnings? })`) and add `'summary'` to `formatReport` in src/output/index.ts; make T016 pass
- [X] T024 [US1] Add `--format summary` to `analyze` and `check` in src/bin/cli.ts (choices list and help text); `check --format summary` passes its violations as warnings to `reportToSummary`; extend tests/integration/cli-analyze.test.ts and tests/integration/cli-check.test.ts with one case each
- [X] T025 [US1] Implement `finishRun(run, options, log)` in src/integrations/core.ts: one `analyzeOutput()` call with `build: { tool, environment?, excluded }`, print `formatReport(report, 'text')` for `summary: 'full'` or `'summary'` for `'line'` (nothing for `false`), write `report.json|text|markdown` files relative to root (JSON and text via `formatReport`; Markdown via a new `reportToMarkdown(report)` in src/output/markdown.ts, a heading plus the browsers table with minimum, limited by and location, the Baseline line and the counts, with unit tests in tests/unit/markdown-report.test.ts written first), handle `manifest` with `createManifest`/`writeManifest`/`manifestDiff`, and catch analysis errors into a warning `browser requirements: analysis failed: <message>`
- [X] T026 [US1] Implement the Rollup-API host in src/integrations/rollup.ts: `browserRequirements(options)` returning `{ name: 'browser-requirements', outputOptions, generateBundle, closeBundle? }`; in `outputOptions` set `sourcemap: 'hidden'` when off and record it; in `generateBundle(outputOpts, bundle)` add each `type: 'chunk'` with `.js|.mjs|.cjs` file name as a unit (`file` = `path.relative(root, path.join(outputOpts.dir ?? path.dirname(outputOpts.file), fileName))`, `map` = `chunk.map`), exclude other entries with `not-javascript` only for JS-like assets, delete the `.map` assets we caused, then `finishRun`; detect Rolldown via `this.meta.rolldownVersion` for `tool`; follow the T005 spike outcome; make T017 pass
- [X] T027 [US1] Implement src/integrations/vite.ts: wraps the Rollup host, `apply: 'build'` for the summary part, root from `configResolved` (`config.root`), logger from `config.logger`, environment-aware collection (skip environments whose `config.consumer !== 'client'`, recording their chunks as `server-output`), and a single `finishRun` per build run after the last environment (`buildApp`/`closeBundle` ordering per the T005 spike); make T018 pass
- [X] T028 [US1] Implement the webpack-API host in src/integrations/webpack.ts: `class BrowserRequirementsPlugin { constructor(options); apply(compiler) }`; detect Rspack via `compiler.rspack`; skip (and record `server-output`) when `compiler.options.target` is node-like (`node*`, `async-node*`, `electron-main`, `electron-preload`); when `devtool` is false apply `new (compiler.webpack ?? compiler.rspack).SourceMapDevToolPlugin({ filename: '[file].map', append: false })`; in `thisCompilation` → `processAssets` at `PROCESS_ASSETS_STAGE_ANALYSE` collect JS assets and their maps, delete map assets we caused, `finishRun` (log through `compiler.getInfrastructureLogger('browser-requirements')`); root = `compiler.context`; export it as default and `browserRequirements` from src/integrations/webpack.ts and re-export from a `src/integrations/rspack.ts` entry (add `./rspack` mapping accordingly); make T019 pass
- [X] T029 [US1] Implement the esbuild host in src/integrations/esbuild.ts: `{ name, setup(build) }`; skip with `server-output` when `initialOptions.platform === 'node'`; when `sourcemap` is off set it to `'external'` and record it; set `metafile: true`; in `onEnd(result)` collect JS outputs from `result.outputFiles` (write false) or from `result.metafile.outputs` read from disk (write true), remove the maps we caused (from `outputFiles` or with `fs.rmSync`), `finishRun`; root = `initialOptions.absWorkingDir ?? process.cwd()`; make T020 pass
- [X] T030 [US1] Make T021 and T022 pass (manifest and lifecycle), fixing hosts as needed

**Checkpoint**: US1 complete; every host prints the summary and matches the CLI.

---

## Phase 4: User Story 2 - Fail the build when it exceeds the declared targets (Priority: P2)

**Goal**: opt-in gate with `check`'s explanation; never a pass that was not verified.

**Independent Test**: targets `safari >= 15.4`, `check: true`: build fails naming `toSorted`, Safari 15.4 → 16
and the location; with a reasoned suppression the build passes and shows `Suppressed: 1` (quickstart US2).

### Tests for User Story 2

- [X] T031 [P] [US2] Write failing unit tests in tests/unit/integrations/gate.test.ts for `applyGate(report, options, root)`: `check: true` resolves targets like `resolveTargets(undefined, root, config.targets)`; `check: '<query>'` uses the query with source `argument`; returns `{ failed, message }` where `message` equals the `check` CLI text output for the same report and targets; with `check: false` violations are returned as warnings and `failed` is false
- [X] T032 [P] [US2] Write tests/integration/integrations/gate.test.ts, parametrized over every host through tests/integration/integrations/hosts.ts, with: gate on + `safari >= 15.4` → build rejects/has errors containing `Array.prototype.toSorted`, `15.4` and `src/list/sort.ts`; gate off → build succeeds and the summary contains the violation as a warning; suppression with reason in the fixture config → build succeeds and the summary says `Suppressed: 1`; a forced analysis exception with gate on → build fails with `browser requirements could not be checked:`

### Implementation for User Story 2

- [X] T033 [US2] Implement `applyGate` in src/integrations/core.ts using `resolveTargets`, `checkTargets` and `targetCheckToText` from src/output/text.ts (the renderer `check` uses); call it from `finishRun`, which now returns `{ report, error?: string, warnings: string[] }`; when the gate is on, an analysis exception becomes `error = 'browser requirements could not be checked: <message>'` (FR-013); make T031 pass
- [X] T034 [US2] Surface `error` through each host: Rollup/Vite `this.error(error)` in `generateBundle`, webpack/Rspack `compilation.errors.push(new compiler.webpack.WebpackError(error))` (Rspack: `compiler.rspack.WebpackError`), esbuild `return { errors: [{ text: error }] }` from `onEnd`; warnings through the host logger; make T032 pass

**Checkpoint**: US1 + US2 complete; the integration is a CI gate.

---

## Phase 5: User Story 3 - Get the summary in framework builds (Priority: P3)

**Goal**: documented, tested setups for Next.js, Nuxt, SvelteKit, Astro, Angular and React Router, client
code only; a Next.js adapter for Turbopack builds.

**Independent Test**: each framework fixture's build prints the one-line summary with Safari 16 limited by
`toSorted`, without the server-only feature (quickstart US3, SC-004).

### Tests for User Story 3

- [X] T035 [P] [US3] Write failing unit tests in tests/unit/integrations/next.test.ts for the adapter: given a fake `onBuildComplete` context whose `outputs.staticFiles` include `.next/static/chunks/*.js` (with and without `.map` next to them) and non-JS files, it builds units only from JS under `.next/static`, maps when maps exist, reports `unmapped` otherwise, sets `analyzed.build.tool` to `next`, prints the line summary by default, throws the gate error when `check` fails, reads options from the `next` field of browser-requirements.config.json, and calls the delegate adapter's `modifyConfig` and `onBuildComplete` after its own when `adapter` is set
- [X] T036 [P] [US3] Extend tests/contract/config-schema.test.ts: the config schema accepts `next: { summary?, check?, report?, adapter?: string }` and rejects unknown keys inside it

### Implementation for User Story 3

- [X] T037 [US3] Add the `next` object to `Config` in src/model/types.ts, to `validateConfig` in src/config/load.ts and to schemas/config.schema.json (`summary` enum `full|line|false`, `check` boolean or string, `report` object, `adapter` string, `additionalProperties: false`); make T036 pass
- [X] T038 [US3] Implement the Next.js adapter in src/integrations/next.ts as a default export `NextAdapter` (`name: 'browser-requirements'`, `modifyConfig` that only delegates, `onBuildComplete(ctx)` that collects units from `ctx.outputs.staticFiles` filtered to `.js` under `.next/static`, reads adjacent `.map` files when present, runs `finishRun`/`applyGate` with `tool: 'next'` and summary `'line'` by default, throws on gate failure, then delegates); delegate resolved with `import()` from the project dir; make T035 pass
- [X] T039 [P] [US3] Create tests/frameworks/next/ (Next.js 16.5 app router app: `app/page.tsx` client component using `toSorted`, `app/api/route.ts` using `Iterator.prototype.toArray`, `next.config.mjs` with `adapterPath`, `package.json` depending on `browser-requirements` via `file:../../..`) and a `check.mjs` that runs the build, captures output and asserts the summary line and the absence of `toArray`
- [X] T040 [P] [US3] Create tests/frameworks/nuxt/ (Nuxt 4, `vite.plugins` in nuxt.config.ts, `server/api/x.ts` with the server-only feature) with `check.mjs` as in T039, also asserting `analyzed.build.excluded` lists SSR output via `report.json`
- [X] T041 [P] [US3] Create tests/frameworks/sveltekit/ (SvelteKit 3, plugin in vite.config.ts, `+page.server.ts` with the server-only feature) with `check.mjs`
- [X] T042 [P] [US3] Create tests/frameworks/astro/ (Astro 7, `vite.plugins` in astro.config.mjs, a client island using `toSorted`, frontmatter using the server-only feature) with `check.mjs`
- [X] T043 [P] [US3] Create tests/frameworks/react-router/ (React Router 8 framework mode, plugin in vite.config.ts, a `loader` using the server-only feature) with `check.mjs`
- [X] T044 [P] [US3] Create tests/frameworks/angular/ (Angular 22 application builder, `build` script `ng build && browser-requirements analyze dist/app/browser --kind output --format summary`, SSR server file with the server-only feature) with `check.mjs`
- [X] T045 [US3] Add .github/workflows/frameworks.yml: on pull requests touching `src/**`, `tests/frameworks/**` or package.json, and weekly; matrix over the six framework dirs; `pnpm install && pnpm build` at the root, then `npm install` and `node check.mjs` in the framework dir; Node 22 and 24
- [X] T046 [US3] Fix whatever the framework fixtures reveal in the hosts (expected: Vite environment names per framework, multiple build passes per run) and record any framework-specific finding in research.md R5

**Checkpoint**: US3 complete; frameworks covered.

---

## Phase 6: User Story 4 - Warn in development when code exceeds the targets (Priority: P4)

**Goal**: one warning per feature per dev session, terminal and browser console, never blocking.

**Independent Test**: Vite dev server and webpack-dev-server with `dev: true` and `safari >= 15.4`: loading
`src/list/sort.ts` gives one terminal warning and one appended `console.warn`; reloading gives none
(quickstart US4, SC-005).

### Tests for User Story 4

- [X] T047 [P] [US4] Write failing unit tests in tests/unit/integrations/dev.test.ts for `createDevChecker({ root, options })`: `check(file, code)` returns warnings for counting findings above targets, formatted exactly as in contracts/integrations.md (`[browser-requirements] Array.prototype.toSorted in src/list/sort.ts:42:18 needs Safari 16 (target 15.4), …`); a second call with the same feature returns nothing; guarded, suppressed (inline and config), polyfilled and within-target findings return nothing; probable findings add `(probable: receiver type unknown)`; files under `node_modules` are skipped; `startupMessage()` names the query and its source; `appendWarning(code, message)` appends one `console.warn(<JSON string>);` on a new last line without changing earlier lines
- [X] T048 [P] [US4] Write failing tests in tests/integration/integrations/dev-vite.test.ts: `createServer()` on the fixture with `dev: true`, request `/src/list/sort.ts` through `server.transformRequest`, assert one terminal warning (logger stub), the transformed code ends with the `console.warn`, a second request (and a request for another module using `toSorted`) adds no warning, and a parse error in a module does not throw
- [X] T049 [P] [US4] Write failing tests in tests/integration/integrations/dev-webpack.test.ts (webpack and Rspack, `mode: 'development'`, `watch` via the compiler API): same assertions as T048 through the emitted module source; `compilation.warnings` stays empty (no overlay)

### Implementation for User Story 4

- [X] T050 [US4] Implement src/integrations/dev.ts: `createDevChecker` (targets resolved once, `analyzeSource` in source mode from src/analysis/walk.ts plus inline and config suppressions and `checkTargets` on a one-module report, a `Set<FeatureId>` for dedupe), message formatting, `startupMessage()` ("development hints against <query> (<source>); production builds are authoritative.") and `appendWarning`; never throws (errors are logged at debug level); make T047 pass
- [X] T051 [US4] Add the Vite dev part in src/integrations/vite.ts: a second plugin object `{ name: 'browser-requirements:dev', apply: 'serve', enforce: 'pre', configureServer (log startup message), transform(code, id) }` returned only when `dev: true`; skip ids with `\0`, query strings other than none, and non-JS/TS extensions; append the warning to the returned code with `map: null`; make T048 pass
- [X] T052 [US4] Add the webpack/Rspack dev part: src/integrations/webpack-loader.ts (a loader that calls the shared dev checker stored on the compiler via a `WeakMap`, returns the source with the appended warning, passes the incoming map through), and in src/integrations/webpack.ts when `dev: true` and `compiler.options.mode === 'development'` unshift `{ test: /\.[cm]?[jt]sx?$/, exclude: /node_modules/, enforce: 'pre', loader: <resolved path of webpack-loader.js> }` into `compiler.options.module.rules`; terminal via the infrastructure logger; make T049 pass

**Checkpoint**: all four user stories complete.

---

## Phase 7: Polish & Cross-Cutting Concerns

- [X] T053 [P] Extend scripts/bench.ts with `--integrations`: build the fixture app and the 5 MB benchmark build with Vite and webpack, with and without the integration, 5 runs each, print medians and the ratio; verify SC-003 (≤ 110% or + 3 s) and note the numbers in research.md R13
- [X] T054 [P] Write docs/integrations.md: setup per host (one dependency, one line: SC-001), options table (data-model.md), summary formats, gate, report files, library manifests, dev warnings and their limits, source maps (generated and removed; Next.js and Angular need their own maps), and per-framework sections (Next.js adapter incl. delegate `adapter`, Nuxt, SvelteKit, Astro, Angular post-build step, React Router)
- [X] T055 [P] Update docs/api.md (`analyzeOutput`, `formatReport(..., 'summary')`, new types), docs/cli.md (`--format summary`), docs/configuration.md (`next` object), docs/reading-the-report.md (`analyzed.build`, schema 1.3.0), docs/build-output.md (link to integrations as the preferred way), docs/README.md index
- [X] T056 [P] Update README.md ("What it does", Quick start with the Vite plugin, Status: 0.4 adds build tool integrations) and mark section 2 of docs/VISION.md as shipped with the differences from the proposal (editor hover out of scope, esbuild without dev warnings, Next.js via adapter, Angular via CLI step)
- [X] T057 Run `pnpm typecheck`, `pnpm test`, `pnpm build`, and the quickstart.md scenarios locally (frameworks: at least Next.js and one Vite-based framework); fix failures; tick every task in this file

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: none. T003 and T004 can run in parallel after T001–T002.
- **Foundational (Phase 2)**: after Setup. T005 (spike) first, since R4/R5 may change; T006/T007 before
  T008–T010; T011–T013 after T010; T014 before T015. Blocks every user story.
- **US1 (Phase 3)**: after Foundational. T023–T024 independent of the hosts; T025 before T026–T029; hosts
  T026, T028, T029 in parallel after T025; T027 after T026.
- **US2 (Phase 4)**: after T025 (needs `finishRun`) and the hosts it extends.
- **US3 (Phase 5)**: Next.js adapter (T035–T038) needs only T025/T033; Vite-based framework fixtures need
  T027; Angular needs T024.
- **US4 (Phase 6)**: needs Foundational and T027/T028 (host files exist); independent of US2 and US3.
- **Polish (Phase 7)**: after the stories it documents.

### Within each story

Tests first and failing → implementation → checkpoint.

## Parallel Examples

### Phase 2

```text
T006 tests/unit/units.test.ts          T007 tests/integration/analyze-output.test.ts
T012 schemas/report.schema.json        T014 tests/unit/integrations/core.test.ts
```

### User Story 1

```text
T016 summary tests   T017 rollup tests   T018 vite tests   T019 webpack tests   T020 esbuild tests
T021 manifest tests  T022 lifecycle tests
then: T026 rollup host ∥ T028 webpack host ∥ T029 esbuild host (after T025)
```

### User Story 3

```text
T039 next ∥ T040 nuxt ∥ T041 sveltekit ∥ T042 astro ∥ T043 react-router ∥ T044 angular
```

## Implementation Strategy

### MVP first

1. Phases 1–2 (spike, engine split, core).
2. Phase 3 with the Vite and Rollup hosts only (T016–T018, T021–T027) → release candidate: most users get
   the summary.
3. Add webpack/Rspack and esbuild hosts (T019, T020, T028, T029).

### Incremental delivery

- 0.4.0: US1 + US2 (all hosts, gate, `--format summary`).
- 0.5.0: US3 (Next.js adapter, framework docs and CI) and US4 (dev warnings), or 0.4.x if small.

Each increment keeps the CLI's output unchanged except the additive schema 1.3.0 field.

## Phase 8: Read-only integrations (policy FR-002a, 2026-12-07)

- [X] T058 Remove map generation from every host (forced hidden maps, `SourceMapDevToolPlugin`, esbuild `sourcemap`, the opt-in `generateSourceMaps` option, Vite's `build.sourcemap` changes); analyse without maps and say what is lost (research R4)
- [X] T059 Stop wrapping `sourcemapPathTransform`; resolve deploy-folder source paths read-only in the engine (`normalizeSource`)
- [X] T060 esbuild: stop turning on `metafile`; analyse with the project's `metafile` or `write: false`, otherwise warn and skip
- [X] T061 Vite app builds: stop building environments from the plugin; wait for Vite's own builds and analyse after the last `closeBundle`
- [X] T062 Dev warnings in the terminal only: no `console.warn` appended, no webpack/Rspack loader (`finishModules` + files from disk); FR-019 changed
- [X] T063 Tests: no plugin exposes a hook that can change the build's options; the project's own maps stay byte-identical; framework fixtures use their own hidden maps
- [X] T064 Docs and spec: integrations guide, build-output, VISION, spec FR-002/FR-002a/FR-019, contract, research R4/R5/R10/R13, plan, quickstart
- [X] T065 Recognise bundled polyfill packages and dependencies without maps from each host's module list (`OutputUnit.modules`); tests on all six hosts (tests/integration/integrations/polyfills-without-maps.test.ts)
- [X] T066 A failed `check` without maps says its locations are the build's and how to find the code
- [X] T067 `ignore` also applies to mapped original sources in build analysis (CLI and plugins)

## Notes

- Commit after each task or logical group, Conventional Commits (`feat:`, `test:`, `docs:`).
- If the spike (T005) rejects a technique, update research.md R4/R5 and the affected tasks before continuing.
- Framework fixtures are not part of `pnpm test`; they run in `.github/workflows/frameworks.yml`.
