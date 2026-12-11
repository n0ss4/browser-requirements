# Tasks: CSS Features

## Phase 1: Setup

- [ ] T001 Add postcss, postcss-selector-parser, postcss-value-parser to package.json

## Phase 2: Foundational

- [ ] T002 Test: CSS entries in scripts/lib/build-features.ts (R2), in tests/unit/build-features.test.ts
- [ ] T003 Generate CSS features (kind "css") in scripts/lib/build-features.ts; regenerate src/data/generated/features.json
- [ ] T004 Add `css` to CountOptions and `counts()` in src/model/minimums.ts; types in src/model/types.ts

## Phase 3: US1 See what the stylesheets need (P1)

- [ ] T005 [US1] Fixture tests/fixtures/css (constructs of FR-002 and look-alikes)
- [ ] T006 [US1] Tests: tests/unit/css-detect.test.ts (SC-001)
- [ ] T007 [US1] Detector src/analysis/css.ts
- [ ] T008 [US1] Discover and analyse .css in src/analysis/files.ts and src/analysis/analyze.ts; report.styles, options.css
- [ ] T009 [US1] Styles line and details notes in src/output/text.ts
- [ ] T010 [US1] Schema 1.6.0 in schemas/report-1.json; tests/integration/cli-css.test.ts (text, JSON, SC-002)

## Phase 4: US2 Count styles (P2)

- [ ] T011 [US2] `css` config key and `--css` option (src/config/load.ts, schemas/config-1.json, src/bin/cli.ts)
- [ ] T012 [US2] CSS remedies (src/model/remedies.ts, src/output/remedies.ts); guard kind "css" (src/model/guard.ts, schemas/guard-1.json); tests (SC-003)

## Phase 5: US3 Fallbacks, prefixes, suppressions (P2)

- [ ] T013 [US3] @supports guards, prefixes, inline suppressions from CSS comments (src/analysis/css.ts, src/config/suppressions.ts); tests

## Phase 6: US4 What ships (P3)

- [ ] T014 [US4] `/*# sourceMappingURL */` in src/analysis/sourcemaps.ts; test with a mapped minified stylesheet (SC-004)

## Phase 7: Polish

- [ ] T015 Docs: docs/css.md, cli.md, configuration.md, reading-the-report.md, VISION idea 7
- [ ] T016 Typecheck, full tests, quickstart
