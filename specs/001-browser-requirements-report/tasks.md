---

description: "Task list for Browser Requirements Report, Milestones 1 (US1 + US2) and 3 (US3), done, and Milestone 4 (US4)"
---

# Tasks: Browser Requirements Report (Milestones 1, 3 and 4)

**Input**: Design documents from `specs/001-browser-requirements-report/`

**Prerequisites**: [plan.md](plan.md), [spec.md](spec.md), [research.md](research.md),
[data-model.md](data-model.md), [contracts/](contracts/), [quickstart.md](quickstart.md)

**Scope**: Milestone 1 = User Story 1 (P1) and User Story 2 (P2), Phases 1–5, complete in 0.1.
Milestone 3 = User Story 3 (P3), Phases 6–9, complete in 0.2. Milestone 4 = User Story 4 (P4), Phases 10–15
at the end of this file. US5 will get its own task list.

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

- [X] T078 [P] [US3] Write `tests/unit/sourcemaps.test.ts` for `src/analysis/sourcemaps.ts`: finds the **last** `//# sourceMappingURL=` (and legacy `//@`) comment; decodes inline base64 `data:` maps; falls back to `<file>.map` when there is no comment; reasons exactly `no-source-map`, `source-map-not-found` (with the missing path in `detail`), `invalid-source-map` (bad JSON, `version` ≠ 3, decode failure); `http:`/`https:` URLs → `source-map-not-found` without any network access; `mapPosition` converts the 1-based finding column to 0-based and back; path normalization strips `webpack://<name>/` (any `<scheme>://<name>/`) and a leading `./`, applies `sourceRoot`, resolves against the map's directory, and returns root-relative POSIX paths (may start with `../`, never absolute); an unmapped position returns `null` (fixtures from T074)
- [X] T079 [P] [US3] Write `tests/unit/origin.test.ts` for `src/analysis/origin.ts`: `node_modules/late-dep/index.js` → `late-dep`; `node_modules/@scope/scoped-dep/index.js` → `@scope/scoped-dep`; `node_modules/.pnpm/late-dep@1.0.0/node_modules/late-dep/index.js` → `late-dep` (last `node_modules/` wins); version read from the package's `package.json` on disk when it exists and has a string `version`, else omitted; version lookups cached per package directory; paths without `node_modules/` → `{ type: 'project' }`; the package name must match `^(@[^/]+/)?[^/@][^/]*$`
- [X] T080 [P] [US3] Write `tests/unit/detectors/builtins-output.test.ts`: in output mode, `e.toSorted()` and `e.findLast()` on unknown receivers are `certain` (Array/TypedArray family, attributed to the earliest-support candidate), `e.replaceAll()` is `certain` (single owner), `e.at()` and `e.includes()` stay `probable`; in source mode all four keep the Milestone 1 rule (unknown receiver → `probable`)
- [X] T081 [P] [US3] Write `tests/integration/analyze-ship.test.ts` (library `analyze` on the committed fixtures): on `tests/fixtures/ship/dist` no finding has feature `javascript.operators.optional_chaining` and `analyzed.kind` is `output`; the `findLast` finding is certain with `location.file` `node_modules/late-dep/index.js`, `origin` `{ type: 'dependency', package: 'late-dep', version: '1.0.0' }`, `generated.file` `dist/main.js`, and a snippet taken from `sourcesContent`; project findings have `location.file` under `src/` and `origin.type` `project`; on `dist-unmapped` every file is analysed, findings keep build locations with `origin.type` `unknown`, `unmapped` lists `dangling.js`, `invalid.js` and `nomap.js` with their reasons (sorted by file) and not `inline.js`; on `dist-webpack` locations are `src/list.ts` and `node_modules/.pnpm/late-dep@1.0.0/node_modules/late-dep/index.js` attributed to `late-dep`; two runs produce byte-identical JSON
- [X] T082 [P] [US3] Write `tests/integration/cli-analyze-output.test.ts`: `analyze tests/fixtures/ship/dist-unmapped --kind output` exits 0 and prints an `Unmapped:` section after the table with one line per file and reason (contracts/cli.md); for `tests/fixtures/ship/dist` the "Where" column shows `node_modules/late-dep/index.js:<line>:<col> (late-dep 1.0.0)` for the dependency finding

### Implementation for Phase 7

- [X] T083 [P] [US3] Implement `src/analysis/sourcemaps.ts` with `@jridgewell/trace-mapping` (`TraceMap`, `originalPositionFor`, `sourceContentFor`): `loadSourceMap(file, code, root): { map: LoadedMap } | { unmapped: UnmappedFile }` per research R16, `mapPosition(map, line, column): { file, line, column } | null`, `sourceLine(map, file, line): string | undefined`, and path normalization per R17, to pass T078
- [X] T084 [P] [US3] Implement `src/analysis/origin.ts`: `originOf(originalPath, root, cache): Origin` per research R18, to pass T079
- [X] T085 [US3] Map findings in `src/analysis/analyze.ts` when `kind` is `output`: after a file parses, load its map (T083); for each finding replace `location` with the mapped position, set `generated` to the build position, take `snippet` from `sourceLine` when available (trimmed, max 120 chars), set `origin` via `originOf`; unmapped positions keep the build location with `origin: { type: 'unknown' }`; unmapped files keep build locations with `origin: { type: 'unknown' }` and add an `UnmappedFile` to `report.unmapped`; drop the map with the AST after each file (R21); keep findings sorted by the (mapped) location; `.map` files are never analysed (depends on T077, T083, T084)
- [X] T086 [US3] Pass the analysis kind to the walk (`analyzeSource(file, code, { kind })` in `src/analysis/walk.ts`, a `kind` field on `WalkContext` in `src/analysis/context.ts`) and implement the output-mode family rule in `detectInstanceCall` in `src/analysis/detectors/builtins.ts`: when the receiver is unknown and `kind === 'output'`, report `certain` if every candidate owner is in one family (`{Array, TypedArray}` or a single owner), using the earliest-support candidate; otherwise `probable` (research R20), to pass T080 (depends on T085 for the `analyze` call site)
- [X] T087 [US3] Read inline suppressions from original sources in `src/config/suppressions.ts` and `src/analysis/analyze.ts`: for each original source that received at least one mapped finding and has `sourcesContent`, parse it with `parseFile` and apply `parseInlineSuppressions` to the findings located in that source; config suppression `files` globs match the mapped `location.file` (research R17) (depends on T085)
- [X] T088 [US3] Update `src/output/text.ts`: "Where" column appends ` (<package> <version>)` (or ` (<package>)`) for dependency findings; print the `Unmapped:` section from contracts/cli.md after the table when `report.unmapped` is not empty; `--details` shows `generated` positions for mapped findings, to pass T082 (depends on T085)

**Checkpoint**: T078–T082 pass; quickstart Scenarios 8, 9 and 11 behave as described.

---

## Phase 8: Polyfill recognition (US3 scenario 3, FR-013)

**Purpose**: plan delivery order steps 5–6; quickstart Scenario 10.

### Tests for Phase 8 (write first, must fail)

- [X] T089 [P] [US3] Write `tests/unit/build-polyfills.test.ts` for the generator: `es.array.to-sorted` → `javascript.builtins.Array.toSorted`; `es.typed-array.to-sorted` → `javascript.builtins.TypedArray.toSorted`; `es.object.group-by` → `javascript.builtins.Object.groupBy`; `web.structured-clone` → `api.structuredClone`; `esnext.*` modules and modules with no BCD key are dropped; es-shims names `array.prototype.tosorted`, `object.groupby`, `string.prototype.replaceall` map to their features; the six reviewed single-feature packages from research R19 map as listed; output is sorted and deterministic
- [X] T090 [P] [US3] Write `tests/unit/polyfills.test.ts` for `src/analysis/polyfills.ts`, package recognition: map `sources` containing `node_modules/core-js/modules/es.array.to-sorted.js` → `toSorted` via `package` `core-js`; specifiers `core-js/actual/array/to-sorted`, `core-js/stable/object/group-by`, `core-js/modules/es.array.to-sorted.js` in `import`, side-effect `import '…'` and `require('…')`; whole-package `core-js`, `core-js/stable`, `core-js/actual`, `core-js/full` cover every mapped core-js feature; `array.prototype.tosorted` and `whatwg-fetch` as packages; type-only imports are ignored
- [X] T091 [P] [US3] Write `tests/unit/install-patterns.test.ts`, positives: `if (!Array.prototype.at) Array.prototype.at = f`; `if (!('at' in Array.prototype)) …`; `if (typeof Array.prototype.at !== 'function') …`; `Array.prototype.at || (Array.prototype.at = f)`; `Array.prototype.at ||= f`; `Array.prototype.at = Array.prototype.at || f`; `Object.defineProperty(Array.prototype, 'at', …)`, `Reflect.defineProperty(…)`, `Object.defineProperties(Array.prototype, { at: … })`; static `Object.groupBy ||= f`; global `if (!globalThis.structuredClone) globalThis.structuredClone = f` (also `window.`, `self.`); look-alikes that must NOT be installs: unconditional `Array.prototype.at = f`, an assignment guarded by a different member (`if (!Array.prototype.flat) Array.prototype.at = f`), assignment in the truthy branch (`if (Array.prototype.at) Array.prototype.at = f`), `defineProperty` with a computed non-literal key, and a locally shadowed `Array`
- [X] T092 [P] [US3] Extend `tests/unit/minimums.test.ts`: a polyfilled certain finding does not count unless `includePolyfilled` is true; `couldRiseTo` ignores polyfilled probable findings likewise
- [X] T093 [P] [US3] Extend `tests/integration/analyze-ship.test.ts`: on `tests/fixtures/ship/dist`, `polyfills` contains `javascript.builtins.Array.toSorted` (`via: 'package'`, `package: 'core-js'`, location in `node_modules/core-js/…`) and `javascript.builtins.Array.at` (`via: 'pattern'`, location `src/polyfills.ts:<line>:<col>`), sorted by feature id, one entry per feature, `package` preferred over `pattern` when both match; matching findings carry `polyfilled` and set no minimum; with `includePolyfilled: true` Safari is at least 16 and `options.includePolyfilled` is `true`; source-mode analysis of `tests/fixtures/ship/src` also recognizes the core-js import and the pattern
- [X] T094 [P] [US3] Extend `tests/unit/compare.test.ts`: a feature that becomes polyfilled in head lowers the minimum and the cause names the polyfill; reports with different `options.includePolyfilled` add a message to `warnings` and do not set `errors`

### Implementation for Phase 8

- [X] T095 [US3] Extend `scripts/lib/build-features.ts` and `scripts/generate-data.ts` to add a `polyfills` table to `src/data/generated/features.json` (`{ modules: Record<string, FeatureId[]>, packages: Record<string, FeatureId[]>, wholePackages: string[] }`) from `core-js-compat/modules`, the built-in features (es-shims names) and the reviewed list in research R19; record `core-js-compat` in `datasets`; run `pnpm generate:data` and commit the result, to pass T089
- [X] T096 [P] [US3] Implement `src/data/polyfills.ts`: typed lookups `featuresForModulePath(path)`, `featuresForSpecifier(specifier)`, `featuresForPackage(name)` over the generated table (core-js entry-point paths `core-js/{actual,stable,full,es,web}/<owner>/<member>` converted to the same keys as modules) (depends on T095)
- [X] T097 [US3] Implement `src/analysis/polyfills.ts`: `polyfillsFromSources(sources, root)` (map `sources` → package polyfills with the first source as location) and `polyfillsFromSpecifiers(specifiers)`; collect `import`/`require` specifiers with their locations and install patterns (research R19) during the existing walk in `src/analysis/walk.ts`, returning them in `FileAnalysis`; patterns resolve owners only when the root identifier is a true global (scope analysis), to pass T090 and T091 (depends on T096)
- [X] T098 [US3] Wire polyfills into `src/analysis/analyze.ts` and `src/model/minimums.ts`: merge polyfills from every file (and every map's `sources`) into `report.polyfills` (one per feature, earliest by location, `package` before `pattern`); mark matching findings `polyfilled` across the whole analysis (Clarification Q5); `counts()` and could-rise-to exclude polyfilled findings unless `includePolyfilled`; to pass T092 and T093 (depends on T085, T097)
- [X] T099 [US3] Update `src/model/compare.ts`: name the polyfill in the cause when a minimum is lowered because a feature became polyfilled; add `warnings` when `options.includePolyfilled` differs (treat a missing `options` in a 1.0.0 report as `false`), to pass T094
- [X] T100 [US3] Add `--include-polyfilled` to `analyze` and `check` in `src/bin/cli.ts`; pass `includePolyfilled` through `src/index.ts`; text output adds `Polyfilled: N` to the summary line and `--details` lists each polyfill with how it was recognized (contracts/cli.md); `src/output/markdown.ts` shows the package for dependency findings in causes (depends on T098, T099)

**Checkpoint**: T089–T094 pass; quickstart Scenario 10 behaves as described.

---

## Phase 9: Polish for Milestone 3

- [X] T101 Update `scripts/bench.ts`: generate a source map for the minified run (esbuild `transform` of typescript.js with `minify` and `sourcemap: 'external'` written next to it) and analyse it; print the number of findings that are certain only because of the output rule (R20) and the resulting minimums; keep the 60 s limit and the `FORBIDDEN` false-positive check; record results for the PR description (quickstart Scenario 12)
- [X] T102 [P] Update `README.md`: Status table (ship-aware done), a "Analyse your build" section (`--kind output`, source maps, dependency names, `Unmapped`, polyfills and `--include-polyfilled`), the glossary rows for **Polyfilled**, **Origin** and **Unmapped**, and the GitHub Action `kind: output` + `build-command` example
- [X] T103 [P] Update `contracts/github-action.md` and `action.yml` only if needed so `kind: output` passes no extra flags (maps are automatic); add a note that unmapped files never fail the action
- [X] T104 Bump `version` in `package.json` to `0.2.0`; run `pnpm typecheck`, `pnpm test`, `pnpm build`, every quickstart scenario 1–12 and `pnpm bench`; fix any deviation before release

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

---

# Milestone 4: User Story 4 - Publish and inherit minimums through a compatibility manifest (Priority: P4)

**Input**: plan.md "Milestone 4 iteration" (including "Decisions to confirm", confirmed by the user on
2026-12-06), research.md R22–R29, data-model.md "Milestone 4 changes", contracts/ (new
`manifest.schema.json` and `manifest-spec.md`, report schema 1.2.0, comparison `inheritedCause`, config
`inherit`/`inheritDevDependencies`, cli.md `manifest` command and "Inherited manifests", library-api.md,
github-action.md item 8), quickstart.md Scenarios 13–18.

**Goal**: a library generates its manifest (`package.json` → `browserRequirements`) from the computed
minimums and keeps it up to date; an application's analysis walks its production dependency graph, merges
every valid manifest attributed to its package and dataset, prefers the analysis for dependencies actually
bundled (flagging disagreements), and comparisons and target checks name the package responsible.

**Independent Test** (spec US4): generate a manifest from `tests/fixtures/manifest/lib`, and confirm that
analysing `tests/fixtures/manifest/app` (which depends on that library through a committed `node_modules`)
reports the library's minimums, cites the manifest and its dataset version as their source
(quickstart Scenarios 13 and 15).

**Tests**: mandatory, written first and failing first (constitution VI), as in Milestones 1 and 3.

**Conventions added for this milestone**:

- "Manifest" always means the value of `browserRequirements` in a `package.json` (research R22).
- Manifest paths in reports are root-relative POSIX paths of the `package.json` where resolution first
  found the package (never real paths, never absolute; may start with `../`).
- "Consumer package" = the nearest `package.json` at or above the deepest directory common to the analysed
  paths (research R25 step 1).
- Support ordering everywhere: `null` < versions < `"unknown"` < `"not-supported"` (`compareSupport` /
  `maxSupport` in `src/model/version.ts`; treat `null` as lowest).

---

## Phase 10: Setup and foundation for Milestone 4

**Purpose**: fixtures, types, schemas 1.2.0 / manifest 1.0.0 with `inherited` always `disabled`. Plan
delivery order step 1.

**⚠️ CRITICAL**: Phases 11–14 depend on this phase.

- [X] T105 [P] [US4] Create the library fixtures: `tests/fixtures/manifest/lib/package.json` (`{ "name": "list-utils", "version": "2.0.0", "main": "dist/index.js", "files": ["dist"] }` written with 2-space indentation and a final newline, no `browserRequirements`), `tests/fixtures/manifest/lib/dist/index.js` (`export const sortDesc = (xs) => [...xs].toSorted((a, b) => b - a);` on a spread array literal so `toSorted` is certain in source and output mode, plus `export const first = (xs) => xs[0];`); `tests/fixtures/manifest/lib-stale/` with the same `dist/index.js` and a `package.json` whose `browserRequirements` is a valid manifest except `browsers.safari.minimum` = `"15.4"` and `limitedBy` = `["javascript.builtins.Array.at"]`
- [X] T106 [P] [US4] Create the application fixture `tests/fixtures/manifest/app/`: `package.json` with `dependencies` `{ "list-utils": "^2.0.0", "plain-dep": "^1.0.0", "bad-lib": "^0.1.0", "missing-dep": "^1.0.0" }` and `devDependencies` `{ "dev-only": "^1.0.0" }`; `src/main.js` using `[1, 2, 3].at(-1)` (certain, Safari 15.4); committed `node_modules/`: `list-utils/package.json` (`version` `2.0.0`, valid manifest with `datasets["browser-compat-data"]` = `"7.2.0"`, `generator.version` `"0.3.0"`, `analyzed` `"output"`, Safari/Safari iOS 16, Chrome/Edge 110, Firefox 115, every other default browser present, all limited by `javascript.builtins.Array.toSorted`), `plain-dep/package.json` (`version` `1.0.0`, no manifest, `dependencies` `{ "deep-dep": "^1.0.0" }`), `deep-dep/package.json` (`version` `1.2.0`, manifest listing **only** `chrome` 117 and `firefox` 119, both limited by `javascript.builtins.Object.groupBy`), `bad-lib/package.json` (`version` `0.1.0`, manifest with `schemaVersion` `"2.0.0"`), `dev-only/package.json` (`version` `1.0.0`, manifest with Safari 18); no `missing-dep` directory. Each fixture package has an `index.js` (`export {};`). Add `!tests/fixtures/manifest/**/node_modules/` and `!tests/fixtures/manifest/bundled/dist/` to `.gitignore` after the Milestone 3 rules
- [X] T107 [P] [US4] Create the bundled fixture sources `tests/fixtures/manifest/bundled/`: `package.json` with `dependencies` `{ "lagging-lib": "^1.0.0", "shaken-lib": "^1.0.0", "external-lib": "^1.0.0" }`; `src/main.js` importing `lastBig` from `lagging-lib` and `double` from `shaken-lib`; `node_modules/lagging-lib/` (`version` `1.0.0`, manifest Safari/Safari iOS `"15"`, `index.js` exporting `lastBig = (xs) => xs.findLast((x) => x > 1)`); `node_modules/shaken-lib/` (`version` `1.0.0`, manifest Safari 17.4 limited by `javascript.builtins.Object.groupBy`, `index.js` exporting `double = (x) => x * 2` and `group = (xs) => Object.groupBy(xs, String)`, so tree-shaking drops `group`); `node_modules/external-lib/` (`version` `1.0.0`, manifest Safari 16, never imported)
- [X] T108 [US4] Extend `scripts/build-ship-fixture.ts` to also bundle `tests/fixtures/manifest/bundled/src/main.js` with the same esbuild options as the ship bundle (`bundle`, `minify`, `sourcemap: true`, `sourcesContent: true`, `target: 'es2019'`, `format: 'esm'`, `treeShaking: true`, `absWorkingDir` the fixture dir) to `tests/fixtures/manifest/bundled/dist/main.js` + `main.js.map`; run `pnpm fixtures:ship` and commit the outputs; check the map's `sources` contain `node_modules/lagging-lib/index.js` and `node_modules/shaken-lib/index.js` and the bundle contains no `groupBy` (depends on T107)
- [X] T109 [US4] Extend `src/model/types.ts` per data-model.md "Milestone 4 changes": `ManifestBrowser` (`minimum: Support | null`, `limitedBy: FeatureId[]`, `partialSince?: Version`, `couldRiseTo?: { version: Support; feature: FeatureId }`); `Manifest` (`schemaVersion`, `generator: { name: string; version: string }`, `analyzed: 'source' | 'output'`, `datasets: Datasets`, `browsers: Record<BrowserId, ManifestBrowser>`, `where?: Record<FeatureId, string>`, `baseline?: Report['baseline']`, `suppressions?: { feature: FeatureId; reason: string }[]`); `InheritedPackage` (`package`, `version?`, `manifest`, `used: 'manifest' | 'analysis'`, `browsers: Record<BrowserId, Support | null>`, `limitedBy: Record<BrowserId, FeatureId[]>`, `missingBrowsers: BrowserId[]`, `datasets: Record<string, string>`, `analyzed`, `disagreements?: { browser; manifest: Support | null; analysis: Support | null; direction: 'analysis-higher' | 'analysis-lower' }[]`); `Inherited` (`status: 'read' | 'disabled' | 'no-package-json' | 'not-installed'`, `packages`, `withoutManifest: string[]`, `invalid: { package; manifest; reason }[]`, `missing: string[]`); `PackageRef` (`package`, `version?`, `features: FeatureId[]`); `BrowserMinimum.codeMinimum?: Support | null`, `BrowserMinimum.limitedByPackages?: PackageRef[]`, `couldRiseTo.package?: string`; `Report.inherited: Inherited`; `ReportOptions.inheritDevDependencies: boolean`; comparison row `inheritedCause?: { package; version?; baseVersion?; minimum: Support | null; features: FeatureId[] }[]`; `TargetCheck` violation `packages?: PackageRef[]`; `Config.inherit?: boolean`, `Config.inheritDevDependencies?: boolean`; `REPORT_SCHEMA_VERSION = '1.2.0'`, `MANIFEST_SCHEMA_VERSION = '1.0.0'`
- [X] T110 [P] Copy the contracts to the published schemas: `contracts/report.schema.json` → `schemas/report-1.json`, `contracts/comparison.schema.json` → `schemas/comparison-1.json`, `contracts/config.schema.json` → `schemas/config-1.json`, and the new `contracts/manifest.schema.json` → `schemas/manifest-1.json` (keep `$id` values)
- [X] T111 [US4] Make `src/analysis/analyze.ts` emit `inherited: { status: 'disabled', packages: [], withoutManifest: [], invalid: [], missing: [] }` and `options.inheritDevDependencies` (from `AnalyzeOptions.inheritDevDependencies ?? config.inheritDevDependencies ?? false`); add `inherit?: boolean` and `inheritDevDependencies?: boolean` to `AnalyzeOptions`; accept `inherit` and `inheritDevDependencies` in `src/config/load.ts` validation (booleans only, else `ConfigError`); update `tests/contract/report-schema.test.ts`, `tests/contract/config-schema.test.ts` and `tests/contract/comparison-schema.test.ts` for 1.2.0, and add `tests/contract/manifest-schema.test.ts` that compiles `schemas/manifest-1.json` and validates the example in `contracts/manifest-spec.md` §4 (depends on T109, T110)

**Checkpoint**: `pnpm typecheck` and `pnpm test` pass; every Milestone 1 and 3 test still green; reports
validate against schema 1.2.0.

---

## Phase 11: Generate and check a manifest (US4 scenario 1, FR-014)

**Purpose**: plan delivery order steps 2–3; quickstart Scenarios 13–14.

### Tests for Phase 11 (write first, must fail)

- [X] T112 [P] [US4] Write `tests/unit/manifest.test.ts` for `src/model/manifest.ts`: `createManifest(report)` copies `schemaVersion` `1.0.0`, `generator` = `{ name: 'browser-requirements', version: TOOL_VERSION }`, `analyzed` = `report.analyzed.kind`, `datasets` = `report.datasets`, one `browsers` entry per report browser in report order with `minimum` (`codeMinimum ?? minimum`), `limitedBy`, and `partialSince` / `couldRiseTo` only when present (`couldRiseTo.package` dropped); `where[f]` = first counting finding of `f` by location order, formatted `file:line:column` from `generated` when present, else `location`; `where` contains only limiting features; `suppressions` = distinct `(feature, reason)` from suppressed findings and config suppressions with `matched > 0`, sorted by feature; `baseline` copied; the result validates against `schemas/manifest-1.json`. `manifestErrors`: `[]` for the spec example; errors for `schemaVersion` `"2.0.0"` (message contains `unsupported schemaVersion`), missing `browsers`, a `minimum` of `"16a"`, a non-array `limitedBy`; unknown top-level and per-browser properties are accepted. `readManifest(pkg)`: `null` when `browserRequirements` is absent, throws `ManifestError` when invalid. `manifestDiff(published, computed)`: `[]` when equal except `generator.version` and key order; `['missing']`-style message when `published` is `null`; one message per differing browser formatted `safari: 15.4 → 16`, plus messages for differing `datasets`, `analyzed`, `where`, `baseline`, `suppressions`. The validator and Ajv with `schemas/manifest-1.json` agree on every fixture in this file (research R29)
- [X] T113 [P] [US4] Write `tests/unit/package-json.test.ts` for `src/output/package-json.ts` `writeManifest(text, manifest)`: keeps 2-space, 4-space and tab indentation; keeps a final newline when present and adds none when absent; replaces an existing `browserRequirements` in place (same key position) and appends a new key last; leaves every other key and value byte-identical; output is deterministic; throws on text that is not a JSON object
- [X] T114 [P] [US4] Write `tests/integration/cli-manifest.test.ts` (child processes, temp copies of the fixtures): `manifest tests/fixtures/manifest/lib/dist --kind output` prints JSON equal to `manifest --report <report.json>` for the report of the same analysis, and every browser `minimum` equals the report's (US4-1); in a temp copy of `lib`, `--check` exits 1 and stderr mentions the missing manifest, `--write` exits 0 and only adds `browserRequirements` (the rest of `package.json` unchanged byte for byte), then `--check` exits 0; `lib-stale` `--check` exits 1 and prints `safari: 15.4 → 16`; `--write --check` together exits 2; `--report` combined with paths exits 2; `--write` where no `package.json` is found exits 2; the dependency graph is never read (`manifest` on `tests/fixtures/manifest/app/src` gives Safari 15.4 regardless of its `node_modules`)

### Implementation for Phase 11

- [X] T115 [US4] Implement `src/model/manifest.ts`: `createManifest(report): Manifest`, `manifestErrors(value): string[]` (hand-written checks mirroring `schemas/manifest-1.json`: required fields, `schemaVersion` `^1\.\d+\.\d+$` else `unsupported schemaVersion <v>`, browser ids `^[a-z][a-z0-9_]*$`, Support values, feature-id pattern, `where` values `^[^\s].*:\d+:\d+$`; unknown properties ignored), `readManifest(packageJson): Manifest | null` (throws `ManifestError` listing the errors), `manifestDiff(published, computed): string[]`, and `class ManifestError extends Error`; key order of the produced object follows the schema (`schemaVersion`, `generator`, `analyzed`, `datasets`, `browsers`, `where`, `baseline`, `suppressions`), to pass T112 (depends on T111)
- [X] T116 [P] [US4] Implement `src/output/package-json.ts` `writeManifest(text, manifest): string`: detect indentation from the first indented line (default 2 spaces), parse, set `browserRequirements` preserving key order, `JSON.stringify` with the detected indent, restore the final newline state, to pass T113
- [X] T117 [US4] Add a shared `findConsumerPackage(root, paths): string | undefined` to a new `src/analysis/dependencies.ts` (nearest `package.json` at or above the deepest directory common to the resolved analysed paths; a file path uses its directory), with unit cases added to a new `tests/unit/dependencies.test.ts` (`analyze apps/web/dist` finds `apps/web/package.json`; a path with no `package.json` above it returns `undefined`) (depends on T111)
- [X] T118 [US4] Add the `manifest [paths...]` command to `src/bin/cli.ts` per contracts/cli.md: the `analyze` options except `--format`, `--details`, `--no-inherit` and `--inherit-dev-dependencies`; `--write`, `--check`, `--report <file>`, `--output <file>`; always analyses with `inherit: false`; `--report` reads the file with the existing `readReport` and refuses paths/analyse options (exit 2); `--write` and `--check` are mutually exclusive (exit 2) and locate `package.json` with `findConsumerPackage` (none → exit 2); `--check` prints each `manifestDiff` line to stderr and sets exit code 1 when not empty; output JSON is `JSON.stringify(manifest, null, 2)` plus newline, to pass T114 (depends on T115, T116, T117)
- [X] T119 [US4] Export `createManifest`, `manifestErrors`, `readManifest`, `writeManifest`, `manifestDiff`, `ManifestError`, `MANIFEST_SCHEMA_VERSION` and the types `Manifest`, `Inherited`, `InheritedPackage` from `src/index.ts` (contracts/library-api.md) (depends on T115, T116)

**Checkpoint**: T112–T114 pass; quickstart Scenarios 13 and 14 behave as described.

---

## Phase 12: Inherit dependencies' manifests (US4 scenarios 2–3, FR-015)

**Purpose**: plan delivery order steps 4–5; quickstart Scenario 15.

### Tests for Phase 12 (write first, must fail)

- [X] T120 [P] [US4] Extend `tests/unit/dependencies.test.ts` for `readDependencies(consumerPackageJson, browsers, { includeDev }): Inherited` on `tests/fixtures/manifest/app`: `status` `read`; `packages` = `deep-dep` (via `plain-dep`, transitive) and `list-utils`, sorted by name, each with `version`, `manifest` path `node_modules/<name>/package.json` relative to the root, `used` `manifest`, `browsers`/`limitedBy` restricted to the requested browsers present in the manifest, `missingBrowsers` (for `deep-dep`: every requested browser except `chrome` and `firefox`), `datasets`, `analyzed`; `withoutManifest` = `['plain-dep']`; `invalid` = `[{ package: 'bad-lib', manifest: 'node_modules/bad-lib/package.json', reason }]` with `reason` containing `unsupported schemaVersion`; `missing` = `['missing-dep']`; `dev-only` absent unless `includeDev` is true. Temp-dir cases (created in the test; `fs.symlinkSync(target, link, 'junction')` so they run on Windows): a pnpm layout (`node_modules/a` → `node_modules/.pnpm/a@1.0.0/node_modules/a`, whose dependency `b` is a sibling under `.pnpm/a@1.0.0/node_modules/b`) resolves `b` and reports `a`'s manifest path as `node_modules/a/package.json`; a hoisted layout resolves a dependency from a parent `node_modules`; a dependency cycle `a → b → a` terminates and lists each once; an unresolved `optionalDependencies` entry is not `missing`; `peerDependencies` are not followed; a consumer with declared dependencies but no `node_modules` → `status` `not-installed` with empty lists; no consumer `package.json` → `status` `no-package-json`; two runs give deep-equal results
- [X] T121 [P] [US4] Extend `tests/unit/minimums.test.ts` for merging (research R26): with inherited packages, `minimum` is the max of the code minimum and each `used: 'manifest'` package's minimum; `codeMinimum` holds the code-only value; `limitedByPackages` lists every package whose minimum equals `minimum` (ties with code features keep both `limitedBy` and `limitedByPackages`; sorted by package; `features` = the package's `limitedBy[browser]`); a minimum set only by a package has `limitedBy: []`; `not-supported` and `unknown` from a manifest win per the Support ordering; a browser absent from a package contributes nothing; packages with `used: 'analysis'` contribute nothing; `couldRiseTo` considers manifests' `couldRiseTo` and sets `package`; without inheritance (`status` ≠ `read`) neither `codeMinimum` nor `limitedByPackages` is present
- [X] T122 [P] [US4] Write `tests/unit/baseline-inherited.test.ts`: the merged Baseline status is the weakest of the code and the used manifests (`false` < `low` < `high`), the year the latest; a manifest without `baseline` leaves the code's status unchanged
- [X] T123 [P] [US4] Extend `tests/unit/targets.test.ts`: a target broken by an inherited minimum yields a violation whose `packages` names the package, its version and features; a target broken by both code and a package lists both `features`/`findings` and `packages`
- [X] T124 [P] [US4] Write `tests/integration/analyze-inherit.test.ts` (library `analyze` with `root` `tests/fixtures/manifest/app` and paths `['src']`, and again with `root` the repository root and paths `['tests/fixtures/manifest/app/src']` giving the same `inherited` apart from path prefixes): Chrome 117 and Firefox 119 limited by `deep-dep`; Safari 16 limited by `list-utils` with `codeMinimum` `15.4`; `inherited.packages[list-utils].datasets["browser-compat-data"]` is `7.2.0` (US4-3); `inheritDevDependencies: true` → Safari 18 limited by `dev-only`; `inherit: false` → Safari 15.4 and `status` `disabled`; config `{ "inherit": false }` has the same effect; existing fixtures keep their minimums: `ship` (its `package.json` declares no dependencies) gets `status` `read` with empty lists, and `incident` (no `package.json` of its own, so the repository's `package.json` is the consumer package) gets `status` `read`, no `packages` (none of the tool's dependencies publishes a manifest) and unchanged minimums; any existing test that compares whole reports is updated to ignore or expect the new `inherited` section; output validates against `schemas/report-1.json`; two runs are byte-identical as JSON
- [X] T125 [P] [US4] Extend `tests/integration/cli-analyze.test.ts`: in `tests/fixtures/manifest/app`, `analyze src` prints the Safari row with `list-utils 2.0.0 (manifest, BCD 7.2.0)` in the "Where" column, an `Inherited:` line with the counts (manifests used, dependencies without a manifest), `Invalid manifests: bad-lib 0.1.0 (unsupported schemaVersion 2.0.0)`; `--details` lists each inherited package with minimums, limiting features and datasets and the names in `withoutManifest` and `missing`; `--no-inherit` removes the section; a fresh copy without `node_modules` prints `Inherited: none (dependencies are declared but not installed)`; `check src --targets "safari >= 15.4"` exits 1 naming `list-utils 2.0.0` and `toSorted`

### Implementation for Phase 12

- [X] T126 [US4] Implement `readDependencies` in `src/analysis/dependencies.ts` per research R25 and R29: runtime roots `dependencies` + `optionalDependencies` (+ `devDependencies` of the consumer only when `includeDev`); Node-style lookup of `node_modules/<name>/package.json` from the requiring directory upward; dedupe and recurse by `fs.realpathSync` of the package directory, resolving its own dependencies from the real path; cache each parsed `package.json` by real path; classify into `packages` (via `readManifest`), `withoutManifest`, `invalid` (catching `ManifestError` and unreadable JSON), `missing` (non-optional, unresolved); manifest paths root-relative POSIX of the first-found location; sort every list by package name; never read anything but `package.json` files, to pass T120 (depends on T115, T117)
- [X] T127 [US4] Merge inherited minimums in `src/model/minimums.ts`: `computeMinimums(findings, browsers, lookup, options, inherited?)` adds `codeMinimum`, `limitedByPackages` and package-aware `couldRiseTo` when `inherited?.status === 'read'` (only `used: 'manifest'` packages), and in `src/model/baseline.ts` merge manifests' `baseline`, to pass T121 and T122 (depends on T109)
- [X] T128 [US4] Wire inheritance into `src/analysis/analyze.ts`: `inherit = options.inherit ?? config.inherit ?? true`; when on, call `findConsumerPackage(root, paths)` and `readDependencies` (status `no-package-json` when none); pass `inherited` to `computeMinimums` and `computeBaseline`; emit `report.inherited` (to pass T124) (depends on T126, T127)
- [X] T129 [US4] Make `src/model/targets.ts` `checkTargets` add `packages` to violations from `limitedByPackages` of the violating browser (to pass T123) (depends on T127)
- [X] T130 [US4] Add `--no-inherit` and `--inherit-dev-dependencies` to `analyze` and `check` in `src/bin/cli.ts` (commander `--no-inherit` gives `inherit: false`; pass `undefined` when the flag is absent so the config applies) and pass them through `src/index.ts`; update `src/output/text.ts`: "Where" column shows `<package> <version> (manifest)` for rows limited only by a package, adding `, BCD <v>` when the manifest's `browser-compat-data` differs from the report's; print the `Inherited:` / `Invalid manifests:` lines from contracts/cli.md after the table (or the `not-installed` line); `--details` lists packages, `withoutManifest` and `missing`; `targetCheckToText` names packages in violations, to pass T125 (depends on T128, T129)

**Checkpoint**: T120–T125 pass; quickstart Scenario 15 behaves as described.

---

## Phase 13: Bundled and declared dependencies (US4 scenario 4)

**Purpose**: plan delivery order step 6; quickstart Scenario 16.

### Tests for Phase 13 (write first, must fail)

- [X] T131 [P] [US4] Write `tests/integration/analyze-bundled.test.ts` (library `analyze` with `root` `tests/fixtures/manifest/bundled`, paths `['dist']`, `kind: 'output'`): `lagging-lib` has `used: 'analysis'` and a `disagreements` entry `{ browser: 'safari', manifest: '15', analysis: '15.4', direction: 'analysis-higher' }` (and the same for `safari_ios`); its `findLast` finding (origin `lagging-lib`) sets Safari 15.4 and its manifest is not in `limitedByPackages`; `shaken-lib` has `used: 'analysis'` with `analysis-lower` disagreements and its Safari 17.4 does not raise the minimum; `external-lib` has `used: 'manifest'` and sets Safari 16 through `limitedByPackages`; in `kind: 'source'` on `src`, all three are `used: 'manifest'` and no `disagreements` exist; output validates against schema 1.2.0
- [X] T132 [P] [US4] Extend `tests/integration/cli-analyze-output.test.ts`: in `tests/fixtures/manifest/bundled`, `analyze dist --kind output` prints the warning line `⚠ lagging-lib 1.0.0: the bundled code needs Safari 15.4, its manifest says 15 (manifest ignored, analysis used)` and no line for `shaken-lib`; `--details` shows the `shaken-lib` `analysis-lower` disagreement

### Implementation for Phase 13

- [X] T133 [US4] Expose the package names found in map `sources` from `src/analysis/polyfills.ts` (or a helper next to `polyfillsFromSources`, reusing `packageOf` from `src/analysis/origin.ts`) and collect them across files in `src/analysis/analyze.ts` (depends on T128)
- [X] T134 [US4] In `src/analysis/analyze.ts`, for `kind: 'output'`: mark inherited packages whose name was seen in map sources `used: 'analysis'`; compute each such package's own minimum per browser with `computeMinimums` over the findings whose `origin` is that package (same count options); record `disagreements` where it differs from the manifest (`analysis-higher` / `analysis-lower`, skipping browsers missing from the manifest); also read manifests of packages seen in maps but not in the dependency graph, through the same resolution from the consumer directory, so they are compared too; then compute the report minimums (packages with `used: 'analysis'` excluded), to pass T131 (depends on T133)
- [X] T135 [US4] Update `src/output/text.ts`: the `⚠` warning line per `analysis-higher` package after the `Inherited:` line; `analysis-lower` disagreements in `--details` only, to pass T132 (depends on T134)

**Checkpoint**: T131–T132 pass; quickstart Scenario 16 behaves as described.

---

## Phase 14: Comparisons with inherited minimums (R28)

**Purpose**: plan delivery order step 7 (code part); quickstart Scenario 17.

### Tests for Phase 14 (write first, must fail)

- [X] T136 [P] [US4] Extend `tests/unit/compare.test.ts`: base and head both `status: 'read'`, `list-utils` 1.4.0 (Safari 15.4) → 2.0.0 (Safari 16) gives Safari `raised` with `inheritedCause` `[{ package: 'list-utils', version: '2.0.0', baseVersion: '1.4.0', minimum: '16', features: ['javascript.builtins.Array.toSorted'] }]` and `cause` empty when no code feature changed; removing the dependency gives `lowered` with an `inheritedCause` naming it; base `not-installed` and head `read` (or different `options.inheritDevDependencies`) compare `codeMinimum ?? minimum` on both sides, `changed` is `false` when code is equal, and `warnings` explains the different inheritance; a new `analysis-higher` disagreement in head adds a warning; 1.1.0 reports (no `inherited`) compare as before
- [X] T137 [P] [US4] Extend `tests/integration/cli-compare.test.ts`: Markdown for the `list-utils` upgrade contains `list-utils 1.4.0 → 2.0.0 (manifest)` and `Array.prototype.toSorted`; comparing the `app` report with its `--no-inherit` report prints nothing in Markdown and the JSON has the warning (quickstart Scenario 17)

### Implementation for Phase 14

- [X] T138 [US4] Update `src/model/compare.ts`: `inheritedCause` from `limitedByPackages` (raised: packages limiting head not limiting base at that value, with `baseVersion` from base's `inherited.packages`; lowered: packages limiting base no longer limiting head); fallback to `codeMinimum ?? minimum` with a warning when `inherited.status` (missing = `disabled`) or `options.inheritDevDependencies` differ; warning for new `analysis-higher` disagreements, to pass T136 (depends on T127)
- [X] T139 [US4] Update `src/output/markdown.ts` (`comparisonToMarkdown`, `comparisonToText`): render `inheritedCause` as `<package> <baseVersion> → <version> (manifest): <feature names>` (or `<package> <version> (manifest)` without a base version) and print `warnings` under the table, to pass T137 (depends on T138)

**Checkpoint**: T136–T137 pass; quickstart Scenario 17 behaves as described.

---

## Phase 15: Polish for Milestone 4

- [X] T140 Update `scripts/bench.ts`: time `findConsumerPackage` + `readDependencies` on the repository's own installed `node_modules` (with `includeDev: true`) and print the number of packages read and the time; keep the 60 s limit (quickstart Scenario 18)
- [X] T141 [P] Publish the standalone specification: copy `specs/001-browser-requirements-report/contracts/manifest-spec.md` to `docs/manifest-spec.md` (fix relative links to `../schemas/manifest-1.json`), and link it from `docs/README.md` and `README.md`
- [X] T142 [P] Update the user docs: `docs/cli.md` (`manifest` command, `--no-inherit`, `--inherit-dev-dependencies`, the `Inherited` section), `docs/configuration.md` (`inherit`, `inheritDevDependencies`), `docs/api.md` (manifest functions), `docs/reading-the-report.md` (`inherited`, `codeMinimum`, `limitedByPackages`, disagreements), `docs/recipes.md` (library release flow: `manifest dist --kind output --write` when preparing a release, `--check` in `prepublishOnly`), `docs/ci.md` and `contracts/github-action.md` alignment (build-command must install dependencies for the base); README Status table (manifest done)
- [X] T143 [P] Mark `docs/VISION.md` §1 as shipped, noting the differences from the proposal (`schemaVersion` string, per-browser objects, `manifest` command instead of `publish`)
- [X] T144 Bump `version` in `package.json` to `0.3.0`; run `pnpm typecheck`, `pnpm test`, `pnpm build`, every quickstart scenario 1–18 and `pnpm bench`; fix any deviation before release

---

## Milestone 4 dependencies & execution order

- **Phase 10** first: T105, T106, T107 in parallel; T107 → T108; T109 ∥ T110 → T111.
- **Phase 11** after Phase 10: tests T112–T114 in parallel; T115 ∥ T116 ∥ T117 → T118; T119 after T115/T116.
- **Phase 12** after T115 and T117: tests T120–T125 in parallel; T126 ∥ T127 → T128 → T129 → T130.
- **Phase 13** after T128: tests T131–T132 in parallel; T133 → T134 → T135.
- **Phase 14** after T127 (can run in parallel with Phase 13): T136, T137 → T138 → T139.
- **Phase 15** after Phases 11–14.
- `src/analysis/analyze.ts` is touched by T111, T128, T133 and T134; `src/bin/cli.ts` by T118 and T130;
  `src/output/text.ts` by T130 and T135; `src/model/minimums.ts` by T127 only: do those sequentially.

## Milestone 4 parallel examples

```text
Phase 10: T105 lib fixtures · T106 app fixture · T107 bundled fixture · T110 schemas
Phase 11: T112 manifest.test · T113 package-json.test · T114 cli-manifest.test
          then T115 manifest.ts ∥ T116 package-json.ts ∥ T117 findConsumerPackage
Phase 12: T120 dependencies · T121 minimums · T122 baseline · T123 targets · T124 analyze-inherit · T125 cli-analyze
          then T126 readDependencies ∥ T127 merge
Phase 13 ∥ Phase 14: T131/T132 bundled tests · T136/T137 compare tests
Phase 15: T141 spec doc ∥ T142 user docs ∥ T143 VISION
```

## Milestone 4 implementation strategy

1. Phase 10 → nothing changes for users; schema 1.2.0 and manifest 1.0.0 in place.
2. Phase 11 → **first useful increment for library authors**: `manifest --write` / `--check` (Scenarios 13–14).
   Can be released alone, since producing manifests does not need consumers.
3. Phase 12 → **the convention closes the loop**: applications inherit manifests (Scenario 15, US4
   independent test). Validate with the benchmark before going on.
4. Phase 13 → bundled dependencies prefer the analysis and flag disagreements (Scenario 16).
5. Phase 14 → PR comments name the dependency upgrade responsible (Scenario 17).
6. Phase 15 → standalone spec published, docs, benchmark, release `0.3.0`.
