---

description: "Task list for Browser Requirements Report, Milestone 1 (US1 + US2, done) and Milestone 3 (US3)"
---

# Tasks: Browser Requirements Report (Milestones 1 and 3)

**Input**: Design documents from `specs/001-browser-requirements-report/`

**Prerequisites**: [plan.md](plan.md), [spec.md](spec.md), [research.md](research.md),
[data-model.md](data-model.md), [contracts/](contracts/), [quickstart.md](quickstart.md)

**Scope**: Milestone 1 = User Story 1 (P1) and User Story 2 (P2), Phases 1–5, complete in 0.1.
Milestone 3 = User Story 3 (P3), Phases 6–9 at the end of this file. US4–US5 will get their own task lists.

**Tests**: Included and mandatory. Constitution principle VI requires fixtures that prove each detector
fires on the construct and not on look-alikes, written before the implementation and failing first.

**Organization**: Tasks are grouped by user story. Within each phase, test tasks come first.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependency on unfinished tasks)
- **[Story]**: User story the task belongs to (US1, US2, US3)
- Paths are relative to the repository root (single project, see plan.md "Project Structure")

## Conventions used by every task

- TypeScript 7 strict, ESM, `.js` extensions in relative imports, `import type` for types
  (`verbatimModuleSyntax` is on). Node.js ≥ 22.12.
- Tests use Vitest (`import { describe, it, expect } from 'vitest'`) and live under `tests/`.
- "Feature id" always means the BCD key (e.g. `javascript.builtins.Array.toSorted`).
- Locations are `{ file, line, column }`, file relative to the analysis root with POSIX separators,
  line and column **1-based**.
- Output must be deterministic: no timestamps, no absolute paths, arrays sorted by stable keys.

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: Replace the regex prototype with the planned layout and tooling.

- [X] T001 Delete the prototype sources and tests: `src/config/featureMap.ts`, `src/core/featureChecker.ts`, `src/core/fileAnalyzer.ts`, `src/core/scanner.ts`, `src/reporters/consoleReporter.ts`, `src/reporters/jsonReporter.ts`, `src/utils/logger.ts`, `src/utils/pathUtils.ts`, `src/tests/featureChecker.test.ts`, `src/tests/scanner.test.ts`; replace `src/index.ts` and `src/bin/cli.ts` with empty placeholder modules (`export {};`) so the build still passes
- [X] T002 Update dependencies in `package.json` with pnpm: remove `figlet`, `ora`, `chalk`, `caniuse-lite`, `@types/caniuse-lite`; add runtime `oxc-parser`, `@typescript-eslint/scope-manager`; keep `browserslist`, `commander`, `cli-table3`; add dev `@mdn/browser-compat-data`, `web-features`, `ajv`
- [X] T003 Create the directory layout from plan.md: `src/analysis/detectors/`, `src/model/`, `src/config/`, `src/data/generated/`, `src/output/`, `scripts/lib/`, `schemas/`, `tests/fixtures/`, `tests/unit/detectors/`, `tests/contract/`, `tests/integration/` (add `.gitkeep` where a directory would otherwise be empty)
- [X] T004 [P] Add `vitest.config.ts` (include `tests/**/*.test.ts`, environment `node`) and `tsconfig.check.json` extending `tsconfig.json` with `rootDir: "."`, `noEmit: true` and `include: ["src", "scripts", "tests", "vitest.config.ts"]`; set `package.json` scripts: `typecheck` = `tsc -p tsconfig.check.json`, `generate:data` = `tsx scripts/generate-data.ts`, `bench` = `tsx scripts/bench.ts`
- [X] T005 [P] Publish the contract schemas: copy `specs/001-browser-requirements-report/contracts/report.schema.json` to `schemas/report-1.json`, `comparison.schema.json` to `schemas/comparison-1.json`, `config.schema.json` to `schemas/config-1.json` (keep `$id` values unchanged; cross-references use `report-1.json#/...`); add `"files": ["dist", "schemas"]` to `package.json`
- [X] T006 [P] Add `.github/workflows/ci.yml`: on push and pull_request, matrix Node 22, 24, 26 on ubuntu-latest, steps `pnpm install --frozen-lockfile`, `pnpm typecheck`, `pnpm test`, `pnpm build`; add a Windows + Node 24 job running `pnpm test`

**Checkpoint**: `pnpm typecheck`, `pnpm test` (no tests yet, passes with `--passWithNoTests` or a trivial test) and `pnpm build` succeed.

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: Types, versions, generated feature data, parsing and scope analysis. Delivery order steps 1
and the parsing half of step 2 in plan.md.

**⚠️ CRITICAL**: No user story work can begin until this phase is complete.

### Tests for the foundation (write first, must fail)

- [X] T007 [P] Write `tests/unit/version.test.ts`: `"16"` equals `"16.0"`; `"15.4" < "16"`; `"21.0" > "9.1"`; parsing `"≤37"` yields `"37"`; Support ordering for maxima is `"not-supported"` > `"unknown"` > any version; invalid strings throw
- [X] T008 [P] Write `tests/unit/build-features.test.ts` against small synthetic BCD/web-features objects (no real dataset): full support = first `version_added` of an entry **without** `flags`, `prefix`, `alternative_name`, `partial_implementation` or `version_removed`; `"preview"`, `false`, flags-only and removed entries → `"not-supported"`; `null` or missing browser → `"unknown"`; `partialSince` set when partial/prefixed/flagged support is earlier than full support; members whose `spec_url` contains `.prototype.` or `-prototype-` → `builtin-instance`, other `#sec-` → `builtin-static`, no spec URL → override list, unknown → excluded with a warning; Baseline status and `since` taken from the web-features feature whose `compat_features` lists the key
- [X] T009 [P] Write `tests/unit/browsers.test.ts`: default list order is `chrome, edge, firefox, safari, safari_ios, samsunginternet_android, opera, chrome_android, firefox_android`; browserslist names map `and_chr→chrome_android`, `and_ff→firefox_android`, `ios_saf→safari_ios`, `samsung→samsunginternet_android`, `op_mob→opera_android`, `android→webview_android`; `op_mini`, `kaios`, `and_uc`, `and_qq` map to no BCD id
- [X] T010 [P] Write `tests/unit/parse.test.ts`: parses `.js`, `.mjs`, `.cjs`, `.jsx`, `.ts`, `.mts`, `.cts`, `.tsx`; returns parse errors instead of throwing; offset→location index returns 1-based line and column, including after CRLF line endings and on the last line
- [X] T011 [P] Write `tests/unit/scope.test.ts`: in `function reportError(){}; reportError()` the call is **not** a global reference; `structuredClone()` at top level **is**; inside `() => { const structuredClone = 1; structuredClone; }` it is not; in TS, `let r: Response` and `type T = Response` produce **no** global reference to `Response`, while `new Response()` does; JSX `<div onClick={() => navigator.share({})}/>` reports `navigator`

### Implementation for the foundation

- [X] T012 Define all types from data-model.md in `src/model/types.ts`: `BrowserId`, `Version` (dotted numeric string), `Support` (`Version | "not-supported" | "unknown"`), `FeatureId`, `Location`, `Feature` (`kind: "syntax" | "builtin-static" | "builtin-instance" | "web-api"`), `Finding` (`confidence: "certain" | "probable"`, `origin: { type: "project" } | { type: "dependency"; package: string }`, `guarded: boolean`, optional `suppressed: { reason; source: "config" | "inline" }`, `snippet` max 120 chars), `BrowserMinimum` (`minimum: Support | null`, `limitedBy`, `next` max 5, optional `couldRiseTo`, optional `partialSince`), `Report`, `Comparison`, `TargetSet`, `TargetCheck`, `Config`; export `REPORT_SCHEMA_VERSION = "1.0.0"`
- [X] T013 Implement `src/model/version.ts` (`parseVersion`, `compareVersions`, `maxSupport`) to pass T007
- [X] T014 Implement the pure generator logic in `scripts/lib/build-features.ts` (`buildFeatures(bcd, webFeatures, overrides)`) to pass T008, covering `javascript.builtins.*` members and `api.*` entries that are global functions/constructors/namespaces (lower-case top-level names such as `structuredClone`, `fetch`, `navigator`, plus interface constructors); include the reviewed override list for the 35 members without spec URL (research R4)
- [X] T015 Implement `scripts/generate-data.ts`: read `@mdn/browser-compat-data` and `web-features`, call `buildFeatures`, write `src/data/generated/features.json` with `{ datasets: { "browser-compat-data": <version>, "web-features": <version> }, features: [...] }` sorted by feature id; run `pnpm generate:data` and commit the output
- [X] T016 Implement `src/data/features.ts`: load `generated/features.json` (`import … with { type: 'json' }`), expose typed lookups `byId`, `staticMember(owner, member)`, `instanceMembers(member)` (all owners), `globalApi(name)`, and `datasets`
- [X] T017 [P] Implement `src/data/browsers.ts` (default list, display names such as "Safari on iOS", browserslist→BCD map) to pass T009
- [X] T018 [P] Implement `src/analysis/parse.ts` with `oxc-parser` `parseSync(file, code, { astType: 'ts', range: true, lang })` (lang from extension), returning `{ program, comments, errors, locate(offset) }` to pass T010
- [X] T019 [P] Implement `src/analysis/scope.ts` with `@typescript-eslint/scope-manager` `analyze(program, { sourceType })` (`module` for `.mjs`/`.mts` or when the program has import/export, else `script`), returning the set of identifier node ranges that resolve to the global scope (`globalScope.through`) to pass T011

**Checkpoint**: foundation tests pass; `src/data/generated/features.json` exists and records BCD 8.1.12 / web-features 3.49.0 (or newer).

---

## Phase 3: User Story 1 - See the minimum browsers my project runs on, and why (Priority: P1) 🎯 MVP

**Goal**: `browser-requirements analyze <paths>` reports, per default browser, the minimum fully
supporting version, the limiting feature(s) and every location, with probable findings shown as
"could rise to" and guarded/suppressed findings never counting.

**Independent Test**: `analyze tests/fixtures/incident` reports Chrome 110, Edge 110, Firefox 115,
Safari 16, Safari on iOS 16, Samsung Internet 21, all limited by `Array.prototype.toSorted` at
`app.js:3` (quickstart Scenario 1).

### Fixtures for User Story 1 (write first)

- [X] T020 [P] [US1] Create `tests/fixtures/incident/app.js`: `const items = [3, 1, 2];` then `items.toSorted(...)` on line 3, `items.at(-1)`, `items.findLast(...)`, `structuredClone({ a: 1 })`, a string literal containing `items.toSorted()`, a comment containing `items.toSorted()`, and `Object.groupBy(...)` inside `if ('groupBy' in Object) { … }`
- [X] T021 [P] [US1] Create `tests/fixtures/probable/app.js`: `export function sort(list) { return list.toSorted(); }` (unknown receiver) and nothing newer than Safari 15.4 among certain findings (e.g. `[1].at(-1)`)
- [X] T022 [P] [US1] Create `tests/fixtures/guarded/` with one file per guard pattern from research R6: `'m' in X`, `typeof X.m !== 'undefined'`, `typeof X.m === 'function'`, `typeof g !== 'undefined'`, `if (X.m)`, `if (g)`, `X.m && X.m()`, `X.m ? X.m() : alt`, `X.m?.()`, `g?.()`; plus `tests/fixtures/guarded/not-guarded.js` where the check is on a different member than the one used
- [X] T023 [P] [US1] Create `tests/fixtures/lookalikes/`: features only in strings, template literals and comments; `Error.stackTraceLimit = 100` and `X.m ??= f` (writes, research R7); a local `function reportError(){}` called locally; a parameter named `structuredClone`; a user class with its own `at()` method called on an instance (must be probable, never certain); TS file with `let r: Response` and `type T = Response`
- [X] T024 [P] [US1] Create `tests/fixtures/syntax/` with one file per entry of the syntax table (research R8): optional chaining, nullish coalescing, logical assignment, public class fields, private class fields, static blocks, top-level await, numeric separators, BigInt literal, regexp flags `d`, `s`, `v`, hashbang, import attributes
- [X] T025 [P] [US1] Create `tests/fixtures/typescript/` with `.ts` and `.tsx` files using `toSorted` on a typed array literal, `structuredClone`, JSX calling `navigator.share`, and type-only references to Web API names

### Tests for User Story 1 (write first, must fail)

- [X] T026 [P] [US1] Write `tests/unit/detectors/builtins.test.ts`: static members (`Object.groupBy`) are certain; instance calls are certain only for array/string/regexp literals, `new <BuiltIn>()`, or `const` bindings initialised with one of those; otherwise probable attributed to the owner with the earliest support; non-call member reads of instance members are ignored
- [X] T027 [P] [US1] Write `tests/unit/detectors/web-apis.test.ts`: global API references count only when they resolve to the global scope (uses `tests/fixtures/lookalikes/`); member access on globals (`navigator.share`) maps to the BCD key of the member when it exists, else to the global
- [X] T028 [P] [US1] Write `tests/unit/detectors/syntax.test.ts`: every file in `tests/fixtures/syntax/` yields exactly its expected feature id
- [X] T029 [P] [US1] Write `tests/unit/guards.test.ts`: every pattern in `tests/fixtures/guarded/` marks the finding `guarded: true`; `not-guarded.js` does not
- [X] T030 [P] [US1] Write `tests/unit/writes.test.ts`: assignment targets, compound/logical assignment targets and `delete` operands produce no findings
- [X] T031 [P] [US1] Write `tests/unit/minimums.test.ts`: minimum = max support over findings that are certain ∧ ¬guarded ∧ ¬suppressed; `"not-supported"` wins over any version, `"unknown"` wins over versions but not over `"not-supported"`; no counting findings → `null`; ties keep all features in `limitedBy` sorted by id; `next` lists up to 5 next-highest features; `couldRiseTo` only when a probable, unguarded, unsuppressed finding is higher than `minimum`; `partialSince` copied from the limiting feature
- [X] T032 [P] [US1] Write `tests/integration/analyze-incident.test.ts` calling the library `analyze({ paths: ['tests/fixtures/incident'] })`: the independent-test expectations above, `toSorted` from string/comment absent, `Object.groupBy` present with `guarded: true` and not raising Safari to 17.4; and for `tests/fixtures/probable`: headline Safari 15.4 with `couldRiseTo` Safari 16
- [X] T033 [P] [US1] Write `tests/contract/report-schema.test.ts`: reports for every fixture directory validate against `schemas/report-1.json` with Ajv 2020; two runs produce byte-identical JSON; `datasets` equals the generated data versions
- [X] T034 [P] [US1] Write `tests/integration/cli-analyze.test.ts` running `node dist/bin/cli.js analyze …` (build in `beforeAll`): exit 0; text output contains "Safari" "16" "Array.prototype.toSorted" "app.js:3"; `--format json --output <tmp>` writes a valid report; `--browsers chrome,safari` limits rows; an unparsable file is listed as skipped and exit code stays 0; unknown flag exits 2

### Implementation for User Story 1

- [X] T035 [P] [US1] Implement `src/analysis/files.ts`: expand paths to files with extensions `.js .mjs .cjs .jsx .ts .mts .cts .tsx` (excluding `.d.ts`), always ignore `node_modules` and `.git` in `source` mode, apply extra ignore globs, return sorted POSIX paths relative to the root
- [X] T036 [P] [US1] Implement `src/analysis/writes.ts` (`isWriteOnly(node, parent)`) to pass T030
- [X] T037 [P] [US1] Implement `src/analysis/guards.ts`: maintain a stack of guarded member paths/globals while walking `IfStatement` consequents, `LogicalExpression &&` right operands, `ConditionalExpression` consequents and optional calls, recognising exactly the R6 patterns, to pass T029
- [X] T038 [P] [US1] Implement `src/data/syntax-map.ts` (AST node shape → feature id table for the R8 entries) and `src/analysis/detectors/syntax.ts` to pass T028
- [X] T039 [P] [US1] Implement `src/analysis/detectors/builtins.ts` (static members and instance calls with local receiver typing, research R5) to pass T026
- [X] T040 [P] [US1] Implement `src/analysis/detectors/web-apis.ts` using the global-reference set from `src/analysis/scope.ts` to pass T027
- [X] T041 [US1] Implement `src/analysis/walk.ts`: one traversal per file that tracks parents, consults `writes.ts` and `guards.ts`, dispatches to the three detectors, and emits `Finding`s with location and a trimmed snippet (max 120 characters) (depends on T036–T040)
- [X] T042 [P] [US1] Implement `src/model/minimums.ts` (`computeMinimums(findings, features, browsers)`) to pass T031, and `src/model/baseline.ts` deriving the report's Baseline status/year from counting findings
- [X] T043 [US1] Implement `src/analysis/analyze.ts` (`analyze(options): Promise<Report>`): discover files, parse, scope, walk, collect skipped files with reasons, compute minimums and baseline, fill `analyzed`, `datasets`, `tool`, sort findings by file, line, column, feature; release each file's AST before the next (depends on T035, T041, T042)
- [X] T044 [P] [US1] Implement `src/output/json.ts` (stable key order, 2-space indent, trailing newline) and `src/output/text.ts` (table Browser / Minimum / Limited by / Where using `cli-table3`, colours via `node:util` `styleText` honouring `NO_COLOR`, "Could rise to …" line, guarded/suppressed/skipped counts, `--details` per-browser `next` and all findings)
- [X] T045 [US1] Implement the `analyze` command in `src/bin/cli.ts` with `commander` per contracts/cli.md (`--format`, `--output`, `--browsers`, `--kind`, `--config` accepted but unused until US2, `--ignore`, `--details`; exit codes 0/2/3; human output on stdout, diagnostics on stderr) and add the shebang `#!/usr/bin/env node`
- [X] T046 [US1] Export the US1 public API from `src/index.ts`: `analyze`, `formatReport`, `REPORT_SCHEMA_VERSION` and the types listed in contracts/library-api.md
- [X] T047 [US1] Implement `scripts/bench.ts`: download `typescript@5.9` with `npm pack` into a temp directory, analyse `lib/typescript.js` with `kind: 'output'`, print duration and peak heap, and fail if duration ≥ 60 s or if any finding matches `reportError`, `Error.captureStackTrace` or `Error.stackTraceLimit`

**Checkpoint**: T020–T034 pass; quickstart Scenarios 1–3 and 6 behave as described. US1 is shippable as the MVP.

---

## Phase 4: User Story 2 - Know when a change raises the minimum browsers (Priority: P2)

**Goal**: compare two reports and report raised/lowered minimums with their cause (Markdown for PR
comments, empty when nothing changed), check minimums against browserslist targets, support
suppressions with mandatory reasons, and ship the official GitHub Action.

**Independent Test**: analysing `tests/fixtures/compare/base` (Safari 15.4) and
`tests/fixtures/compare/head` (adds `toSorted`) and running `compare --format markdown` prints
"Safari 15.4 → 16" with the feature and location; comparing a report with itself prints nothing
(quickstart Scenario 4).

### Fixtures for User Story 2 (write first)

- [X] T048 [P] [US2] Create `tests/fixtures/compare/base/app.js` (certain `findLast` on an array literal → Safari 15.4) and `tests/fixtures/compare/head/app.js` (same plus certain `toSorted` → Safari 16)
- [X] T049 [P] [US2] Create `tests/fixtures/suppressed/app.js` (the incident code with `// browser-requirements-ignore javascript.builtins.Array.toSorted -- polyfilled in main.js` above the `toSorted` line) and `tests/fixtures/suppressed-config/` with `browser-requirements.config.json` suppressing `api.structuredClone` with a reason; plus `tests/fixtures/bad-config/browser-requirements.config.json` with a suppression lacking `reason`

### Tests for User Story 2 (write first, must fail)

- [X] T050 [P] [US2] Write `tests/unit/compare.test.ts`: per browser `direction` is `raised`, `lowered` or `unchanged`; `cause` lists newly limiting features with their findings (raised) or features no longer present (lowered); `changed` is false when all unchanged; a dataset version mismatch is a warning, not a change; a missing/invalid base yields `errors` and never `changed: false` silently
- [X] T051 [P] [US2] Write `tests/unit/suppressions.test.ts`: inline comments suppress only the next line and only the named feature id; config suppressions honour `files` globs; suppressed findings keep `suppressed: { reason, source }` and are excluded from minimums; `suppressions[].matched` counts matches; a suppression without a non-empty `reason` or with an unknown feature id throws `ConfigError`
- [X] T052 [P] [US2] Write `tests/unit/targets.test.ts`: browserslist query → TargetSet using the R11 name map and lower bound of ranges (`"26.6-26.7"` → `"26.6"`); target violated when minimum > target or minimum is `"not-supported"`; browsers without BCD data go to `unknown` and never count as met; source is `"default"` (query `defaults`) when nothing is declared
- [X] T053 [P] [US2] Write `tests/contract/comparison-schema.test.ts` and `tests/contract/config-schema.test.ts`: comparisons validate against `schemas/comparison-1.json`; the fixture configs validate (or fail, for `bad-config`) against `schemas/config-1.json`
- [X] T054 [P] [US2] Write `tests/integration/cli-compare.test.ts`: markdown for base→head starts with `<!-- browser-requirements:comparison -->` and contains "Safari", "15.4", "16", "Array.prototype.toSorted", "app.js"; comparing a report with itself prints nothing and exits 0; a missing or invalid report exits 2
- [X] T055 [P] [US2] Write `tests/integration/cli-check.test.ts`: `check tests/fixtures/incident --targets "safari >= 15"` exits 1 and names `toSorted`, Safari 15 and the location; `check tests/fixtures/suppressed --targets "safari >= 15"` exits 0 and still prints the suppression reason; `check tests/fixtures/bad-config` exits 2; with no targets anywhere the output states that the browserslist `defaults` query was used

### Implementation for User Story 2

- [X] T056 [P] [US2] Implement `src/config/load.ts` (`loadConfig(path): Config`, lookup of `browser-requirements.config.json` in the root, validation equivalent to `schemas/config-1.json` without a runtime Ajv dependency, `ConfigError` with a clear message)
- [X] T057 [P] [US2] Implement `src/config/suppressions.ts` (parse inline `browser-requirements-ignore <feature-id> -- <reason>` comments from the parser's comment list; apply config and inline suppressions to findings) to pass T051
- [X] T058 [US2] Integrate configuration into `src/analysis/analyze.ts` and the `analyze` command: `config` option, `browsers`/`ignore` from config, suppressions applied before computing minimums, `report.suppressions` filled (depends on T056, T057)
- [X] T059 [P] [US2] Implement `src/model/compare.ts` (`compare(base, head): Comparison`) to pass T050
- [X] T060 [P] [US2] Implement `src/model/targets.ts` (`resolveTargets(query | undefined, root): TargetSet` using browserslist and its config lookup, `checkTargets(report, targets): TargetCheck`) to pass T052
- [X] T061 [P] [US2] Implement `src/output/markdown.ts` (`formatComparison(comparison, 'markdown')`: marker line, one row per raised/lowered browser "Safari 15.4 → 16", cause features with file:line links, lowered minimums shown as improvements, empty string when `changed` is false) and the `text`/`json` variants
- [X] T062 [US2] Add the `compare <base> <head>` and `check [paths...]` commands to `src/bin/cli.ts` per contracts/cli.md (exit codes: compare 0/2, check 0/1/2; announce the `defaults` query when used) (depends on T058–T061)
- [X] T063 [US2] Export `compare`, `checkTargets`, `formatComparison`, `loadConfig` and `ConfigError` from `src/index.ts`
- [X] T064 [US2] Create `action.yml` (composite) per contracts/github-action.md: inputs `paths`, `kind`, `build-command`, `targets`, `comment`, `github-token`; set up Node and install the action's own package; create a git worktree of the PR base SHA; run `analyze --format json` on base and head; run `compare --format markdown`; create, update or delete the single comment identified by the marker via `gh api` with the token; fail and comment when the base cannot be analysed; run `check` when `targets` is set; outputs `changed`, `report`, `comparison`
- [X] T065 [US2] Add `.github/workflows/self-check.yml` running the action from the repository itself (`uses: ./`) on pull requests with `paths: src`, permissions `contents: read` and `pull-requests: write`

**Checkpoint**: T048–T055 pass; quickstart Scenarios 4, 5 and 7 behave as described.

---

## Phase 5: Polish & Cross-Cutting Concerns

- [X] T066 [P] Add `.github/workflows/update-data.yml`: weekly schedule and manual dispatch; update `@mdn/browser-compat-data` and `web-features` to latest, run `pnpm generate:data` and `pnpm test`, open a pull request when `src/data/generated/features.json` changed
- [X] T067 [P] Rewrite the usage parts of `README.md`: real `analyze` / `compare` / `check` examples, configuration and suppression syntax, GitHub Action example; remove the "Current prototype" section; keep illustrative figures marked as such
- [X] T068 [P] Set package metadata in `package.json`: `version` `0.1.0`, `exports` (`.` → `dist/index.js` with types), `bin` unchanged, `engines` unchanged; verify `pnpm pack` contains only `dist`, `schemas`, `README.md`, `LICENSE`, `package.json`
- [X] T069 Run every scenario in `specs/001-browser-requirements-report/quickstart.md` and `pnpm bench`; record results (durations, peak heap) in the pull request description and fix any deviation before release

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: no dependencies.
- **Foundational (Phase 2)**: depends on Setup; blocks both user stories.
- **US1 (Phase 3)**: depends on Foundational.
- **US2 (Phase 4)**: depends on Foundational. Its tests and pure modules (T048–T057, T059–T061) can be
  built in parallel with US1, but T058 and T062 extend files created in US1 (`src/analysis/analyze.ts`,
  `src/bin/cli.ts`), and its fixtures need a working `analyze`, so US2 completes after US1.
- **Polish (Phase 5)**: after US1 and US2.

### Within each phase

- Fixtures and tests first; they must fail before implementation starts.
- Types → pure model functions → detectors → orchestration → output → CLI.
- Commit after each task or logical group (Conventional Commits).

### Key task dependencies

- T013 ← T012; T014 ← T012, T013; T015 ← T014; T016 ← T015
- T018, T019 ← T002
- T041 ← T036, T037, T038, T039, T040; T043 ← T035, T041, T042; T045 ← T043, T044
- T058 ← T043, T056, T057; T062 ← T045, T058, T059, T060, T061; T064 ← T062

---

## Parallel Examples

### Phase 2

```text
T007 tests/unit/version.test.ts
T008 tests/unit/build-features.test.ts
T009 tests/unit/browsers.test.ts
T010 tests/unit/parse.test.ts
T011 tests/unit/scope.test.ts
then: T017 src/data/browsers.ts · T018 src/analysis/parse.ts · T019 src/analysis/scope.ts
```

### User Story 1

```text
Fixtures: T020 incident · T021 probable · T022 guarded · T023 lookalikes · T024 syntax · T025 typescript
Tests:    T026–T034 (one file each)
Modules:  T035 files.ts · T036 writes.ts · T037 guards.ts · T038 syntax · T039 builtins.ts · T040 web-apis.ts · T042 minimums.ts
```

### User Story 2

```text
Tests:   T050 compare · T051 suppressions · T052 targets · T053 schemas · T054 cli-compare · T055 cli-check
Modules: T056 load.ts · T057 suppressions.ts · T059 compare.ts · T060 targets.ts · T061 markdown.ts
```

---

## Implementation Strategy

### MVP first (User Story 1)

1. Phase 1 Setup → Phase 2 Foundational.
2. Phase 3 (US1) → **stop and validate** with quickstart Scenarios 1–3 and `pnpm bench`.
3. Release `0.1.0-alpha` if useful: developers can already see their minimum browsers and why.

### Incremental delivery

1. US1 → MVP.
2. US2 → CLI `compare`/`check`, suppressions, then the GitHub Action.
3. Next milestones (separate task lists): US3 ship-aware analysis, US4 manifest, US5 impact and exports.

## Notes

- [P] tasks touch different files and do not depend on unfinished tasks.
- Every task names its file(s); follow contracts/ and data-model.md exactly for names and shapes.
- Milestone 1 tasks did not add source maps, dependency attribution, manifest or coverage. Milestone 3 tasks
  add source maps, dependency attribution and polyfills only (no manifest or coverage yet).

---

# Milestone 3: User Story 3 - Analyze what actually ships to users (Priority: P3)

**Input**: plan.md "Milestone 3 iteration", research.md R15–R21, data-model.md "Milestone 3 changes",
contracts/ (report schema 1.1.0, comparison `warnings`, config `includePolyfilled`, cli.md "Build output",
library-api.md), quickstart.md Scenarios 8–12, spec Clarifications of 2026-12-06.

**Goal**: analysing build output gives the truth about what ships: lowered syntax does not count,
findings map back to original sources, dependency findings name their package and version, polyfilled
features are listed but do not raise the minimums, unmapped files are analysed and reported, and minified
calls whose method name belongs to one built-in family are certain.

**Independent Test** (spec US3): `analyze tests/fixtures/ship/dist --kind output --format json` reports no
optional chaining, a certain `findLast` attributed to `late-dep` with its original location, and
`toSorted` / `at` listed as polyfilled without setting any minimum (quickstart Scenarios 8–10).

**Tests**: mandatory, written first and failing first (constitution VI), as in Milestone 1.

---

## Phase 6: Setup and foundation for Milestone 3

**Purpose**: dependencies, fixtures, types and schema 1.1.0. Plan delivery order step 1.

**⚠️ CRITICAL**: Phases 7–9 depend on this phase.

- [X] T070 Add dependencies with pnpm: runtime `@jridgewell/trace-mapping` (^0.3.31); dev `core-js-compat` (^3.51.0) and `esbuild` (^0.25) in `package.json`; run `pnpm install` and commit `pnpm-lock.yaml`
- [X] T071 Add to `.gitignore`, after the existing rules: `!tests/fixtures/ship/node_modules/` and `!tests/fixtures/ship/dist/` (and the same for `dist-unmapped/`) so the committed fixture dependency and bundles are tracked
- [X] T072 [P] [US3] Create the ship fixture sources: `tests/fixtures/ship/src/main.ts` (imports `./list.ts` and `late-dep`, uses optional chaining `o?.a ?? 0`, and `import 'core-js/actual/array/to-sorted'`), `tests/fixtures/ship/src/list.ts` (`export const sorted = (xs: number[]) => xs.toSorted((a, b) => a - b)` on a parameter, and `xs.at(-1)`), `tests/fixtures/ship/src/polyfills.ts` (`if (!Array.prototype.at) { Array.prototype.at = function (i) { /* … */ }; }`), `tests/fixtures/ship/package.json` (`{"name":"ship-fixture","private":true}`)
- [X] T073 [P] [US3] Create the fixture packages: `tests/fixtures/ship/node_modules/late-dep/package.json` (`{"name":"late-dep","version":"1.0.0","main":"index.js"}`) and `index.js` exporting `lastBig = (xs) => xs.findLast((x) => x > 1)`; `tests/fixtures/ship/node_modules/@scope/scoped-dep/package.json` (`version` `2.3.4`) and `index.js` using `'a'.replaceAll('a', 'b')` on a parameter; `tests/fixtures/ship/node_modules/core-js/package.json` (`version` `3.51.0`), `actual/array/to-sorted.js` requiring `../../modules/es.array.to-sorted.js`, and `modules/es.array.to-sorted.js` containing a minimal stand-in that defines `toSorted` through an internal helper (no real core-js code)
- [X] T074 [US3] Write `scripts/build-ship-fixture.ts` (run with `tsx`, added to `package.json` as `fixtures:ship`): with esbuild's JS API bundle `tests/fixtures/ship/src/main.ts` (`bundle`, `minify`, `sourcemap: true`, `sourcesContent: true`, `target: 'es2019'`, `format: 'esm'`, `absWorkingDir` the fixture dir) to `tests/fixtures/ship/dist/main.js` + `main.js.map`; then write `tests/fixtures/ship/dist-unmapped/` with `nomap.js` (bundle without `sourceMappingURL` and no adjacent map), `dangling.js` (`//# sourceMappingURL=dangling.js.map`, map absent), `invalid.js` + `invalid.js.map` (map content `{"version":2}`), and `inline.js` (inline `data:application/json;base64,` map) for R16; also a `tests/fixtures/ship/dist-webpack/` case with a hand-written map whose `sources` use `webpack://ship/./src/list.ts` and `webpack://ship/./node_modules/.pnpm/late-dep@1.0.0/node_modules/late-dep/index.js`; run it once and commit the outputs (depends on T070, T072, T073)
- [X] T075 [US3] Extend `src/model/types.ts` per data-model.md "Milestone 3 changes": `Origin` = `{ type: 'project' } | { type: 'dependency'; package: string; version?: string } | { type: 'unknown' }`; `Finding.generated?: Location`; `Finding.polyfilled?: { via: 'package' | 'pattern'; package?: string; location: Location }`; `Polyfill` (`feature`, `via`, `package?`, `location`); `UnmappedFile` (`file`, `reason: 'no-source-map' | 'source-map-not-found' | 'invalid-source-map'`, `detail?`); `Report.polyfills: Polyfill[]`, `Report.unmapped: UnmappedFile[]`, `Report.options: { includePolyfilled: boolean }`; `Comparison.warnings?: string[]`; `Config.includePolyfilled?: boolean`; `REPORT_SCHEMA_VERSION = '1.1.0'`
- [X] T076 [P] Copy the updated contracts to the published schemas: `contracts/report.schema.json` → `schemas/report-1.json`, `contracts/comparison.schema.json` → `schemas/comparison-1.json`, `contracts/config.schema.json` → `schemas/config-1.json` (keep `$id` values)
- [X] T077 [US3] Make `src/analysis/analyze.ts` emit `polyfills: []`, `unmapped: []` and `options: { includePolyfilled }` (from `AnalyzeOptions.includePolyfilled ?? config.includePolyfilled ?? false`), and accept `includePolyfilled` in `src/config/load.ts` validation (boolean only, else `ConfigError`); update `tests/contract/report-schema.test.ts` and `tests/contract/config-schema.test.ts` expectations for 1.1.0 (depends on T075, T076)

**Checkpoint**: `pnpm typecheck` and `pnpm test` pass; all Milestone 1 tests still green; reports validate against schema 1.1.0.

---

## Phase 7: Source maps and dependency attribution (US3 scenarios 1–2, FR-012)

**Purpose**: plan delivery order steps 2–4; quickstart Scenarios 8, 9 and 11.

### Tests for Phase 7 (write first, must fail)

- [ ] T078 [P] [US3] Write `tests/unit/sourcemaps.test.ts` for `src/analysis/sourcemaps.ts`: finds the **last** `//# sourceMappingURL=` (and legacy `//@`) comment; decodes inline base64 `data:` maps; falls back to `<file>.map` when there is no comment; reasons exactly `no-source-map`, `source-map-not-found` (with the missing path in `detail`), `invalid-source-map` (bad JSON, `version` ≠ 3, decode failure); `http:`/`https:` URLs → `source-map-not-found` without any network access; `mapPosition` converts the 1-based finding column to 0-based and back; path normalization strips `webpack://<name>/` (any `<scheme>://<name>/`) and a leading `./`, applies `sourceRoot`, resolves against the map's directory, and returns root-relative POSIX paths (may start with `../`, never absolute); an unmapped position returns `null` (fixtures from T074)
- [ ] T079 [P] [US3] Write `tests/unit/origin.test.ts` for `src/analysis/origin.ts`: `node_modules/late-dep/index.js` → `late-dep`; `node_modules/@scope/scoped-dep/index.js` → `@scope/scoped-dep`; `node_modules/.pnpm/late-dep@1.0.0/node_modules/late-dep/index.js` → `late-dep` (last `node_modules/` wins); version read from the package's `package.json` on disk when it exists and has a string `version`, else omitted; version lookups cached per package directory; paths without `node_modules/` → `{ type: 'project' }`; the package name must match `^(@[^/]+/)?[^/@][^/]*$`
- [ ] T080 [P] [US3] Write `tests/unit/detectors/builtins-output.test.ts`: in output mode, `e.toSorted()` and `e.findLast()` on unknown receivers are `certain` (Array/TypedArray family, attributed to the earliest-support candidate), `e.replaceAll()` is `certain` (single owner), `e.at()` and `e.includes()` stay `probable`; in source mode all four keep the Milestone 1 rule (unknown receiver → `probable`)
- [ ] T081 [P] [US3] Write `tests/integration/analyze-ship.test.ts` (library `analyze` on the committed fixtures): on `tests/fixtures/ship/dist` no finding has feature `javascript.operators.optional_chaining` and `analyzed.kind` is `output`; the `findLast` finding is certain with `location.file` `node_modules/late-dep/index.js`, `origin` `{ type: 'dependency', package: 'late-dep', version: '1.0.0' }`, `generated.file` `dist/main.js`, and a snippet taken from `sourcesContent`; project findings have `location.file` under `src/` and `origin.type` `project`; on `dist-unmapped` every file is analysed, findings keep build locations with `origin.type` `unknown`, `unmapped` lists `dangling.js`, `invalid.js` and `nomap.js` with their reasons (sorted by file) and not `inline.js`; on `dist-webpack` locations are `src/list.ts` and `node_modules/.pnpm/late-dep@1.0.0/node_modules/late-dep/index.js` attributed to `late-dep`; two runs produce byte-identical JSON
- [ ] T082 [P] [US3] Write `tests/integration/cli-analyze-output.test.ts`: `analyze tests/fixtures/ship/dist-unmapped --kind output` exits 0 and prints an `Unmapped:` section after the table with one line per file and reason (contracts/cli.md); for `tests/fixtures/ship/dist` the "Where" column shows `node_modules/late-dep/index.js:<line>:<col> (late-dep 1.0.0)` for the dependency finding

### Implementation for Phase 7

- [ ] T083 [P] [US3] Implement `src/analysis/sourcemaps.ts` with `@jridgewell/trace-mapping` (`TraceMap`, `originalPositionFor`, `sourceContentFor`): `loadSourceMap(file, code, root): { map: LoadedMap } | { unmapped: UnmappedFile }` per research R16, `mapPosition(map, line, column): { file, line, column } | null`, `sourceLine(map, file, line): string | undefined`, and path normalization per R17, to pass T078
- [ ] T084 [P] [US3] Implement `src/analysis/origin.ts`: `originOf(originalPath, root, cache): Origin` per research R18, to pass T079
- [ ] T085 [US3] Map findings in `src/analysis/analyze.ts` when `kind` is `output`: after a file parses, load its map (T083); for each finding replace `location` with the mapped position, set `generated` to the build position, take `snippet` from `sourceLine` when available (trimmed, max 120 chars), set `origin` via `originOf`; unmapped positions keep the build location with `origin: { type: 'unknown' }`; unmapped files keep build locations with `origin: { type: 'unknown' }` and add an `UnmappedFile` to `report.unmapped`; drop the map with the AST after each file (R21); keep findings sorted by the (mapped) location; `.map` files are never analysed (depends on T077, T083, T084)
- [ ] T086 [US3] Pass the analysis kind to the walk (`analyzeSource(file, code, { kind })` in `src/analysis/walk.ts`, a `kind` field on `WalkContext` in `src/analysis/context.ts`) and implement the output-mode family rule in `detectInstanceCall` in `src/analysis/detectors/builtins.ts`: when the receiver is unknown and `kind === 'output'`, report `certain` if every candidate owner is in one family (`{Array, TypedArray}` or a single owner), using the earliest-support candidate; otherwise `probable` (research R20), to pass T080 (depends on T085 for the `analyze` call site)
- [ ] T087 [US3] Read inline suppressions from original sources in `src/config/suppressions.ts` and `src/analysis/analyze.ts`: for each original source that received at least one mapped finding and has `sourcesContent`, parse it with `parseFile` and apply `parseInlineSuppressions` to the findings located in that source; config suppression `files` globs match the mapped `location.file` (research R17) (depends on T085)
- [ ] T088 [US3] Update `src/output/text.ts`: "Where" column appends ` (<package> <version>)` (or ` (<package>)`) for dependency findings; print the `Unmapped:` section from contracts/cli.md after the table when `report.unmapped` is not empty; `--details` shows `generated` positions for mapped findings, to pass T082 (depends on T085)

**Checkpoint**: T078–T082 pass; quickstart Scenarios 8, 9 and 11 behave as described.

---

## Phase 8: Polyfill recognition (US3 scenario 3, FR-013)

**Purpose**: plan delivery order steps 5–6; quickstart Scenario 10.

### Tests for Phase 8 (write first, must fail)

- [ ] T089 [P] [US3] Write `tests/unit/build-polyfills.test.ts` for the generator: `es.array.to-sorted` → `javascript.builtins.Array.toSorted`; `es.typed-array.to-sorted` → `javascript.builtins.TypedArray.toSorted`; `es.object.group-by` → `javascript.builtins.Object.groupBy`; `web.structured-clone` → `api.structuredClone`; `esnext.*` modules and modules with no BCD key are dropped; es-shims names `array.prototype.tosorted`, `object.groupby`, `string.prototype.replaceall` map to their features; the six reviewed single-feature packages from research R19 map as listed; output is sorted and deterministic
- [ ] T090 [P] [US3] Write `tests/unit/polyfills.test.ts` for `src/analysis/polyfills.ts`, package recognition: map `sources` containing `node_modules/core-js/modules/es.array.to-sorted.js` → `toSorted` via `package` `core-js`; specifiers `core-js/actual/array/to-sorted`, `core-js/stable/object/group-by`, `core-js/modules/es.array.to-sorted.js` in `import`, side-effect `import '…'` and `require('…')`; whole-package `core-js`, `core-js/stable`, `core-js/actual`, `core-js/full` cover every mapped core-js feature; `array.prototype.tosorted` and `whatwg-fetch` as packages; type-only imports are ignored
- [ ] T091 [P] [US3] Write `tests/unit/install-patterns.test.ts`, positives: `if (!Array.prototype.at) Array.prototype.at = f`; `if (!('at' in Array.prototype)) …`; `if (typeof Array.prototype.at !== 'function') …`; `Array.prototype.at || (Array.prototype.at = f)`; `Array.prototype.at ||= f`; `Array.prototype.at = Array.prototype.at || f`; `Object.defineProperty(Array.prototype, 'at', …)`, `Reflect.defineProperty(…)`, `Object.defineProperties(Array.prototype, { at: … })`; static `Object.groupBy ||= f`; global `if (!globalThis.structuredClone) globalThis.structuredClone = f` (also `window.`, `self.`); look-alikes that must NOT be installs: unconditional `Array.prototype.at = f`, an assignment guarded by a different member (`if (!Array.prototype.flat) Array.prototype.at = f`), assignment in the truthy branch (`if (Array.prototype.at) Array.prototype.at = f`), `defineProperty` with a computed non-literal key, and a locally shadowed `Array`
- [ ] T092 [P] [US3] Extend `tests/unit/minimums.test.ts`: a polyfilled certain finding does not count unless `includePolyfilled` is true; `couldRiseTo` ignores polyfilled probable findings likewise
- [ ] T093 [P] [US3] Extend `tests/integration/analyze-ship.test.ts`: on `tests/fixtures/ship/dist`, `polyfills` contains `javascript.builtins.Array.toSorted` (`via: 'package'`, `package: 'core-js'`, location in `node_modules/core-js/…`) and `javascript.builtins.Array.at` (`via: 'pattern'`, location `src/polyfills.ts:<line>:<col>`), sorted by feature id, one entry per feature, `package` preferred over `pattern` when both match; matching findings carry `polyfilled` and set no minimum; with `includePolyfilled: true` Safari is at least 16 and `options.includePolyfilled` is `true`; source-mode analysis of `tests/fixtures/ship/src` also recognizes the core-js import and the pattern
- [ ] T094 [P] [US3] Extend `tests/unit/compare.test.ts`: a feature that becomes polyfilled in head lowers the minimum and the cause names the polyfill; reports with different `options.includePolyfilled` add a message to `warnings` and do not set `errors`

### Implementation for Phase 8

- [ ] T095 [US3] Extend `scripts/lib/build-features.ts` and `scripts/generate-data.ts` to add a `polyfills` table to `src/data/generated/features.json` (`{ modules: Record<string, FeatureId[]>, packages: Record<string, FeatureId[]>, wholePackages: string[] }`) from `core-js-compat/modules`, the built-in features (es-shims names) and the reviewed list in research R19; record `core-js-compat` in `datasets`; run `pnpm generate:data` and commit the result, to pass T089
- [ ] T096 [P] [US3] Implement `src/data/polyfills.ts`: typed lookups `featuresForModulePath(path)`, `featuresForSpecifier(specifier)`, `featuresForPackage(name)` over the generated table (core-js entry-point paths `core-js/{actual,stable,full,es,web}/<owner>/<member>` converted to the same keys as modules) (depends on T095)
- [ ] T097 [US3] Implement `src/analysis/polyfills.ts`: `polyfillsFromSources(sources, root)` (map `sources` → package polyfills with the first source as location) and `polyfillsFromSpecifiers(specifiers)`; collect `import`/`require` specifiers with their locations and install patterns (research R19) during the existing walk in `src/analysis/walk.ts`, returning them in `FileAnalysis`; patterns resolve owners only when the root identifier is a true global (scope analysis), to pass T090 and T091 (depends on T096)
- [ ] T098 [US3] Wire polyfills into `src/analysis/analyze.ts` and `src/model/minimums.ts`: merge polyfills from every file (and every map's `sources`) into `report.polyfills` (one per feature, earliest by location, `package` before `pattern`); mark matching findings `polyfilled` across the whole analysis (Clarification Q5); `counts()` and could-rise-to exclude polyfilled findings unless `includePolyfilled`; to pass T092 and T093 (depends on T085, T097)
- [ ] T099 [US3] Update `src/model/compare.ts`: name the polyfill in the cause when a minimum is lowered because a feature became polyfilled; add `warnings` when `options.includePolyfilled` differs (treat a missing `options` in a 1.0.0 report as `false`), to pass T094
- [ ] T100 [US3] Add `--include-polyfilled` to `analyze` and `check` in `src/bin/cli.ts`; pass `includePolyfilled` through `src/index.ts`; text output adds `Polyfilled: N` to the summary line and `--details` lists each polyfill with how it was recognized (contracts/cli.md); `src/output/markdown.ts` shows the package for dependency findings in causes (depends on T098, T099)

**Checkpoint**: T089–T094 pass; quickstart Scenario 10 behaves as described.

---

## Phase 9: Polish for Milestone 3

- [ ] T101 Update `scripts/bench.ts`: generate a source map for the minified run (esbuild `transform` of typescript.js with `minify` and `sourcemap: 'external'` written next to it) and analyse it; print the number of findings that are certain only because of the output rule (R20) and the resulting minimums; keep the 60 s limit and the `FORBIDDEN` false-positive check; record results for the PR description (quickstart Scenario 12)
- [ ] T102 [P] Update `README.md`: Status table (ship-aware done), a "Analyse your build" section (`--kind output`, source maps, dependency names, `Unmapped`, polyfills and `--include-polyfilled`), the glossary rows for **Polyfilled**, **Origin** and **Unmapped**, and the GitHub Action `kind: output` + `build-command` example
- [ ] T103 [P] Update `contracts/github-action.md` and `action.yml` only if needed so `kind: output` passes no extra flags (maps are automatic); add a note that unmapped files never fail the action
- [ ] T104 Bump `version` in `package.json` to `0.2.0`; run `pnpm typecheck`, `pnpm test`, `pnpm build`, every quickstart scenario 1–12 and `pnpm bench`; fix any deviation before release

---

## Milestone 3 dependencies & execution order

- **Phase 6** first: T070 → T074; T075 → T077; T076 ∥ T072, T073.
- **Phase 7** after Phase 6: tests T078–T082 in parallel; T083 ∥ T084 → T085 → T086, T087, T088.
- **Phase 8** after T085 (it needs mapped sources and the walk changes of T086): tests T089–T094 in
  parallel; T095 → T096 → T097 → T098 → T099 → T100.
- **Phase 9** after Phases 7 and 8.
- `src/analysis/walk.ts` is touched by T086 and T097, and `src/analysis/analyze.ts` by T077, T085, T087
  and T098: do those sequentially.

## Milestone 3 parallel examples

```text
Phase 6:  T072 fixture sources · T073 fixture packages · T076 schemas
Phase 7:  T078 sourcemaps.test · T079 origin.test · T080 builtins-output.test · T081 analyze-ship.test · T082 cli-analyze-output.test
          then T083 sourcemaps.ts ∥ T084 origin.ts
Phase 8:  T089 build-polyfills.test · T090 polyfills.test · T091 install-patterns.test · T092 minimums · T093 analyze-ship · T094 compare
Phase 9:  T102 README ∥ T103 action docs
```

## Milestone 3 implementation strategy

1. Phase 6 → nothing changes for users; schema 1.1.0 is in place.
2. Phase 7 → **first useful increment**: `--kind output` maps locations and names dependencies, and minified
   dependency code moves the minimums. Validate with Scenarios 8, 9, 11 and the benchmark before going on.
3. Phase 8 → polyfills stop inflating the minimums (Scenario 10).
4. Phase 9 → docs, benchmark, release `0.2.0`.
