# Implementation Plan: Audience Coverage

**Branch**: `feat/audience-coverage` | **Date**: 2026-12-11 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/005-audience-coverage/spec.md`

## Summary

Turn per-browser minimums into the share of an audience they cover. `loadUsage(audience)` reads usage from
browserslist's installed data (global or a country) or from a `browserslist-stats.json` file;
`computeCoverage(report, usage)` sorts each usage entry into covered, not covered or unknown, gives the
share each browser leaves out, and ranks features by the share removing each one alone would recover
(reusing the "minimum without features" computation of spec 004). The report (1.5.0) carries `coverage`;
text, summary and the comparison (1.5.0, with the impact line) render it. Details: [research.md](research.md).

## Technical Context

**Language/Version**: TypeScript 7.0, ESM, Node.js ≥ 22.12 (unchanged).

**Primary Dependencies**: `browserslist` (already a dependency) for its usage data and region loading; no
new dependencies.

**Storage**: none; reads an optional statistics file.

**Testing**: Vitest 5; unit tests with hand-built usage tables; CLI tests with a fixture statistics file
(no dependence on the installed global data's numbers); schema contract tests; comparison tests.

**Target Platform / Project Type**: Node.js library + CLI (single package).

**Performance Goals**: one pass over usage entries per minimum set; recoveries cost one pass per counting
feature (tens), negligible.

**Constraints**: offline (FR-009); deterministic (shares rounded to 2 decimals, sorted); additive schemas.

## Constitution Check

| Principle | Status | How |
| --- | --- | --- |
| I. Every verdict is explained | Pass | Coverage names the browsers that leave users out and the features that would recover them |
| II. Analyze what ships | Pass | Uses the report's minimums, whatever was analysed |
| III. One trusted, versioned data source | Pass | Usage from browserslist's data (caniuse), version recorded; or the team's own file, path recorded |
| IV. Honest confidence | Pass | Browsers without data and unknown minimums are a separate unknown share, never covered |
| V. Tool-first interfaces | Pass | `--usage` / config `usage`; `computeCoverage`, `loadUsage` exported; JSON 1.5.0 |
| VI. Fixture-driven testing | Pass | Fixture statistics file; tests first; no network |

## Project Structure

```text
src/model/coverage.ts     # NEW: loadUsage, computeCoverage (pure apart from reading usage)
src/model/minimums.ts     # minimumWithout (moved from targets.ts afterFixes)
src/model/targets.ts      # uses minimumWithout
src/model/compare.ts      # coverage impact
src/model/types.ts        # Coverage, Usage; report and comparison 1.5.0; Config.usage
src/analysis/analyze.ts   # option usage → report.coverage
src/config/load.ts, schemas/config-1.json   # usage key
src/bin/cli.ts            # --usage on analyze, check, guard? (analyze, check only)
src/output/text.ts, summary.ts, markdown.ts
schemas/report-1.json, schemas/comparison-1.json
tests/unit/coverage.test.ts, tests/integration/cli-coverage.test.ts, tests/fixtures/coverage/
```

## Complexity Tracking

No deviations.
