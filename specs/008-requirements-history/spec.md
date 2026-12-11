# Feature Specification: Requirements History

**Feature Branch**: `feat/requirements-history`

**Created**: 2026-12-11

**Status**: Draft

**Input**: User description: "PR feedback (VISION.md idea 6): trend lines over the project's history show when and why the requirements moved."

## Context

`compare` says what one change does to the minimums. Teams also ask the opposite question: Safari 16 is
required today, since when, and because of what? The answer is in git: each commit's code gives its
minimums, and consecutive commits give the moves.

## Clarifications

### Session 2026-12-11

Decided without asking (the user asked to continue with idea 6; any of these can be revisited):

- Q: Usage trends (idea 5)? → A: Out of scope: they need historical usage data the tool doesn't have
  offline. This spec is the project's own history.
- Q: Which data for past commits? → A: Today's data for all, so a move is always a code change, never a
  data update.
- Q: Dependencies' manifests? → A: Not inherited: past dependencies are not installed.
- Q: How to read past commits? → A: From git's objects, without checkout or worktrees: the user's
  repository is never changed.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - When and why did a minimum move (Priority: P1)

A developer runs `history src` and sees, oldest first, the commits that raised or lowered a minimum, each
with the browsers, the versions before and after, and the feature and line.

**Acceptance Scenarios**:

1. **Given** a repository where one commit added `toSorted` and a later one removed it, **Then** the first is
   listed as raising Safari to 16 with `Array.prototype.toSorted` and its location, the second as lowering it.
2. **Given** commits that changed no minimum, **Then** they are not listed, and the count is given.
3. **Given** commits that didn't touch the paths, **Then** they are not analysed.

### User Story 2 - Share it (Priority: P2)

1. **Given** `--format markdown`, **Then** a table (date, commit, change, why) ready for an issue or wiki.
2. **Given** `--format json`, **Then** a document following `schemas/history-1.json`.

### User Story 3 - Bounded and safe (Priority: P2)

1. **Given** `--max`, `--since`, `--rev`, **Then** only those commits; the output says when older ones exist.
2. **Given** uncommitted changes, **When** history runs, **Then** working tree, index, HEAD, refs and
   worktrees are unchanged.
3. **Given** a commit with an invalid config, **Then** it is listed with the reason and the history goes on.
4. **Given** a directory outside git, **Then** exit code 2 with an error.

## Requirements *(mandatory)*

- **FR-001**: `history [paths...]` analyses the commits on the first-parent line of `--rev` (default HEAD)
  that changed the paths or the config file next to them.
- **FR-002**: At most `--max` (default 20) commits, the newest, after `--since`; listed oldest first;
  `truncated` when older ones exist.
- **FR-003**: Each entry: commit, date, subject, files, per-browser minimums and limiting features, coverage,
  and the changes since the previous entry grouped by direction and cause (features with a location).
- **FR-004**: Text, Markdown and JSON output; JSON schema `history-1.json` 1.0.0.
- **FR-005**: Each commit is analysed with its own code and config (or `--config`), today's data, no
  inherited manifests, and the options of `analyze` that apply.
- **FR-006**: A commit that can't be analysed is an entry with `error`; paths in the message are the
  commit's, not the temporary copy's.
- **FR-007**: The repository is only read: no checkout, no worktree, no index or ref change.
- **FR-008**: Library API `history()`, `formatHistory()`, types and `HISTORY_SCHEMA_VERSION`.

## Success Criteria *(mandatory)*

- **SC-001**: On a test repository, every raise and lower is listed with the right commit, browsers,
  versions, feature and line, and quiet commits are not.
- **SC-002**: The repository state is byte-identical before and after.
- **SC-003**: 20 commits of this project's `src` take about a second.

## Assumptions

- `git` is on the PATH.
- Analysed files are those `analyze` would read; other files (images, lockfiles) are not read.
