# Implementation Plan: Site Analysis

**Branch**: `feat/analyze-url` | **Spec**: [spec.md](spec.md)

## Summary

`site` and `analyzeUrl()`: fetch a page and its assets safely, analyse them in memory as build output.
`serve`: a small server with a page and an API over the same function.

## Technical Context

TypeScript, Node ≥ 22.12, `node:http`, `node:https`, `node:dns`, `node:zlib`, parse5 (already a
dependency). No new dependencies.

## Constitution Check

- Reuse: `analyzeOutput`, the HTML analysis and the formatters unchanged. ✓
- Honest output: limits of reading from outside documented; the page says it is a static reading. ✓
- FR-002a policy: nothing is changed anywhere; the tool only reads. ✓

## Structure

- `src/remote/fetch.ts` (new): `fetchText`, `isPublicAddress`, `parseTarget`, `FetchError`.
- `src/remote/url.ts` (new): `analyzeUrl`.
- `src/web/server.ts`, `src/web/assets.ts`, `src/web/summary.ts` (new).
- `src/analysis/units.ts`, `src/analysis/analyze.ts`: unit language.
- `src/analysis/walk.ts`, `guards.ts`, `context.ts`, `detectors/builtins.ts`: R5.
- `src/model/types.ts`, `schemas/report-1.json`: `analyzed.url`, 1.8.0.
- `src/bin/cli.ts`: `site`, `serve`; `src/index.ts`: exports.
