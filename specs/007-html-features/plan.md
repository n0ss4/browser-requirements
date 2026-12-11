# Implementation Plan: HTML Features

**Branch**: `feat/html-features` | **Spec**: [spec.md](spec.md)

## Summary

Detect HTML features in `.html` pages with parse5, map them to BCD `html.*`, and report them like CSS: own
minimums (`markup`) by default, `--html count` to count them. Inline styles and scripts go through the
existing CSS and JavaScript detectors at their page positions.

## Technical Context

TypeScript, Node ≥ 22, ESM. New dependency: parse5. Data: BCD `html.*` added by
`scripts/lib/build-features.ts`. Tests: Vitest.

## Constitution Check

- I Reuse: parse5 and BCD; detectors for CSS and JavaScript reused for embedded code. ✓
- II Honest output: markup apart by default; fixes say "likely" for polyfills. ✓
- III Data from datasets only: versions from BCD; the remedy table lists packages, not versions. ✓
- FR-002a policy: nothing in the build is changed; the plugins only read the HTML assets. ✓

## Structure

- `src/analysis/html.ts` (new): detector.
- `scripts/lib/build-features.ts`: `addHtml`.
- `src/model/{types,minimums,remedies,guard}.ts`, `src/data/remedies.ts`: `html` mode, `markup`, remedies.
- `src/analysis/{analyze,files}.ts`, `src/bin/cli.ts`, `src/config/load.ts`: option and discovery.
- `src/integrations/{rollup,vite,webpack}.ts`: HTML assets.
- `src/output/{text,remedies}.ts`: markup line, details note, fix line.
- Schemas: report 1.7.0, guard 1.2.0, config.
