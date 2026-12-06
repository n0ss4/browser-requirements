# Implementation Plan: Build Tool Integrations

**Branch**: `feat/bundler-integrations` | **Date**: 2026-12-06 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/002-bundler-integrations/spec.md`

## Summary

Run the existing build-output analysis inside the build. A refactor splits `analyze()` so the same
per-file pipeline accepts in-memory chunks and maps (`analyzeOutput()`); three thin hosts feed it: a
Rollup-API plugin (Rollup, Vite 8, Rolldown), a webpack-API plugin (webpack, Rspack) and an esbuild plugin.
They generate hidden source maps when the build has none and remove them afterwards, analyse only
browser-facing outputs, print the report or a new one-line summary, write report files, apply the target
gate and write or check library manifests. Next.js (Turbopack) is reached through its stable build adapter
API; Angular through a documented post-build CLI step with the new `--format summary`. Development warnings
analyse each loaded project module as source, once per feature per session, in the terminal and the
browser console. Details: [research.md](research.md).

## Technical Context

**Language/Version**: TypeScript 7.0 targeting ES2024, ESM; Node.js ≥ 22.12 (unchanged)

**Primary Dependencies**: existing engine (oxc-parser, @typescript-eslint/scope-manager,
@jridgewell/trace-mapping, browserslist). No new runtime dependencies. Optional peer dependencies (types
only): vite ≥ 8, rollup ≥ 4, rolldown ≥ 1, webpack ≥ 5.90, @rspack/core ≥ 2, esbuild ≥ 0.25, next ≥ 16.5.
devDependencies: vite, rollup, rolldown, webpack, webpack-dev-server, @rspack/core, @rspack/dev-server
(esbuild already present).

**Storage**: N/A

**Testing**: Vitest 5; host integration tests building one shared fixture app through each bundler's JS
API; dev-server tests run programmatically; framework fixture apps in a separate CI job; Ajv schema tests
for report 1.3.0 and the config `next` field.

**Target Platform**: Node.js on Linux, macOS, Windows, inside the user's build process

**Project Type**: library + CLI (single package, new subpath exports)

**Performance Goals**: SC-003: ≤ 10% or + 3 s of build time; dev warnings within 2 s of a module load
(single-module source analysis is in the tens of milliseconds)

**Constraints**: offline, deterministic (units sorted, R2); never change emitted code or add files to the
output unless asked (`report`, `manifest`); never import a bundler at runtime; never block the dev server

**Scale/Scope**: 5 bundler hosts through 3 adapters, 1 Next.js adapter, 6 documented frameworks, 1 CLI
format, 1 minor report-schema change, 1 minor config-schema change

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-checked after Phase 1 design.*

| Principle | How the plan complies | Status |
| --- | --- | --- |
| I. Every verdict is explained | Summaries, gate failures and dev warnings carry the feature, the location and the broken target; the full report is unchanged | ✅ |
| II. Analyze what ships | The integration sees the final chunks after all transforms, with maps generated even when the build has none (R4). Dev warnings are labelled as hints; production builds stay authoritative | ✅ |
| III. One versioned data source | Same generated BCD/web-features data; dataset versions in every summary and report | ✅ |
| IV. Honest confidence | Confidence, guarded, polyfilled and suppressed carried over unchanged; probable dev warnings say so; a gate that could not run fails rather than passing (FR-013) | ✅ |
| V. Tool-first interfaces | Each new capability is also library (`analyzeOutput`, `formatReport(…, 'summary')`) and CLI (`--format summary`); schema change is a minor version with optional fields (R9) | ✅ |
| VI. Fixture-driven testing | Shared fixture app per host, equivalence test with the CLI, framework fixtures, pinned dataset; no network | ✅ |
| Technical constraints | Offline, AST-based, deterministic, ESM, strict TS | ✅ |

Post-design re-check (after data-model and contracts): no violations. The Next.js adapter cannot force source
maps (R6), so Next.js findings may be unmapped; that is reported as `unmapped` with a warning, which is the
existing honest behaviour, not a deviation.

## Project Structure

### Documentation (this feature)

```text
specs/002-bundler-integrations/
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/
│   └── integrations.md
├── checklists/requirements.md
└── tasks.md             # /speckit-tasks
```

### Source Code (repository root)

```text
src/
├── analysis/
│   ├── analyze.ts         # split: collect units → analyse units → assemble; adds analyzeOutput()
│   ├── units.ts           # NEW: OutputUnit, disk collection, unit sorting
│   └── sourcemaps.ts      # locate (disk) / decode (shared) split
├── integrations/          # NEW
│   ├── core.ts            # options merge/validation, BuildRun, report → summary/files/manifest/gate
│   ├── dev.ts             # dev warnings: per-module source analysis, dedupe, message format
│   ├── rollup.ts          # Rollup-API host (exported as /rollup and wrapped by /vite)
│   ├── vite.ts            # Vite specifics: environments, logger, dev transform
│   ├── webpack.ts         # webpack-API host (exported as /webpack and /rspack)
│   ├── webpack-loader.ts  # dev pre-loader
│   ├── esbuild.ts
│   └── next.ts            # Next.js build adapter
├── output/summary.ts      # NEW: one-line summary
├── config/load.ts         # `next` field
└── model/types.ts         # analyzed.build, schema 1.3.0
schemas/                   # report.schema.json 1.3.0, config.schema.json `next`
tests/
├── fixtures/integrations/app/
├── integration/integrations/   # one test per host + dev/ + equivalence
├── unit/integrations/
└── frameworks/{next,nuxt,sveltekit,astro,angular,react-router}/
docs/integrations.md       # NEW user guide; build-output.md, cli.md, api.md, README updated
.github/workflows/frameworks.yml  # NEW: framework fixture builds
```

**Structure Decision**: single package as today; integrations live in `src/integrations/` and are exposed
as subpath exports in `package.json` (`./vite`, `./rollup`, `./webpack`, `./rspack`, `./esbuild`, `./next`).

## Delivery order

1. **Spike** (R4, R5): hidden maps and asset removal on Vite 8/Rolldown, Rollup, webpack, Rspack, esbuild;
   Vite environment `consumer`. Outcome recorded in research.md.
2. Engine split + `analyzeOutput()` + equivalence test (no behaviour change for the CLI).
3. US1 hosts and summary format; US2 gate (shares the core).
4. US3: Next.js adapter, framework fixtures and CI job, docs per framework.
5. US4: dev warnings for Vite and webpack/Rspack.
6. Docs, README, VISION section 2 marked shipped, release notes.

## Complexity Tracking

No constitution violations to justify.
