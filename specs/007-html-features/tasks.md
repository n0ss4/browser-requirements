# Tasks: HTML Features

## Phase 1: Setup

- [X] T001 Add parse5 to package.json

## Phase 2: Foundational

- [X] T002 Test: HTML entries in tests/unit/build-features.test.ts (R2)
- [X] T003 Generate HTML features (kind "html") in scripts/lib/build-features.ts; regenerate src/data/generated/features.json
- [X] T004 `html` in CountOptions, `isHtml` in src/model/minimums.ts; types in src/model/types.ts

## Phase 3: US1 See what the pages need (P1)

- [X] T005 [US1] Fixture tests/fixtures/html (constructs of FR-002, FR-005, FR-006 and look-alikes)
- [X] T006 [US1] Tests: tests/unit/html-detect.test.ts (SC-001)
- [X] T007 [US1] Detector src/analysis/html.ts
- [X] T008 [US1] Discover and analyse .html in src/analysis/files.ts and src/analysis/analyze.ts; report.markup, options.html
- [X] T009 [US1] Markup line (FR-007) and details note in src/output/text.ts
- [X] T010 [US1] Schemas: report 1.7.0, guard 1.2.0, config; tests/integration/cli-html.test.ts

## Phase 4: US2 Count markup (P2)

- [X] T011 [US2] `--html` in src/bin/cli.ts, `html` in src/config/load.ts
- [X] T012 [US2] Remedies in src/model/remedies.ts, src/data/remedies.ts, src/output/remedies.ts; guard kind in src/model/guard.ts

## Phase 5: US3 Suppressions (P2)

- [X] T013 [US3] HTML comments as suppression comments; `html.*` ids in src/config/load.ts and schemas

## Phase 6: US4 What ships (P3)

- [X] T014 [US4] Output analysis without source map for pages in src/analysis/analyze.ts
- [X] T015 [US4] HTML assets in src/integrations/rollup.ts, src/integrations/vite.ts (pages read in a post-order plugin), src/integrations/webpack.ts

## Phase 7: Polish

- [X] T016 Docs: docs/html.md, README, cli, configuration, api, reading-the-report, integrations, css, VISION
