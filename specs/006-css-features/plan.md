# Implementation Plan: CSS Features

**Branch**: `feat/css-features` | **Date**: 2026-12-11 | **Spec**: [spec.md](spec.md)

## Summary

Analyse `.css` files with PostCSS, map what they use to MDN's `css.*` entries, and report it with its own
per-browser minimums. By default CSS findings don't count toward the JavaScript minimums; `css: "count"`
makes them count, `css: "off"` skips stylesheets.

## Technical Context

**Language/Version**: TypeScript 7, ESM, Node.js LTS
**Primary Dependencies**: postcss, postcss-selector-parser, postcss-value-parser (new); existing BCD and web-features
**Testing**: Vitest, fixture stylesheets
**Constraints**: offline, deterministic, real parser (constitution)

## Constitution Check

- I. Explained: every CSS finding has feature, location and dataset entry; the styles line names the limiting features. ✓
- II. What ships: build-output CSS analysed and mapped through its source map. ✓
- III. One data source: support from BCD `css.*`; only the construct → entry mapping is ours. ✓
- IV. Honest confidence: CSS findings are certain (no receiver ambiguity); suppressions need a reason; the text says unsupported styles degrade. ✓
- V. Tool-first: CLI option, config key, library option, schema 1.6.0. ✓
- VI. Fixtures: a stylesheet with each construct and its look-alikes; tests first. ✓

## Project Structure

```text
scripts/lib/build-features.ts   CSS entries (R2), kind "css"
src/analysis/css.ts             parse a stylesheet, find features (new)
src/analysis/analyze.ts         dispatch .css files; styles minimums; css option
src/analysis/files.ts           discover .css unless css is off
src/analysis/sourcemaps.ts      /*# sourceMappingURL */ comments
src/config/suppressions.ts      inline suppressions from CSS comments
src/model/minimums.ts           counts(): css option
src/model/guard.ts, remedies.ts CSS kind and fixes
src/output/text.ts, remedies.ts styles line, CSS fixes
schemas/report-1.json, config-1.json, guard-1.json
```
