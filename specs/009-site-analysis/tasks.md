# Tasks: Site Analysis

## Phase 1: Foundational

- [X] T001 Unit language in src/analysis/units.ts and src/analysis/analyze.ts
- [X] T002 `analyzed.url` in src/model/types.ts and schemas/report-1.json (1.8.0)

## Phase 2: US1 The browsers a site needs (P1)

- [X] T003 [US1] Safe fetching in src/remote/fetch.ts (R1)
- [X] T004 [US1] Page, assets and module imports in src/remote/url.ts (R2, R3)
- [X] T005 [US1] `site` command in src/bin/cli.ts
- [X] T006 [US1] Minified-code checks in src/analysis/walk.ts, guards.ts, detectors/builtins.ts (R5)
- [X] T007 [US1] Tests with a local site in tests/integration/site.test.ts; checks in tests/unit/guards.test.ts

## Phase 3: US2 A web page (P1)

- [X] T008 [US2] Summary in src/web/summary.ts; page in src/web/assets.ts; server in src/web/server.ts
- [X] T009 [US2] `serve` command in src/bin/cli.ts

## Phase 4: US3 Safe to host (P1)

- [X] T010 [US3] Private-address, limits and rate tests in tests/integration/site.test.ts (SC-002)

## Phase 5: US4 No impossible answers (P1)

- [X] T012 [US4] Current releases in scripts/generate-data.ts and src/data/features.ts (`missingToday`)
- [X] T013 [US4] `worksToday`, `finding.optional`, partial support in src/analysis/analyze.ts, src/model/minimums.ts, schema
- [X] T014 [US4] Text line, web page, `--count-missing`; tests in tests/integration/site.test.ts
- [X] T015 [US4] More minified checks (FR-010) in src/analysis/walk.ts and guards.ts with tests

## Phase 6: Polish

- [X] T011 Exports in src/index.ts; docs/sites.md, cli, api, reading-the-report, README, docs/README, VISION
