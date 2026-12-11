# Implementation Plan: Fix Suggestions

**Branch**: `feat/fix-suggestions` | **Date**: 2026-12-11 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/004-fix-suggestions/spec.md`

## Summary

Attach to every feature the tool reports a remedy: the exact core-js entry and import line when a
polyfill covers it, whether transpilers can lower it when it is syntax (and whether it sits in the
project's code or in a dependency), or that nothing can be added and how to guard it. A pure
`remedyFor(feature, context)` reads three sources: the core-js entry table from `core-js-compat`
(generated into `features.json` with the rest of the polyfill data), the recognised polyfill packages
already shipped, and a small curated table of syntax lowerability and exact older equivalents. Remedies
go into the report (schema 1.4.0, additive) for every counting feature; `checkTargets` adds, per
violation, the minimum that would remain after every certain remedy. The text, summary, markdown and
plugin gate outputs render them. Details: [research.md](research.md).

## Technical Context

**Language/Version**: TypeScript 7.0, ESM, Node.js ≥ 22.12 (unchanged).

**Primary Dependencies**: existing engine. No new runtime dependencies. `core-js-compat` (already a
devDependency, used by `generate:data`) also provides `core-js-compat/entries` for the entry table.

**Storage**: none new; the entry table is added to the committed `src/data/generated/features.json`.

**Testing**: Vitest 5. Table tests for `remedyFor` (each kind, confidence, precedence); dataset-wide tests
(every suggested entry exists in `core-js-compat/entries` and contains the module; every syntax feature
the detectors emit is classified; every equivalent is for a feature in the dataset); fixture tests for
`check` text/JSON, the "after fixes" minimum (SC-004, by adding the suggested imports to a copy of the
fixture and re-running), guard examples analysed as guarded (SC-003), and markdown comparison output.

**Target Platform**: Node.js (CLI, library, integrations).

**Project Type**: library + CLI (single package).

**Performance Goals**: remedies are lookups; negligible next to analysis.

**Constraints**: deterministic (FR-013); additive schema change (SC-005); never touches the project
(FR-012, policy FR-002a).

**Scale/Scope**: ~260 core-js modules, ~600 polyfill packages, 26 syntax features, ~5 equivalents.

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Principle | Status | How |
| --- | --- | --- |
| I. Every verdict is explained | Pass | Each blocking feature now also says how to remove it and how sure that is |
| II. Analyze what ships | Pass | Origin (project or dependency) comes from the findings, mapped through source maps for build output |
| III. One trusted, versioned data source | Pass, noted | Polyfill entries come from `core-js-compat` (recorded in `datasets`). Syntax lowerability is curated, but it records transpiler capabilities, not browser versions: no version table is added by hand (R3) |
| IV. Honest confidence | Pass | `certain` only when the tool's data proves coverage; transpile advice and web polyfills are `likely`; unknown support stays unknown after fixes |
| V. Tool-first interfaces | Pass | `remedyFor` / `remediesFor` exported; remedies in the JSON report (1.4.0) and in `targetCheck`; CLI text and summary |
| VI. Fixture-driven testing | Pass | Dataset-wide tests and fixtures, written first; no network |

Post-design re-check: unchanged, all pass.

## Project Structure

### Documentation (this feature)

```text
specs/004-fix-suggestions/
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/
│   └── output.md
└── tasks.md             # /speckit-tasks
```

### Source Code (repository root)

```text
scripts/lib/            # buildPolyfills: also the core-js entry for each module (R1)
src/data/
├── generated/features.json   # polyfills.coreJsEntries added
├── polyfills.ts        # entryFor(module), packagesFor(feature)
└── remedies.ts         # NEW: curated syntax lowerability + exact equivalents (R3, R5)
src/model/
├── remedies.ts         # NEW: remedyFor, remediesFor, afterFixes (pure)
├── targets.ts          # checkTargets: violation.afterFixes
└── types.ts            # Remedy, report.remedies, REPORT_SCHEMA_VERSION 1.4.0
src/analysis/analyze.ts # report.remedies (needs installed dependencies, origins)
src/output/
├── text.ts             # remedies under each blocking feature; --details for analyze
├── summary.ts          # one line per remedy kind count + after fixes
└── markdown.ts         # remedy for features a change adds
src/integrations/core.ts      # gate message carries the remedies (via targetCheckToText)
schemas/report-1.json   # remedies (optional, additive)
tests/unit/remedies.test.ts, tests/unit/remedy-data.test.ts,
tests/integration/check-remedies.test.ts, tests/fixtures/remedies/
```

**Structure Decision**: same single package; one new data module and one new pure model module.

## Complexity Tracking

No deviations.
