# Implementation Plan: Browser Requirements Report

**Branch**: `docs/plan-browser-requirements` | **Date**: 2026-12-06 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/001-browser-requirements-report/spec.md`

**Scope of this plan**: Milestone 1 = User Story 1 (minimum browsers and why) and User Story 2 (changes
per pull request, optional target check, suppressions), implemented in 0.1. Milestone 3 = User Story 3
(analyze what ships), planned in the [Milestone 3 iteration](#milestone-3-iteration-user-story-3) and
implemented in 0.2. Milestone 4 = User Story 4 (compatibility manifest), planned in the
[Milestone 4 iteration](#milestone-4-iteration-user-story-4) at the end of this file. US5 gets its own plan
iteration.

## Summary

Given JavaScript/TypeScript code, compute for each major browser the oldest version that fully supports
every feature used, name the feature and line that set it, and report how those minimums change between
two revisions. Technical approach, validated by a spike (see [research.md](research.md)):

- parse every file with **oxc-parser** (TS-ESTree AST, with ranges);
- resolve identifiers with **@typescript-eslint/scope-manager** so only true globals match Web APIs;
- detect syntax, built-ins and Web APIs with **our own descriptors generated from MDN browser-compat-data**
  (eslint-plugin-baseline-js cannot see instance members such as `toSorted` without type information);
- classify findings as certain/probable, guarded, suppressed; compute minimums from certain, unguarded,
  unsuppressed findings only;
- emit text/JSON reports, compare two reports, check against browserslist targets, and publish PR comments
  through an official GitHub Action.

## Technical Context

**Language/Version**: TypeScript 7.0 (native compiler) targeting ES2024, ESM; Node.js ≥ 22.12

**Primary Dependencies**: oxc-parser, @typescript-eslint/scope-manager, browserslist, commander,
cli-table3; build-time only: @mdn/browser-compat-data, web-features

**Storage**: N/A (generated feature data committed as JSON; no runtime state)

**Testing**: Vitest 5; fixture-driven tests per detector; JSON Schema validation of outputs (Ajv);
CLI integration tests via child processes

**Target Platform**: Node.js CLI and library on Linux, macOS and Windows; GitHub Actions for the action

**Project Type**: CLI + library (single package) + composite GitHub Action

**Performance Goals**: SC-004: 5,000 files or 10 MB of output in < 60 s. Spike: 9.1 MB in ~1 s
(parse 110–480 ms, scope 671 ms, walk 65 ms)

**Constraints**: offline; deterministic output; peak memory currently ~680 MB per 9 MB file (monitor in
benchmark, release ASTs after each file); no git or token handling in the CLI

**Scale/Scope**: ~650 built-in member descriptors, ~30 syntax mappings, global Web APIs from BCD `api.*`;
9 default browsers

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-checked after Phase 1 design.*

| Principle | How the plan complies | Status |
| --- | --- | --- |
| I. Every verdict is explained | Every `BrowserMinimum` carries `limitedBy` feature ids, all limiting findings with file:line:column and snippet, and the BCD key (data-model.md) | ✅ |
| II. Analyze what ships | M1 analyses source and raw build output (`--kind output`) and records which; source-map mapping and dependency attribution are US3, the next milestone; `origin` already exists in the schema | ✅ (source maps deferred to US3 by spec priority) |
| III. One trusted, versioned data source | All versions come from BCD; Baseline from web-features; generated file records dataset versions; reports copy them (R9). Hand-written parts are only code→dataset mappings (syntax table, 35 non-standard member overrides) | ✅ |
| IV. Honest confidence | certain/probable per finding (R5); probable never hidden, shown as "could rise to"; suppressions require reasons and remain in reports (R14) | ✅ |
| V. Tool-first interfaces | CLI, library API and versioned JSON schemas (contracts/); exit codes 0/1/2/3; stdout/stderr split | ✅ |
| VI. Fixture-driven testing | Each descriptor family and syntax mapping gets positive and look-alike fixtures written first; generated data pinned in repo, no network in tests (benchmark job excepted, not part of `pnpm test`) | ✅ |
| Constraints: AST, offline, deterministic, TS strict, Node LTS, ESM | oxc-parser AST; committed data; sorted outputs, no timestamps; TS 7 strict; Node ≥ 22.12 | ✅ |

**Post-design re-check (after Phase 1)**: no violations; Complexity Tracking is empty.

## Project Structure

### Documentation (this feature)

```text
specs/001-browser-requirements-report/
├── plan.md              # This file
├── research.md          # Phase 0: decisions R1–R14 (M1), R15–R21 (M3), R22–R29 (M4)
├── data-model.md        # Phase 1: entities and rules
├── quickstart.md        # Phase 1: end-to-end validation scenarios
├── contracts/
│   ├── cli.md
│   ├── library-api.md
│   ├── github-action.md
│   ├── report.schema.json
│   ├── comparison.schema.json
│   ├── config.schema.json
│   ├── manifest.schema.json   # M4
│   └── manifest-spec.md       # M4: standalone manifest specification
└── tasks.md             # Phase 2 (/speckit-tasks), not created here
```

### Source Code (repository root)

The regex-based prototype in `src/` (featureMap, featureChecker, fileAnalyzer, scanner, reporters) is
replaced. Tests move from `src/tests/` to `tests/`.

```text
src/
├── index.ts                    # public library API (contracts/library-api.md)
├── bin/cli.ts                  # commander entry: analyze, compare, check
├── analysis/
│   ├── files.ts                # file discovery, ignores, kind
│   ├── parse.ts                # oxc-parser wrapper (astType ts, range), line/column index
│   ├── scope.ts                # @typescript-eslint/scope-manager: global references
│   ├── walk.ts                 # single AST pass dispatching to detectors
│   ├── detectors/
│   │   ├── syntax.ts           # node shape → syntax feature (R8)
│   │   ├── builtins.ts         # static and instance members, receiver typing (R4, R5)
│   │   └── web-apis.ts         # global API references resolved to global scope (R3)
│   ├── guards.ts               # guard recognition (R6)
│   └── writes.ts               # assignment-target exclusion (R7)
├── model/
│   ├── types.ts                # Report, Finding, BrowserMinimum, Comparison, … (data-model.md)
│   ├── version.ts              # parse/compare versions and Support values
│   ├── minimums.ts             # compute BrowserMinimum from findings
│   ├── compare.ts              # Comparison from two reports
│   └── targets.ts              # browserslist → TargetSet, TargetCheck (R11)
├── config/
│   ├── load.ts                 # browser-requirements.config.json, validation
│   └── suppressions.ts         # config + inline suppressions (R14)
├── data/
│   ├── features.ts             # typed access to generated data
│   ├── browsers.ts             # default list, display names, browserslist name map
│   ├── syntax-map.ts           # hand-written AST→BCD key table (R8)
│   └── generated/features.json # generated, committed (R9)
└── output/
    ├── text.ts
    ├── json.ts
    └── markdown.ts             # comparison comment with marker

scripts/
├── generate-data.ts            # BCD + web-features → src/data/generated/features.json
└── bench.ts                    # SC-004 benchmark (downloads typescript@5.9)

tests/
├── fixtures/                   # incident, probable, guarded, look-alikes, compare/base|head, suppressed, per-feature
├── unit/                       # version, minimums, compare, targets, guards, scope, detectors
├── contract/                   # outputs validated against contracts/*.schema.json
└── integration/                # CLI processes: exit codes, formats, determinism

action.yml                      # composite GitHub Action (contracts/github-action.md)
.github/workflows/
├── ci.yml                      # typecheck, test, build on Node 22/24/26
└── update-data.yml             # scheduled data regeneration PR
```

**Structure Decision**: single package exposing CLI and library, with the GitHub Action at the repo root
so it can be referenced as `n0ss4/browser-requirements@v1`. Analysis, model, config, data and output are
separated so US3 (source maps, dependency attribution) plugs into `analysis/` and US4 (manifest) into
`model/` and `output/` without restructuring.

## Milestone 1 delivery order

1. Data generation and `version`/`minimums` model (no parsing yet) → unit-tested against BCD values.
2. Parser + scope + walk + built-in/Web API detectors → incident fixture passes (US1 independent test).
3. Guards, writes, syntax mappings, probable/could-rise-to → look-alike fixtures and typescript.js benchmark clean.
4. JSON/text output + schema contract tests + determinism → US1 complete.
5. `compare`, Markdown output, suppressions, `check` → US2 CLI complete.
6. GitHub Action + CI workflows → US2 complete.

## Complexity Tracking

No constitution violations to justify.

---

## Milestone 3 iteration (User Story 3)

**Branch**: `docs/plan-ship-aware` | **Date**: 2026-12-06 | **Input**: spec US3, FR-005 (output
exception), FR-012, FR-013 and Clarifications of 2026-12-06 | **Research**: R15–R21 |
**Design**: [data-model.md](data-model.md) (Milestone 3 changes), [contracts/](contracts/),
[quickstart.md](quickstart.md) scenarios 8–12

### Summary

Point the tool at build output and get the truth about what ships: syntax the build lowered no longer
counts; locations map back to original sources through source maps; findings from dependencies name the
package (and version); features covered by core-js, es-shims or hand-written polyfills are listed but do
not raise the minimums; files without a usable map are still analysed and reported as unmapped. Minified
method calls with a name unique to one built-in family become certain, so dependency code actually moves
the minimums. Everything M1 decided stays.

### Technical Context (changes from M1)

**Primary Dependencies**: adds `@jridgewell/trace-mapping` (runtime, R15); `core-js-compat`
(build-time only, for the generated polyfill table, R19)

**Storage**: `src/data/generated/features.json` gains a `polyfills` table (module path → feature ids);
still committed, still regenerated by `pnpm generate:data`

**Testing**: new `tests/fixtures/ship/` with a committed esbuild bundle and map (no bundler run in
`pnpm test`); fixtures for each unmapped reason; pattern fixtures with look-alikes (unconditional
assignments, guards on other members); webpack-style `webpack://` source paths; pnpm-style
`node_modules/.pnpm/...` paths; contract tests against report schema 1.1.0

**Performance Goals**: SC-004 unchanged; maps decoded per file and dropped with the AST (R21)

**Constraints**: offline (remote map URLs are never fetched); deterministic, root-relative POSIX paths
for original sources; report schema change is additive (1.0.0 → 1.1.0)

**Scale/Scope**: ~540 core-js modules and ~650 built-in members feed the polyfill table; 198 of 240
instance method names become certain-eligible in output mode

### Constitution Check (M3)

| Principle | How the plan complies | Status |
| --- | --- | --- |
| I. Every verdict is explained | Mapped findings point at original files; dependency findings name the package and version; polyfilled findings name the polyfill and where it was found; unmapped files are listed with the reason | ✅ |
| II. Analyze what ships | This iteration delivers the deferred part: source maps, dependency attribution, polyfills taken into account | ✅ (closes the M1 deferral) |
| III. One trusted, versioned data source | Polyfill table generated from core-js-compat and BCD; the only hand-written part is six package → BCD-key entries (code→dataset mapping, allowed). No version tables | ✅ |
| IV. Honest confidence | The output-mode certain rule is narrow (one built-in family) and documented with its accepted trade-off (spec Edge Cases); shared names stay probable; nothing is dropped; `origin: unknown` instead of guessing | ✅ |
| V. Tool-first interfaces | `--include-polyfilled` / `includePolyfilled` in CLI, config and library; schema 1.1.0 additive; exit codes unchanged (unmapped files never fail a run) | ✅ |
| VI. Fixture-driven testing | Fixtures first for maps, attribution, each polyfill recognizer and look-alikes; committed bundle so tests never run a bundler or the network | ✅ |
| Constraints: AST, offline, deterministic | Patterns recognized on the AST; maps read from disk or inline only; sorted `polyfills`/`unmapped`, relative paths | ✅ |

**Post-design re-check (after Phase 1)**: no violations; Complexity Tracking stays empty.

### Source code changes

```text
src/
├── analysis/
│   ├── analyze.ts              # output mode: load map per file, map findings, collect polyfills, unmapped
│   ├── sourcemaps.ts           # NEW: find/load/decode map (R16), map positions, normalize paths (R17)
│   ├── origin.ts               # NEW: node_modules path → package, cached package.json version (R18)
│   ├── polyfills.ts            # NEW: package recognition from map sources and import/require specifiers,
│   │                           #      install-pattern recognition (R19)
│   ├── walk.ts                 # collect import/require specifiers and install patterns during the walk
│   └── detectors/builtins.ts   # output-mode family rule for unknown receivers (R20)
├── config/
│   ├── load.ts                 # includePolyfilled
│   └── suppressions.ts         # inline suppressions read from sourcesContent of mapped sources
├── model/
│   ├── types.ts                # Origin (version, unknown), Finding.generated/polyfilled, Polyfill, UnmappedFile
│   ├── minimums.ts             # counts() excludes polyfilled unless includePolyfilled
│   └── compare.ts              # warnings for differing options; polyfill named in "lowered" causes
├── data/
│   └── polyfills.ts            # NEW: typed access to the generated polyfill table
└── output/
    ├── text.ts                 # Where column with package, Unmapped section, Polyfilled count, --details
    └── markdown.ts             # cause shows package for dependency findings
scripts/generate-data.ts        # polyfill table from core-js-compat + BCD + reviewed single-feature list
schemas/report-1.json           # 1.1.0 additions (copied from contracts/)
schemas/comparison-1.json       # warnings
schemas/config-1.json           # includePolyfilled
tests/fixtures/ship/            # source, fixture dependency, committed dist/ bundles and maps
```

### Milestone 3 delivery order

1. Types, schema 1.1.0 and contract tests (empty `polyfills`/`unmapped`, `options`) → M1 tests still pass.
2. `sourcemaps.ts` + `origin.ts` with unit tests (inline/adjacent/comment maps, each unmapped reason,
   webpack and pnpm paths) → scenario 11.
3. Map findings in `analyze` (location, generated, snippet, origin) → scenario 9 except confidence.
4. Output-mode family rule in `builtins.ts` → scenario 9 complete; benchmark prints the certain delta.
5. Generated polyfill table + package recognition → scenario 10 (core-js part).
6. Install-pattern recognition with look-alike fixtures → scenario 10 complete; `--include-polyfilled`.
7. Text/Markdown output, inline suppressions from `sourcesContent`, compare warnings → scenarios 8–12,
   README update (Status table, `--kind output` section).

---

## Milestone 4 iteration (User Story 4)

**Branch**: `docs/plan-compatibility-manifest` | **Date**: 2026-12-06 | **Input**: spec US4, FR-014,
FR-015, FR-016, SC-007, [docs/VISION.md](../../docs/VISION.md) §1 | **Research**: R22–R29 |
**Design**: [data-model.md](data-model.md) (Milestone 4 changes), [contracts/](contracts/) (new
`manifest.schema.json` and `manifest-spec.md`), [quickstart.md](quickstart.md) scenarios 13–18

### Summary

Libraries publish their computed minimums in `package.json` under `browserRequirements`, the way
`engines.node` works for Node; applications inherit them without re-analysing dependencies. A new
`manifest` command generates the manifest from a report (`--write` updates `package.json`, `--check` fails
a release when it is stale). `analyze`, `check` and the action walk the production dependency graph from the
analysed package's `package.json`, validate each dependency's manifest and merge its minimums, attributed
to the package and shown with the dataset it was computed with. In build output, a dependency that is
actually bundled is measured by the analysis instead, and disagreements with its manifest are flagged. The
manifest format is a standalone, versioned specification any tool can implement.

### Decisions to confirm before `/speckit-tasks`

The spec has no clarification session for US4; these choices are made in research and are the ones most
worth a second look:

1. **Location**: `package.json` → `browserRequirements` (visible in npm registry metadata), not a separate
   file (R22).
2. **Default graph**: `dependencies` + `optionalDependencies`, transitively; `devDependencies` only with
   `--inherit-dev-dependencies` (R25). Front-end apps that keep bundled libraries in `devDependencies`
   need the flag, or `--kind output`, which measures bundled code directly.
3. **Inheritance on by default** in `analyze`, `check` and the action; `--no-inherit` to opt out (R25).
4. **Published minimums are used as published**, never recomputed with the consumer's dataset; the
   dataset difference is shown, not corrected (R26).
5. **Bundled beats declared**: in `--kind output`, a dependency found in the source maps is measured by
   the analysis and its manifest is only compared (R27).
6. **Release flow**: `manifest --write` while preparing a release, `manifest --check` in
   `prepublishOnly`; the tool never edits `package.json` during `npm publish` (R24).

### Technical Context (changes from M3)

**Primary Dependencies**: none added. Manifest validation is a small hand-written checker kept in step
with `schemas/manifest-1.json` by a contract test (R29)

**Storage**: N/A at runtime. Libraries store the manifest in their own `package.json`

**Testing**: new `tests/fixtures/manifest/` with committed `node_modules` stand-ins (dependency, transitive,
invalid, dev-only, missing); a bundled fixture built by the existing `pnpm fixtures:ship` script and
committed; pnpm-style symlinked layouts created in a temp dir inside unit tests (junctions on Windows);
contract tests for manifest 1.0.0, report 1.2.0, comparison and config; round-trip test
`createManifest(analyze(lib))` ⇔ report

**Performance Goals**: SC-004 unchanged; the dependency walk reads each `package.json` once (R29)

**Constraints**: offline, reads only installed `package.json` files, never executes package code;
deterministic (sorted packages, root-relative POSIX manifest paths); all schema changes additive (report
1.2.0, manifest 1.0.0)

**Scale/Scope**: typical apps resolve a few hundred to ~2,000 packages; a manifest is ≈1 KB for 9 browsers

### Constitution Check (M4)

| Principle | How the plan complies | Status |
| --- | --- | --- |
| I. Every verdict is explained | An inherited minimum names the package, its version, the manifest path, the manifest's limiting features and datasets; the manifest's `where` points at the published file that uses the feature | ✅ |
| II. Analyze what ships | Manifests are generated preferably from build output (`analyzed` recorded); in output mode bundled dependencies are measured by the analysis, not their manifests (R27) | ✅ |
| III. One trusted, versioned data source | Manifests are computed from BCD by a tool and record their dataset versions; the spec forbids hand-written minimums; consumers show dataset differences instead of mixing data silently | ✅ |
| IV. Honest confidence | `couldRiseTo` and suppressions travel with the manifest; invalid manifests and dependencies without one are listed, never guessed; `inherited.status` explains an empty inheritance | ✅ |
| V. Tool-first interfaces | `manifest` command, library functions, `inherit`/`inheritDevDependencies` in CLI, config and API; versioned schemas; exit codes unchanged in meaning (`manifest --check` uses 1 like `check`) | ✅ |
| VI. Fixture-driven testing | Fixtures first for each graph case (transitive, dev-only, invalid, missing, symlinked), each disagreement direction and each comparison fallback; no network, no installs in tests | ✅ |
| Constraints: offline, deterministic | Only local `package.json` reads; sorted output; manifest keys in schema order | ✅ |

**Post-design re-check (after Phase 1)**: no violations; Complexity Tracking stays empty.

### Source code changes

```text
src/
├── analysis/
│   ├── analyze.ts              # inherit/inheritDevDependencies options; read graph; packages seen in maps;
│   │                           #   per-package minimums for disagreements; pass inherited to minimums
│   ├── dependencies.ts         # NEW: consumer package.json lookup, Node-style resolution, graph walk,
│   │                           #   manifest reading and classification (R25, R29)
│   └── polyfills.ts            # expose the package names found in map sources (shared with R27)
├── config/
│   └── load.ts                 # inherit, inheritDevDependencies
├── model/
│   ├── types.ts                # Manifest, InheritedPackage, Inherited, BrowserMinimum.codeMinimum/
│   │                           #   limitedByPackages, couldRiseTo.package, comparison inheritedCause
│   ├── manifest.ts             # NEW: createManifest, manifestErrors, readManifest, manifestDiff (R23, R24)
│   ├── minimums.ts             # merge inherited minimums (R26)
│   ├── baseline.ts             # merge manifests' baseline
│   ├── compare.ts              # inheritedCause; codeMinimum fallback and warnings (R28)
│   └── targets.ts              # violations name packages
├── output/
│   ├── text.ts                 # Where column for packages, Inherited section, --details listing
│   ├── markdown.ts             # package causes in the PR comment, warnings
│   └── package-json.ts         # NEW: formatting-preserving writeManifest
├── bin/cli.ts                  # manifest command; --no-inherit, --inherit-dev-dependencies
└── index.ts                    # new exports, MANIFEST_SCHEMA_VERSION
schemas/manifest-1.json         # NEW (copied from contracts/manifest.schema.json)
schemas/report-1.json           # 1.2.0 additions
schemas/comparison-1.json       # inheritedCause
schemas/config-1.json           # inherit, inheritDevDependencies
docs/manifest-spec.md           # NEW: standalone specification (from contracts/manifest-spec.md)
docs/                           # cli, configuration, api, ci, reading-the-report: manifest sections
scripts/build-ship-fixture.ts   # also builds tests/fixtures/manifest/bundled/dist
scripts/bench.ts                # time the dependency walk
tests/fixtures/manifest/        # lib, lib-stale, app (+ node_modules), bundled (+ node_modules, dist)
```

Existing integration tests run from the repository root on fixture paths; with R25 step 1 a fixture with
its own `package.json` resolves that one (the `ship` fixture declares no dependencies: `read` with empty
lists). Fixtures without one walk up to the repository's `package.json`; none of the tool's dependencies
publishes a manifest, so they get `read`, no `packages`, and the same minimums. Tests that compare whole
reports are updated for the new `inherited` section (task T124).

### Milestone 4 delivery order

1. Types, schemas (report 1.2.0, manifest 1.0.0, comparison, config) and contract tests; `inherited`
   always `disabled` → all M1/M3 tests still pass.
2. `model/manifest.ts`: `createManifest`, `manifestErrors`, `readManifest`, `manifestDiff` with unit tests
   → scenario 13 via `--report`.
3. `manifest` command with `--write` (`output/package-json.ts`) and `--check` → scenarios 13–14.
4. `analysis/dependencies.ts` graph walk with fixtures (transitive, dev-only, invalid, missing, symlinked)
   → `inherited` lists filled, minimums not merged yet.
5. Merge in `minimums.ts`/`baseline.ts`, text and JSON output, target-check packages → scenario 15.
6. Output-mode `used: analysis` and disagreements → scenario 16.
7. `compare` causes and fallback, Markdown, action contract note, benchmark timing → scenarios 17–18;
   docs (`docs/manifest-spec.md`, CLI, configuration, API, CI pages), README status table; release 0.3.0.

