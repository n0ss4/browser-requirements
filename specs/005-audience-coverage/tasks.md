---

description: "Task list for Audience Coverage (spec 005)"
---

# Tasks: Audience Coverage

**Input**: `specs/005-audience-coverage/` ([plan.md](plan.md), [research.md](research.md),
[data-model.md](data-model.md), [contracts/output.md](contracts/output.md))

**Tests**: mandatory, written first (constitution VI). No network; numbers asserted only against fixture
statistics files.

## Phase 1: Foundational

- [X] T001 [P] tests/unit/coverage.test.ts: bucket rules (R2): mapping, ranges, `all`, null/unknown/not-supported minimums, browsers outside the report, totals not summing to 100, rounding sums to 100; per-browser left out; recoveries (R3) with no double counting and zero omitted
- [X] T002 [P] tests/unit/usage.test.ts: `loadUsage` global (records caniuse-lite version), region (`ES`), unknown region error, file (plain and `dataByBrowser`), invalid file error
- [X] T003 Move spec 004's `afterFixes` contributions into `minimumWithout(report, browser, excluded)` in src/model/minimums.ts; targets.ts uses it (tests/unit/after-fixes.test.ts unchanged and passing)
- [X] T004 Types (`Coverage`, `Usage`, `Config.usage`, report and comparison 1.5.0) in src/model/types.ts; schemas report-1.json and comparison-1.json; config-1.json and src/config/load.ts `usage`
- [X] T005 src/model/coverage.ts: `loadUsage`, `computeCoverage`; exported from src/index.ts

## Phase 2: User Story 1 - Coverage (P1) 🎯 MVP

- [X] T006 [US1] Fixture tests/fixtures/coverage/ (code needing Safari 16 and more; stats.json) and tests/integration/cli-coverage.test.ts: text lines per contract, JSON `coverage`, `--usage` region and errors (exit 2), default global label
- [X] T007 [US1] src/analysis/analyze.ts option `usage` → `report.coverage`; src/bin/cli.ts `--usage` for analyze and check (usage errors exit 2)
- [X] T008 [US1] src/output/text.ts coverage lines; src/output/summary.ts share

## Phase 3: User Story 2 - Recoveries (P2)

- [X] T009 [US2] Recoveries in text with remedy kind and confidence; SC-003 test (remove the top feature from a fixture copy, coverage rises by its share)

## Phase 4: User Story 3 - Impact in comparisons (P3)

- [X] T010 [US3] tests in tests/integration/cli-compare.test.ts and tests/unit: impact line, different audiences note, 1.4.0 base still compares
- [X] T011 [US3] src/model/compare.ts `coverage`; src/output/markdown.ts impact line (markdown and text)

## Phase 5: Polish

- [X] T012 Update tests whose text output changes; docs (reading-the-report.md coverage, cli.md `--usage`, configuration.md `usage`, ci.md impact, api.md), VISION ideas 5 and 6
- [X] T013 `pnpm typecheck`, `pnpm test`, quickstart; mark tasks
