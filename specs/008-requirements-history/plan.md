# Implementation Plan: Requirements History

**Branch**: `feat/requirements-history` | **Spec**: [spec.md](spec.md)

## Summary

A `history` command and `history()` API: list commits from git, materialise each commit's analysable files
in a temporary directory from git's objects, run `analyze`, and diff consecutive reports with `compare`.

## Technical Context

TypeScript, Node ≥ 22.12, `git` CLI through `child_process.execFileSync`. No new dependencies.

## Constitution Check

- Reuse: `analyze` and `compare` unchanged. ✓
- Honest output: today's data and no inheritance stated in every text output. ✓
- FR-002a policy: the repository and build are only read. ✓

## Structure

- `src/analysis/history.ts` (new): git reading, analysis per commit, changes.
- `src/output/history.ts` (new): text and Markdown.
- `src/model/types.ts`: `History`, `HistoryEntry`, `HistoryChange`, `HISTORY_SCHEMA_VERSION`.
- `src/bin/cli.ts`: `history` command; `src/index.ts`: exports.
- `schemas/history-1.json`.
