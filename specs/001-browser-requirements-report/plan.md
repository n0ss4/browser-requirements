# Implementation Plan: Browser Requirements Report

**Branch**: `docs/plan-browser-requirements` | **Date**: 2026-12-06 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/001-browser-requirements-report/spec.md`

**Scope of this plan**: Milestone 1 = User Story 1 (minimum browsers and why) and User Story 2 (changes
per pull request, optional target check, suppressions). US3–US5 get their own plan iterations; the data
model and schemas below already leave room for them.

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
├── research.md          # Phase 0: decisions R1–R14 and spike results
├── data-model.md        # Phase 1: entities and rules
├── quickstart.md        # Phase 1: end-to-end validation scenarios
├── contracts/
│   ├── cli.md
│   ├── library-api.md
│   ├── github-action.md
│   ├── report.schema.json
│   ├── comparison.schema.json
│   └── config.schema.json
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
