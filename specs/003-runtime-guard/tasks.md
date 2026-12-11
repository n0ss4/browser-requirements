---

description: "Task list for Runtime Guard (spec 003)"
---

# Tasks: Runtime Guard

**Input**: Design documents from `specs/003-runtime-guard/`

**Prerequisites**: [plan.md](plan.md), [spec.md](spec.md), [research.md](research.md),
[data-model.md](data-model.md), [contracts/cli.md](contracts/cli.md), [contracts/browser.md](contracts/browser.md),
[quickstart.md](quickstart.md)

**Tests**: Included and mandatory. Constitution principle VI: tests are written first and must fail before
the implementation. No network; dataset versions pinned; old browsers are simulated with user-agent strings,
a fake global object and happy-dom (research R9).

**Organization**: Tasks are grouped by user story. Within each phase, test tasks come first.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependency on unfinished tasks)
- **[Story]**: User story the task belongs to (US1–US4)
- Paths are relative to the repository root

## Conventions used by every task

- Same as specs 001 and 002: TypeScript 7 strict, ESM, `.js` extensions in relative imports, `import type`
  for types, Vitest under `tests/`, BCD keys as feature ids, deterministic output (sorted keys and ids, no
  timestamps, no absolute paths, 2-space JSON with a final newline).
- **Everything under `src/browser/` is ES5 only**: `var`, `function`, no arrow functions, classes, template
  literals, spread, destructuring, `let`/`const`, `for…of`, default parameters; ES5 built-ins only (no
  `Array.prototype.includes`, `Object.assign`, `Symbol`, `Map`, `Set`, `Promise`). Any newer API is read
  behind an `'name' in object` check. Types are allowed (they are erased). `scripts/build-guard-script.ts`
  (T004) fails the build when this is broken.
- **Nothing is added to the user's app or build** (spec 002 FR-002a, spec 003 FR-014): the tool only writes
  the data file and the script when asked, like `manifest --write`.

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: dependencies, entry point, build step, fixture

- [X] T001 Add devDependencies `acorn` and `happy-dom` (latest versions at least two weeks old) with `pnpm add -D` in package.json
- [X] T002 [P] Add the `./browser` subpath export (`types: ./dist/browser/index.d.ts`, `default: ./dist/browser/index.js`) in package.json
- [X] T003 [P] Create fixture app `tests/fixtures/guard/` (`package.json` with `"name": "guard-fixture"`, `src/main.ts` calling `[3, 1, 2].toSorted()` and nothing newer, `index.html` with a `[data-browser-unsupported]` element, `public/`) so `analyze src` reports Chrome 110, Firefox 115, Safari 16 limited by `javascript.builtins.Array.toSorted`
- [X] T004 Create `scripts/build-guard-script.ts`: bundle `src/browser/script.ts` with esbuild (`bundle: true`, `format: 'iife'`, `target: 'es5'`, `minify: true`, `legalComments: 'none'`) to `dist/browser/guard-script.template.js`, with the literal placeholder `__BROWSER_REQUIREMENTS_DATA__` where the data goes; exit non-zero on any esbuild error. Change the `build` script in package.json to `tsc && tsx scripts/build-guard-script.ts`

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: the data types, the data file itself and the ES5 decision core every story uses

**⚠️ CRITICAL**: No user story work can begin until this phase is complete

### Tests first

- [X] T005 [P] Write `tests/unit/guard-data.test.ts`: `createGuardData(report)` copies each report row's `minimum` (not `codeMinimum`) and sorted `limitedBy`; `features` is exactly the union of every `limitedBy`; probe derivation table (research R4): `builtin-global` / `web-api` without member → `[name]`, `builtin-static` → `[owner, member]`, `builtin-instance` → `[owner, "prototype", member]`, static `web-api` member → `[owner, member]`, other `web-api` member → `[owner, "prototype", member]`, `syntax` and unmatched ids → no `probe`; kinds map to `"syntax" | "builtin" | "api"`; two calls give byte-identical JSON; `where` and `suppressions` never appear
- [X] T006 [P] Write `tests/contract/guard-schema.test.ts`: Ajv validates `createGuardData` output for the `tests/fixtures/guard` report against `schemas/guard-1.json`; rejects a missing `schemaVersion`, a `schemaVersion` with major ≠ 1, `browsers` empty, a `minimum` that is not a version / `"not-supported"` / `"unknown"` / null, an empty `probe`; accepts unknown extra properties
- [X] T007 [P] Write `tests/unit/browser-check.test.ts` for the core (`src/browser/core.ts`): version comparison (`"15.4" < "16"`, `"16" == "16.0"`, `"10" > "9"`); UA identification table with real strings for Edge, Opera, Samsung Internet, Android WebView, Chrome, Chrome for Android, Firefox, Firefox for Android, Safari, Safari on iOS (Safari, CriOS, FxiOS), Opera for Android, plus unknown (→ null), reduced Chrome UA (major version kept), frozen iOS `OS 18_6` without `Version/`; `userAgentData` brands used when present (Edge vs Chrome); probes resolved against a fake global with `in`, a missing link anywhere in the path → missing

### Implementation

- [X] T008 Add `GUARD_SCHEMA_VERSION = '1.0.0'`, `GuardData`, `GuardBrowser`, `GuardFeature` to src/model/types.ts exactly as data-model.md: `minimum: Version | "not-supported" | "unknown" | null` ("null = any version"), `limitedBy` sorted, `kind: "syntax" | "builtin" | "api"`, optional `probe: string[]` ("non-empty property path from the global object")
- [X] T009 Create `schemas/guard-1.json` (JSON Schema 2020-12) matching data-model.md; `schemaVersion` pattern `^1\.\d+\.\d+$`; `datasets["browser-compat-data"]` required; unknown properties allowed (forward compatibility, as manifest-1.json)
- [X] T010 Create src/model/guard.ts with `createGuardData(report)` (pure, uses `byId` from src/data/features.ts for probes; sorted keys) and `guardErrors(value): string[]` mirroring the schema, as `manifestErrors` does in src/model/manifest.ts — makes T005 and T006 pass
- [X] T011 Create src/browser/core.ts (ES5 only): `compareVersions`, `identify(userAgent, userAgentData?) → { id, version, frozen } | null` per research R5, `probe(global, path) → boolean`; frozen iOS `18.6` flagged `frozen: true` — makes T007 pass

**Checkpoint**: data file and decision core exist and are tested

---

## Phase 3: User Story 1 - Check the browser from inside the app (Priority: P1) 🎯 MVP

**Goal**: `checkBrowser(data)` from `browser-requirements/browser` tells the app whether the browser is supported, what is missing and what version it needs.

**Independent Test**: with the `tests/fixtures/guard` data, `checkBrowser` with `toSorted` removed from the fake global returns unsupported, `missing` = [`javascript.builtins.Array.toSorted`]; with a Safari 15.4 UA returns `needs` = `"16"`; with a current UA and full global returns supported.

### Tests for User Story 1

- [X] T012 [P] [US1] Extend `tests/unit/browser-check.test.ts` with `checkBrowser` scenarios from research R6 and quickstart §2: supported; missing probe → `decidedBy: ["features"]`; old UA → `decidedBy` includes `"identification"`, `needs` is that browser's minimum; `minimum: "not-supported"` → unsupported, `needs: "not-supported"`; `minimum: null` or `"unknown"` → identification never says unsupported; unknown UA → `browser: null`, `needs: null`, features decide; frozen iOS below the minimum → identification inconclusive; browser not in `data.browsers` → supported by identification; `untested` lists limiting features without `probe`; `onUnsupported` called exactly once only when unsupported and a throw inside it is swallowed; `schemaVersion` `"2.0.0"` → `TypeError`; the fake global and `navigator` are unchanged afterwards (FR-008)
- [X] T013 [P] [US1] Write `tests/unit/browser-types.test.ts` with `expectTypeOf`: importing `tests/fixtures/guard/browser-requirements.json` (written by a helper from `createGuardData`) type-checks as `GuardData` without a cast; `CheckResult` fields match data-model.md
- [X] T014 [P] [US1] Write `tests/integration/guard-minimums.test.ts` (SC-005): analysing `dist/browser/index.js` and `dist/browser/core.js` with `analyze` reports no counting finding whose support is newer than Chrome 5 / Firefox 4 / Safari 5; analysing `tests/fixtures/guard` with a copy of `src/main.ts` that imports and calls `checkBrowser` reports the same minimums as without it

### Implementation for User Story 1

- [X] T015 [US1] Implement `checkBrowser(data, options?)` in src/browser/core.ts per contracts/browser.md and research R6 (reads `navigator.userAgent` and, behind `'userAgentData' in navigator`, its brands; `options.userAgent` / `options.global` override; validates the major of `schemaVersion`)
- [X] T016 [US1] Create src/browser/index.ts exporting `checkBrowser` and the types `GuardData` (loose enough that a JSON import type-checks: strings, not literal unions), `CheckResult`, `CheckOptions` — makes T012–T014 pass
- [X] T017 [US1] Export `createGuardData`, `guardErrors`, `GUARD_SCHEMA_VERSION` and the guard types from src/index.ts

**Checkpoint**: an app can import a one-off data file and the check; MVP done

---

## Phase 4: User Story 2 - Keep the requirements data current (Priority: P2)

**Goal**: `guard --write` / `--check`, the config key `guard` and the integration option `guard` keep the data file current.

**Independent Test**: write the data for `tests/fixtures/guard`, add `Object.groupBy(...)`, `guard --check` exits 1 naming the changed browsers and `javascript.builtins.Object.groupBy`; after `--write`, `--check` exits 0.

### Tests for User Story 2

- [X] T018 [P] [US2] Extend `tests/unit/guard-data.test.ts` with `guardDiff(before, after)`: identical → `[]`; missing file (`before` undefined) → `{ file: "data", missing: true }`; changed minimum → `{ file: "data", browser, before, after, features }`; invalid `before` → one entry with the `guardErrors` reasons; key order never counts as a difference
- [X] T019 [P] [US2] Write `tests/integration/guard-cli.test.ts` running the built CLI (helpers in tests/integration/cli.ts) on a temp copy of `tests/fixtures/guard`: no mode prints the JSON to stdout; `--write` writes `browser-requirements.json` (and `--data <file>` elsewhere); writing twice is byte-identical; `--check` exit 0 when current, exit 1 with the lines from contracts/cli.md when out of date or missing; `--write --check` exit 2; config `guard.data` used and resolved relative to the config file; unknown key inside `guard` → exit 2; minimums equal `analyze --format json` (SC-002)
- [X] T020 [P] [US2] Extend `tests/contract/config-schema.test.ts` and `tests/unit/` config loading tests for `guard: { data?: string, script?: string }` (no other keys)
- [X] T021 [P] [US2] Write `tests/integration/integrations/guard.test.ts` with the hosts in tests/integration/integrations/hosts.ts (Vite and webpack at least): `guard: 'write'` writes the same file as `guard --kind output` on that build's output; `guard: 'check'` fails the build when out of date and passes when current; an invalid value (`guard: 'yes'`) is an options error; the build output is unchanged by the option

### Implementation for User Story 2

- [X] T022 [US2] Add `guardDiff` to src/model/guard.ts (canonical comparison as `manifestDiff` in src/model/manifest.ts) and export it from src/index.ts
- [X] T023 [US2] Add the `guard` key to src/config/load.ts and schemas/config-1.json (paths resolved relative to the config file; unknown keys rejected)
- [X] T024 [US2] Add the `guard [paths...]` command to src/bin/cli.ts per contracts/cli.md, sharing the analyse options with `manifest`; inherit dependencies by default (research R3); differences to stdout, diagnostics to stderr — makes T019 pass
- [X] T025 [US2] Add `guard?: 'write' | 'check' | false` to src/integrations/core.ts (`INTEGRATION_KEYS`, validation, a `runGuard` step after `runManifest`, analysing the output with inheritance on, paths from the config) and the Next.js adapter options in src/integrations/next.ts — makes T021 pass

**Checkpoint**: the data file is generated, committed and verified in CI and builds

---

## Phase 5: User Story 3 - Show a message when the app cannot even start (Priority: P3)

**Goal**: `guard --write --script <file>` writes a self-contained ES5 script that marks `<html>` and reveals the team's markup.

**Independent Test**: under happy-dom with a Safari 15.4 UA, the generated script reveals `[data-browser-unsupported]`, sets `browser-unsupported` and fills `[data-browser-needs="safari"]` with `16`; with a current UA only `browser-supported` is set.

### Tests for User Story 3

- [X] T026 [P] [US3] Write `tests/unit/guard-script.test.ts` (`// @vitest-environment happy-dom`): the output of `guardScript(data)` parses with acorn `ecmaVersion: 5`; run with an old UA → `<html>` has `browser-unsupported`, marked elements lose `hidden`, `data-browser-needs="safari"` → `16`, empty `data-browser-needs` → current browser's minimum; current UA → only `browser-supported` added (DOM snapshot otherwise equal); no marked elements → class only, no text added anywhere (FR-012); script loaded while `document.readyState === 'loading'` reveals on `DOMContentLoaded`; `window.browserRequirementsUnsupported` called once with the result when defined; an exception inside it does not reach the page; gzip size of the script with the `tests/fixtures/guard` data ≤ 2048 bytes (SC-004)
- [X] T027 [P] [US3] Extend `tests/integration/guard-cli.test.ts`: `--script public/browser-guard.js` (and config `guard.script`) writes the script; `--check` reports `public/browser-guard.js is out of date (run guard --write)` when the embedded data or the template differs, and when the file is missing

### Implementation for User Story 3

- [X] T028 [US3] Create src/browser/script.ts (ES5 only) per research R7 and contracts/browser.md: reads the embedded data from the `__BROWSER_REQUIREMENTS_DATA__` placeholder, calls `checkBrowser`, sets the `<html>` class at once (`className` concatenation, no `classList`), reveals and fills on DOM ready (`DOMContentLoaded`, `onreadystatechange` fallback, immediate if already parsed), uses `textContent` with `innerText` fallback, wraps everything in `try/catch`
- [X] T029 [US3] Create src/output/guard-script.ts with `guardScript(data)`: reads `dist/browser/guard-script.template.js` relative to the module, replaces the placeholder with the canonical JSON of `data` (escaping `</` as `<\/`), returns the text; export it from src/index.ts
- [X] T030 [US3] Wire `--script` / config `guard.script` into the `guard` command in src/bin/cli.ts and into `runGuard` in src/integrations/core.ts (write and check both files; script diff is "out of date" when the text differs) — makes T026 and T027 pass

**Checkpoint**: browsers that cannot parse the bundle see the team's message

---

## Phase 6: User Story 4 - Know how often the guard fires (Priority: P4)

**Goal**: the team's own callback receives each unsupported result; nothing is sent otherwise.

**Independent Test**: `onUnsupported` (in-app) and `window.browserRequirementsUnsupported` (script) are called once per unsupported result and never on support; with neither, no network API is touched.

- [ ] T031 [P] [US4] Extend `tests/unit/browser-check.test.ts` and `tests/unit/guard-script.test.ts`: with spies on `fetch`, `XMLHttpRequest.prototype.open` and `navigator.sendBeacon`, neither the check nor the script calls them, with or without a callback (FR-013); the callback receives `browser`, `needs` and `missing`
- [ ] T032 [US4] Fix anything T031 exposes in src/browser/core.ts or src/browser/script.ts (both callbacks are implemented in T015 and T028)

---

## Phase 7: Polish & Cross-Cutting Concerns

- [ ] T033 [P] Write docs/runtime-guard.md (FR-015): both cases, a plain HTML page and a Vite + React example, the markup and classes, the CSS for engines without `hidden` support, the limits (scripts disabled → `<noscript>`, unrecognized browsers, syntax only detectable before the app, frozen UAs), and `onUnsupported` for analytics
- [ ] T034 [P] Document the `guard` command in docs/cli.md, the `guard` key in docs/configuration.md, the `guard` option in docs/integrations.md, the new exports in docs/api.md, and link docs/runtime-guard.md from docs/README.md and README.md
- [ ] T035 [P] Mark VISION idea 4 as shipped in docs/VISION.md with the differences from the proposal (script with embedded data, research R2), as ideas 1 and 2 are
- [ ] T036 Run `pnpm typecheck`, `pnpm test` and the steps of specs/003-runtime-guard/quickstart.md; fix what fails

---

## Dependencies & Execution Order

- **Setup (T001–T004)** → **Foundational (T005–T011)** → user stories.
- **US1 (T012–T017)**: needs Foundational only. MVP.
- **US2 (T018–T025)**: needs Foundational; independent of US1 except the shared `src/index.ts` exports (T017 before T022).
- **US3 (T026–T030)**: needs US1's `checkBrowser` (T015) and US2's `guard` command (T024) and `runGuard` (T025).
- **US4 (T031–T032)**: needs US1 and US3.
- **Polish (T033–T036)**: after the stories it documents.

Within each phase: tests first and failing, then implementation; tasks in the same file run in order.

## Parallel Examples

- Setup: T002 and T003 together, after T001.
- Foundational tests: T005, T006, T007 together; then T008 → T009/T010 and T011 in parallel (different files).
- US1 tests: T012, T013, T014 together.
- US2 tests: T018, T019, T020, T021 together; implementation T022 and T023 in parallel, then T024, T025.
- US3 tests: T026 and T027 together.
- Polish: T033, T034, T035 together.

## Implementation Strategy

1. **MVP**: Setup + Foundational + US1. An app can generate a one-off data file (via `createGuardData` in a
   script) and show its own component; validate with quickstart §2.
2. **US2**: the command, config and integration option make the data trustworthy over time (quickstart §1, §4).
3. **US3**: the pre-app script covers browsers that cannot parse the bundle (quickstart §3).
4. **US4**: confirm callbacks and that nothing is sent by default.
5. **Polish**: docs, VISION, full test run.
