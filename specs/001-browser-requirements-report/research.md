# Research: Browser Requirements Report (Milestone 1: US1 + US2)

**Date**: 2026-12-06 | **Spec**: [spec.md](spec.md) | **Plan**: [plan.md](plan.md)

All findings below come from a throwaway spike run on 2026-12-05/06 (oxc-parser 0.161.0,
@mdn/browser-compat-data 8.1.12, web-features 3.49.0, eslint-plugin-baseline-js 0.7.7,
oxlint 1.96.0, @typescript-eslint/scope-manager 8.74.0, eslint-scope 9.1.2) on:

- a fixture reproducing the incident (`toSorted`, `at`, `findLast`, `structuredClone`, a guarded
  `Object.groupBy`, and `toSorted` inside a string and a comment);
- TypeScript 5.9's `lib/typescript.js` (9.1 MB of real code) and an esbuild-minified copy (3.6 MB).

## R1. Parser

- **Decision**: `oxc-parser`, called with `{ astType: 'ts', range: true }` for every file
  (`.js`, `.mjs`, `.cjs`, `.jsx`, `.ts`, `.mts`, `.cts`, `.tsx`).
- **Rationale**: real parser (constitution: no regexes); TS/JSX support; ESTree / TS-ESTree output
  that existing scope tooling understands; parse of 9.1 MB in 110–480 ms; comments and strings are
  separate from code, so look-alikes in strings/comments are excluded by construction (FR-004).
  `astType: 'ts'` for all files gives one AST shape for the scope analyzer (R3).
- **Alternatives considered**: `@babel/parser` and `acorn` (several times slower on bundles, acorn has
  no TS); `typescript` compiler API (TypeScript 7 no longer ships the classic JS API); `@swc/core`
  (non-ESTree AST, no off-the-shelf scope analysis).

## R2. Feature detection: reuse vs. own descriptors

- **Decision**: generate our own descriptors from MDN browser-compat-data (BCD) at build time; do not
  depend on `eslint-plugin-baseline-js` at runtime.
- **Rationale**:
  - Running `eslint-plugin-baseline-js` inside oxlint (presets `auto` and `heuristic/aggressive`)
    detected `structuredClone` and `Object.groupBy` but **missed `toSorted`, `at` and `findLast`**. Its
    README confirms instance members need TypeScript type information, which oxlint does not expose
    and which built bundles never have. That is exactly the incident case.
  - Its descriptors are bundled into a 2 MB `index.mjs` and not exported, so they cannot be reused as data.
  - Own descriptors generated from BCD gave the expected result on the fixture
    (Chrome 110, Firefox 115, Safari 16, Samsung Internet 21, limited by `toSorted`, line 3).
- **SC-006 note** (reuse over reinvention): the reused parts are the parser, the scope analyzer, BCD,
  web-features and browserslist. Detection itself is not reusable for this use case; documented here.
- **Alternatives considered**: eslint-plugin-compat (needs declared targets, caniuse-level granularity);
  eslint-plugin-es-x (syntax/ES-version rules, no per-browser versions); contributing a data export to
  eslint-plugin-baseline-js (worth proposing later, but would still not solve instance members).

## R3. Scope analysis (shadowed identifiers)

- **Decision**: `@typescript-eslint/scope-manager` on the oxc TS-ESTree AST.
- **Rationale**: the spike's false positive `reportError(...)` in typescript.js was a local function with
  the same name as a Web API. Only references that resolve to the global scope (`globalScope.through`)
  may match global descriptors. The TS scope manager correctly ignores type-only names (`type T`,
  enums, annotations) and handles JS and JSX when the AST is TS-ESTree. Measured: 671 ms on 9.1 MB.
- **Alternatives considered**: `eslint-scope` (works on JS, 587 ms on 9.1 MB, but treats TypeScript type
  names as global references: `let r: Response` would look like a use of the `Response` API); custom
  scope tracking (error-prone); oxc's Rust semantic analysis (not exposed by the JS API today; revisit
  if it is, for speed and memory).
- **Risk**: peak heap ~680 MB for 9.1 MB of input. Acceptable for M1; see R10.

## R4. Static vs. instance members

- **Decision**: classify each `javascript.builtins.<Owner>.<member>` at generation time from its BCD
  `spec_url`: fragment containing `.prototype.` or `-prototype-` → instance; other `#sec-` fragments →
  static. Members without a spec URL (35 today, all non-standard, e.g. `Error.captureStackTrace`) are
  classified by a small, reviewed override list in the generator.
- **Rationale**: 618 of 653 members classified automatically; no dependency on the Node version running
  the generator (the spike used `globalThis`, which is not reproducible).

## R5. Receiver confidence (certain vs. probable)

- **Decision**:
  - Static members (`Object.groupBy`) and global APIs resolved to the global scope → **certain**.
  - Instance calls (`x.toSorted()`) → **certain** only when the receiver's type is known locally:
    array/string/regexp literals, `new Ctor()` of a built-in, or a `const` binding initialised with one of
    those. Otherwise → **probable**, attributed to the matching owner with the *earliest* support so the
    "could rise to" figure is never overstated.
  - Headline minimums use only certain findings (Clarification Q1).
- **Rationale**: bundles have no types; this keeps "certain" free of false positives (SC-002) while
  surfacing everything else. Type-aware precision for TS sources can be added later without changing
  the report format.

## R6. Guard detection

- **Decision**: a finding is **guarded** (never raises minimums, Clarification Q2) when it is inside the
  truthy branch of a check on the same feature, recognising:
  `'m' in X`, `typeof X.m !== 'undefined'` / `=== 'function'`, `typeof g !== 'undefined'`, truthiness
  `if (X.m)` / `if (g)`, `X.m && X.m(...)`, ternaries `X.m ? X.m(...) : alt`, and optional calls
  `X.m?.(...)` / `g?.()`. The guard must refer to the same member path (or same global).
- **Rationale**: the spike's false positive `if (Error.captureStackTrace) Error.captureStackTrace(...)`
  in typescript.js; these patterns cover what transpilers and polyfill-aware libraries emit.

## R7. Reads vs. writes

- **Decision**: member expressions that are only assignment targets (`Error.stackTraceLimit = 100`,
  `X.m ??= …`, `delete X.m`) are not findings. Comparisons and reads are findings only when the value is
  used as the feature (called, constructed, or read for its value outside a guard test).
  A member read that is only an operand of a comparison (`if (Error.stackTraceLimit < 100)`) is a
  feature check: a missing property reads as `undefined` and never throws, so it is reported as guarded.
- **Rationale**: the spike's false positive `Error.stackTraceLimit` (Firefox ≥ 153): writing a property
  works in every browser. The comparison case was found by the benchmark on typescript.js.

## R8. Syntax features

- **Decision**: a hand-written, reviewed mapping from AST node shapes to BCD keys
  (e.g. `ChainExpression` → `javascript.operators.optional_chaining`; `LogicalExpression ??` →
  `javascript.operators.nullish_coalescing`; class `PropertyDefinition` → public class fields;
  `PrivateIdentifier` → private class fields; `StaticBlock`; top-level `await`; numeric separators;
  `BigInt` literals; regexp flags `d`, `v`, `s`; logical assignment; hashbang; import attributes).
  Version numbers always come from BCD.
- **Rationale**: syntax has no generic BCD↔AST link; the mapping is code-to-dataset translation, which the
  constitution assigns to this project. Each entry gets a fixture (constitution VI).

## R9. Data packaging and versions

- **Decision**: `scripts/generate-data.ts` reads BCD + web-features and writes
  `src/data/generated/features.json` (descriptors, per-browser full-support versions, partial-support
  versions, Baseline status, dataset versions). The generated file is committed; BCD and web-features
  are devDependencies. A scheduled workflow regenerates it and opens a PR when datasets change.
- **Rationale**: offline and deterministic (FR-019); every report records dataset versions read from the
  generated file (FR-006); install size stays small (BCD is ~15 MB); data updates are reviewable diffs.
- **Full support** (Clarification Q4): the first `version_added` of a support entry without `flags`,
  `prefix`, `alternative_name`, `partial_implementation` or `version_removed`; `≤N` is read as `N`;
  `preview`, `false`, flags-only and removed entries mean not supported; `null` or a missing browser means
  no data and is reported as `"unknown"` (never as supported). Partial-support versions are kept separately for the report.
- **Alternatives considered**: reading BCD at runtime (larger install, slower start, same determinism only
  if pinned).

## R10. Performance and memory

- **Measured**: 9.1 MB → parse 110–480 ms, scope 671 ms, walk 65 ms; heap ~680 MB. Minified 3.6 MB → parse
  312 ms, walk 62 ms.
- **Decision**: single-threaded per file in M1, files processed sequentially and ASTs released after each
  file; add a worker pool only if SC-004 benchmarks require it. Benchmark fixture: typescript.js 5.9
  (downloaded in the benchmark job, not committed).

## R11. Browser naming and targets

- **Decision**: report browsers by BCD id with display names. Default list (spec US1): `chrome`, `edge`,
  `firefox`, `safari`, `safari_ios`, `samsunginternet_android`, `opera`, `chrome_android`,
  `firefox_android`. Targets come from browserslist; map `and_chr`→`chrome_android`,
  `and_ff`→`firefox_android`, `ios_saf`→`safari_ios`, `samsung`→`samsunginternet_android`,
  `op_mob`→`opera_android`, `android`→`webview_android`; ranges like `26.6-26.7` use the lower bound;
  browsers with no BCD data (`op_mini`, `kaios`, `and_uc`, `and_qq`) are reported as "unknown", never "met".

## R12. Revision comparison and GitHub Action (US2)

- **Decision**: the CLI never touches git or tokens. `compare <base.json> <head.json>` diffs two reports.
  The official GitHub Action (composite, `action.yml` at repo root) checks out the base in a git worktree,
  runs `analyze` on base and head, runs `compare --format markdown`, and creates/updates/deletes a single
  comment identified by a hidden marker, using the workflow's `GITHUB_TOKEN`.
- **Rationale**: Clarification Q5; platform-agnostic core; other CIs reuse the Markdown output.
- **Alternatives considered**: CLI resolving git refs itself (couples the core to git and checkouts).

## R13. CLI and terminal output

- **Decision**: `commander` for subcommands; `node:util` `styleText` for colours (honours `NO_COLOR`);
  `cli-table3` for tables. Remove `figlet`, `ora`, `chalk` and direct `caniuse-lite` usage from the
  prototype; browserslist keeps its own caniuse-lite dependency for target resolution.
- **Rationale**: fewer dependencies; deterministic, script-friendly output (constitution V).

## R14. Suppressions

- **Decision**: config file `browser-requirements.config.json` (looked up from the analysed root) with
  `suppressions: [{ feature, files?, reason }]`; inline comment
  `// browser-requirements-ignore <feature-id> -- <reason>` applying to the next line. A suppression
  without a reason is a configuration error (exit code 2). Suppressed findings stay in the report.
- **Rationale**: FR-010; reasons are mandatory (constitution IV). The `package.json` key
  `browserRequirements` is reserved for the future manifest (US4), so configuration does not use it.
