# Tasks: Requirements History

## Phase 1: Foundational

- [X] T001 Types `History`, `HistoryEntry`, `HistoryChange`, `HISTORY_SCHEMA_VERSION` in src/model/types.ts
- [X] T002 Export the file predicate (`isSupported`) from src/analysis/files.ts

## Phase 2: US1 When and why (P1)

- [X] T003 [US1] Test repository and tests in tests/integration/cli-history.test.ts (SC-001)
- [X] T004 [US1] git reading and per-commit analysis in src/analysis/history.ts (R1, R2)
- [X] T005 [US1] Changes between entries with compare() (R3)

## Phase 3: US2 Share it (P2)

- [X] T006 [US2] Text and Markdown in src/output/history.ts
- [X] T007 [US2] schemas/history-1.json and its validation test

## Phase 4: US3 Bounded and safe (P2)

- [X] T008 [US3] `--max`, `--since`, `--rev`, truncated; errors per commit; repository unchanged (SC-002)
- [X] T009 [US3] `history` command in src/bin/cli.ts; exit 2 outside git

## Phase 5: Polish

- [X] T010 Exports in src/index.ts; docs/history.md, cli, api, README, docs/README, VISION
