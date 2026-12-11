---

description: "Task list for Fix Suggestions (spec 004)"
---

# Tasks: Fix Suggestions

**Input**: Design documents from `specs/004-fix-suggestions/`

**Prerequisites**: [plan.md](plan.md), [spec.md](spec.md), [research.md](research.md),
[data-model.md](data-model.md), [contracts/output.md](contracts/output.md), [quickstart.md](quickstart.md)

**Tests**: Included and mandatory (constitution VI): written first, must fail first. No network.

**Organization**: Tasks are grouped by user story. Within each phase, test tasks come first.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependency on unfinished tasks)
- **[Story]**: User story the task belongs to (US1–US4)

## Conventions used by every task

- Same as specs 001–003: TypeScript 7 strict, ESM, `.js` extensions, `import type`, deterministic output.
- **Advice only** (FR-012, policy FR-002a): nothing writes to the analysed project.

---

## Phase 1: Setup

- [ ] T001 Generate the core-js entry per module (research R1: narrowest `core-js/actual/` entry from `core-js-compat/entries`, fewest modules, no `/virtual/` or `/instance/`, shortest, alphabetical; fallback `core-js/modules/<m>.js`) as `polyfills.coreJsEntries` in scripts/lib (buildPolyfills) and scripts/generate-data.ts; regenerate src/data/generated/features.json with `pnpm generate:data`

---

## Phase 2: Foundational

### Tests first

- [ ] T002 [P] tests/unit/remedy-data.test.ts: every `coreJsEntries` value is a key of `core-js-compat/entries` whose module list contains its module (SC-002); every syntax feature id emitted by src/data/syntax-map.ts and src/analysis/detectors/syntax.ts is classified in src/data/remedies.ts (FR-014); every equivalent and syntax entry names a feature in features.json
- [ ] T003 [P] tests/unit/remedies.test.ts: `remedyFor` table tests for R2 precedence and confidence: `Array.prototype.toSorted` → polyfill certain with `import 'core-js/actual/array/to-sorted';`; `structuredClone` → polyfill likely (web module) with `@ungap/structured-clone` among packages; a package-only feature → polyfill likely without import; `javascript.classes.private_class_fields` → transpile; `javascript.operators.await.top_level` → guard not-lowerable; `RegExp.dotAll` → transpile (not the core-js module); `Document.startViewTransition` → guard no-polyfill with example `'startViewTransition' in document`; `inProject`/`dependencies` from finding origins; `installed` flag; equivalents for `at`, `toSorted`, none for `structuredClone`

### Implementation

- [ ] T004 Add `Remedy` and `report.remedies?` types, `REPORT_SCHEMA_VERSION = '1.4.0'`, `violations[].afterFixes` in src/model/types.ts; `remedies` (optional, additive) in schemas/report-1.json with a contract test case in tests/contract/
- [ ] T005 [P] src/data/polyfills.ts: `coreJsEntryFor(module)`, `coreJsModulesFor(feature)`, `packagesFor(feature)` from the generated table
- [ ] T006 [P] src/data/remedies.ts: curated syntax lowerability table (research R3) and equivalents (R5)
- [ ] T007 src/model/remedies.ts: `remedyFor(feature, { findings, installed })`, `remediesFor(report, installed)`, guard examples (R6); export from src/index.ts
- [ ] T008 src/analysis/analyze.ts: fill `report.remedies` for every counting feature, sorted; `installed` from the root package.json (R8)

**Checkpoint**: T002–T003 pass; the JSON report carries remedies.

---

## Phase 3: User Story 1 - Exact polyfill for a missing built-in (P1) 🎯 MVP

### Tests

- [ ] T009 [P] [US1] tests/unit/after-fixes.test.ts: `afterFixes` (R7) removes only certain polyfills, keeps inherited packages' features, keeps unknown as unknown, sets `met`
- [ ] T010 [P] [US1] tests/integration/check-remedies.test.ts on new fixture tests/fixtures/remedies/ (toSorted, Object.groupBy, structuredClone, startViewTransition, a private field): `check --targets "safari >= 15"` text has the `fix (certain): import …` lines per contracts/output.md, `(install core-js)` when absent, `After these polyfills:` line; JSON has `report.remedies` and `afterFixes`; SC-004: a copy with the suggested imports and core-js listed as a dependency (core-js modules mapped as polyfills by import path, no install needed) reaches exactly the reported minimum

### Implementation

- [ ] T011 [US1] src/model/targets.ts: `afterFixes` per violation (export it from src/index.ts)
- [ ] T012 [US1] src/output/text.ts: remedy lines under each blocking feature and the after-fixes line in `targetCheckToText`

---

## Phase 4: User Story 2 - Why syntax was not lowered (P2)

- [ ] T013 [P] [US2] Tests in tests/unit/remedy-text.test.ts: project-code advice; dependency advice per build tool (webpack, rspack, next, vite, rollup, rolldown, esbuild, unknown) per research R4; not-lowerable syntax falls to guard text
- [ ] T014 [US2] src/output/text.ts: transpile advice using `report.analyzed.build?.tool` (R4)

---

## Phase 5: User Story 3 - Nothing to add (P2)

- [ ] T015 [P] [US3] tests/unit/guard-examples.test.ts: for each guard example produced for the fixture's features, `if (<example>) { <original line> }` analyses as guarded (SC-003); inherited package line text
- [ ] T016 [US3] src/output/text.ts: guard text (no polyfill, example, runtime guard mention, required version) and inherited package advice line

---

## Phase 6: User Story 4 - Older equivalent (P3)

- [ ] T017 [US4] Equivalent shown after the polyfill line in text (tests in tests/unit/remedy-text.test.ts first)

---

## Phase 7: Outputs and polish

- [ ] T018 [P] Summary format and plugin gate line `Fix: N polyfills (certain), … → Safari X` in src/output/summary.ts (test first in tests/unit/summary.test.ts or existing gate test)
- [ ] T019 [P] `analyze --details` Fixes section (src/output/text.ts), tests first
- [ ] T020 [P] Comparison markdown: `Fix:` for cause features when the head report has remedies; a 1.3.0 base still compares (src/output/markdown.ts), tests first
- [ ] T021 Docs: docs/reading-the-report.md (remedies), docs/cli.md (check output, JSON `afterFixes`), docs/api.md (`remedyFor`, `remediesFor`, `afterFixes`), docs/ci.md (PR comment), CHANGELOG via commits only; VISION idea 3 marked built in spec 004
- [ ] T022 Run `pnpm typecheck`, `pnpm test`, the quickstart steps; mark tasks done

---

## Dependencies & Execution Order

- T001 → T002/T005; T004 → T007 → T008 → all stories.
- US1 (T009–T012) is the MVP; US2–US4 only touch text output after T012.
- Phase 7 after US1; T018–T020 parallel.

## Implementation Strategy

MVP: Phases 1–3. Then US2, US3, US4, outputs, docs, in one branch (`feat/fix-suggestions`), merged to
`develop` at the end.
