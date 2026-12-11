# Implementation Plan: Runtime Guard

**Branch**: `feat/runtime-guard` | **Date**: 2026-12-11 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/003-runtime-guard/spec.md`

## Summary

Give teams a way to show their own "browser too old" message instead of a blank page, without the tool
touching the app or the build. A pure `createGuardData(report)` turns the existing report into a small,
versioned data file (per-browser minimums, limiting features, and a property-path probe for each testable
feature). A new `guard` command and a `guard` integration option write it or check it, like `manifest`.
One ES5-only decision core (`src/browser/core.ts`) identifies the browser from its user agent, compares it
with the minimums and probes the features; it ships as the typed entry `browser-requirements/browser` for
the in-app check, and is bundled into an ES5 template from which `guard --write --script` produces a
self-contained pre-app script that reveals the team's marked markup. Details: [research.md](research.md).

## Technical Context

**Language/Version**: TypeScript 7.0, ESM, Node.js ≥ 22.12 (unchanged); `src/browser/` restricted to ES5
syntax and built-ins, enforced by an esbuild `target: 'es5'` build step and an acorn parse test.

**Primary Dependencies**: existing engine. No new runtime dependencies. devDependencies added: `acorn`
(ES5 parse test), `happy-dom` (DOM tests). esbuild (already a devDependency) bundles the script template.

**Storage**: files in the user's project: `browser-requirements.json` and, optionally, the pre-app
script (committed by the team).

**Testing**: Vitest 5; unit tests for `createGuardData`, probe derivation and diff; a UA table test for
identification; happy-dom tests for the script; CLI tests on a new `guard-app` fixture; integration tests
reusing the spec 002 Vite and webpack fixtures; Ajv test for `schemas/guard-1.json`.

**Target Platform**: Node.js (CLI, integrations); browsers, including ES5-era engines (check and script).

**Project Type**: library + CLI (single package; new subpath export `./browser`).

**Performance Goals**: the check runs in well under 1 ms (a few dozen `in` checks and one regex pass);
`guard --write` costs one analysis, as `manifest`.

**Constraints**: pre-app script ≤ 2 KB gzipped with a typical data file (SC-004); check and script add no
counting findings above ES5-era support (SC-005); deterministic output (FR-003); no `eval` (CSP-safe).

**Scale/Scope**: 11 browsers; data limited to the union of limiting features (typically < 20).

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Principle | Status | How |
| --- | --- | --- |
| I. Every verdict is explained | Pass | The data keeps `limitedBy` per browser; the result names `missing`, `needs` and `decidedBy` |
| II. Analyze what ships | Pass | Integrations write from the build output; the CLI takes `--kind output`; dependencies inherited by default |
| III. One trusted, versioned data source | Pass | Minimums and probes come from the report and `features.json` (BCD); the file records dataset versions |
| IV. Honest confidence | Pass | Unrecognized or frozen UAs are inconclusive, never "unsupported"; untestable features listed as `untested` |
| V. Tool-first interfaces | Pass | CLI `guard`, library `createGuardData` / `guardScript` / `guardDiff`, versioned `schemas/guard-1.json`; exit codes as `manifest` |
| VI. Fixture-driven testing | Pass | Probe derivation and UA identification are table-driven with look-alikes (spoofed, reduced, unknown UAs); tests first; no network |
| Technical constraints | Deviation, justified | The package stays ESM for Node, but the pre-app script is an ES5 IIFE: see Complexity Tracking |

Post-design re-check: unchanged, all pass.

## Project Structure

### Documentation (this feature)

```text
specs/003-runtime-guard/
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/
│   ├── cli.md
│   └── browser.md
└── tasks.md             # /speckit-tasks
```

### Source Code (repository root)

```text
src/
├── browser/
│   ├── core.ts          # ES5-only: identify UA, compare versions, probe features, decide
│   ├── index.ts         # entry `browser-requirements/browser`: checkBrowser + types
│   └── script.ts        # ES5-only: pre-app DOM behaviour (classes, reveal, placeholders, hook)
├── model/
│   ├── guard.ts         # createGuardData, probe derivation, guardDiff, validation
│   └── types.ts         # GuardData, GuardBrowser, GuardFeature, GUARD_SCHEMA_VERSION
├── output/
│   └── guard-script.ts  # guardScript(data): template + embedded data
├── config/load.ts       # `guard` key
├── integrations/core.ts # `guard` option
├── bin/cli.ts           # `guard` command
└── index.ts             # exports

scripts/build-guard-script.ts   # esbuild target es5 → dist/browser/guard-script.template.js (run by `build`)
schemas/guard-1.json

tests/
├── unit/                # guard-data.test.ts, browser-check.test.ts (UA table, probes),
│                        # guard-script.test.ts (happy-dom, acorn, size)
├── integration/         # guard-cli.test.ts, guard-integrations.test.ts (Vite, webpack fixtures)
├── contract/            # guard-schema.test.ts (Ajv, schemas/guard-1.json)
└── fixtures/guard/      # app whose newest feature is Array.prototype.toSorted
```

**Structure Decision**: single package, as specs 001 and 002. The browser code lives apart in
`src/browser/` so its ES5 restriction is checked as a unit; `package.json` gains the `./browser` export
and the `build` script runs `build-guard-script.ts` after `tsc`.

## Complexity Tracking

| Violation | Why Needed | Simpler Alternative Rejected Because |
| --- | --- | --- |
| A build step producing an ES5 IIFE besides the ESM output | Browsers that cannot parse the app bundle cannot parse ESM or ES2015 either; the script must run there (US3) | ESM-only: the script would fail in exactly the browsers it exists for; a hand-written second implementation would drift from the in-app check (research R1) |
