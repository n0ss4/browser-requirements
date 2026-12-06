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

---

# Milestone 3: User Story 3 (analyze what ships)

**Date**: 2026-12-06. Spike run on a fixture app (TypeScript source using optional chaining, `toSorted`
and `findLast`; dependencies `date-fns@3` and `core-js@3` with `import 'core-js/actual/array/to-sorted'`),
bundled with esbuild 0.25 (`--bundle --minify --sourcemap --target=es2019`), and probed with
@jridgewell/trace-mapping 0.3.31 and core-js-compat 3.51.0. Clarifications of 2026-12-06 apply.

Spike results:

- Optional chaining is gone from the output (lowered); nothing in the tool is needed for acceptance
  scenario 1 beyond analysing the output.
- The map lists 92 sources with `sourcesContent`; dependency sources appear as
  `../node_modules/date-fns/max.mjs`, project sources as `../src/main.ts`, and the included polyfill as
  `../node_modules/core-js/modules/es.array.to-sorted.js`.
- `originalPositionFor` maps `toSorted(` at generated `1:19265` back to `src/main.ts:4:41` (sources resolved
  relative to the map file).
- core-js-compat lists 544 module names (`es.array.to-sorted`, `es.object.group-by`,
  `web.structured-clone`, …), enough to map core-js modules to BCD keys without a hand-written table.
- Of 240 built-in instance method names in the generated data, 187 belong to a single owner, 11 only to
  `Array` and `TypedArray` (`toSorted`, `findLast`, `toReversed`, `with`, …, with identical support data),
  and 42 are shared across unrelated owners (`at`, `includes`, `indexOf`, `slice`, `get`, `has`, …).

## R15. Source map library

- **Decision**: `@jridgewell/trace-mapping` as a runtime dependency.
- **Rationale**: synchronous, small, fast decoding (used by Babel, Vite, esbuild's ecosystem); supports
  indexed (sectioned) maps; `originalPositionFor` gives source, line, column and keeps `sourcesContent`.
  Synchronous fits the current per-file sequential pipeline (R10).
- **Alternatives considered**: `source-map` 0.7 (async WebAssembly init, heavier); `source-map-js`
  (slower on large maps, no sectioned maps); writing a VLQ decoder (reinvention, SC-006).

## R16. Finding a file's source map (FR-012)

- **Decision**: only in `--kind output`. For each analysed file, in order:
  1. the last `//# sourceMappingURL=` (or legacy `//@`) comment: a `data:application/json;base64,` URL is
     decoded inline; any other value is resolved relative to the file;
  2. if there is no comment, `<file>.map` next to the file (covers webpack `hidden-source-map`).
  Outcomes recorded per file: `mapped`, or unmapped with reason `no-source-map` (no comment, no adjacent
  map), `source-map-not-found` (comment points to a missing file) or `invalid-source-map` (unreadable JSON,
  not version 3, or decoding fails). Unmapped files are still analysed (Clarification Q3). `.map` files are
  never analysed themselves; remote (`http:`) URLs are treated as `source-map-not-found` (offline, FR-019).
- **Rationale**: matches what bundlers emit (esbuild, Rollup/Vite, webpack, Parcel, tsc).

## R17. Mapping locations

- **Decision**: map each finding's generated position (1-based column converted to 0-based) with
  `originalPositionFor` (greatest lower bound on the same line).
  - Mapped: `location` becomes the original position; the generated position is kept in a new optional
    `generated` field. Source paths are normalized: strip `webpack://<name>/` and similar `<scheme>://`
    prefixes and a leading `./`, resolve against `sourceRoot` and the map's directory, then make relative to
    the analysis root with POSIX separators (paths may start with `../`; never absolute).
  - The `snippet` comes from `sourcesContent` at the original line when present, otherwise from the
    generated line.
  - A position in a mapped file that maps to no source (bundler runtime helpers) keeps its generated
    location with origin `unknown`; it does not add a file-level warning.
  - Inline suppressions (R14) are also read from `sourcesContent` for original sources that received at
    least one finding (bundles usually strip comments). Config suppression `files` globs match the
    original path.
- **Rationale**: Principle I/II (locations users can act on); deterministic paths (FR-019).

## R18. Dependency attribution

- **Decision**: a mapped finding's origin is `dependency` when its original path contains a
  `node_modules/` segment. The package name is the segment after the **last** `node_modules/`
  (two segments when it starts with `@`), which also handles pnpm's
  `node_modules/.pnpm/pkg@1.2.3/node_modules/pkg/...`. The version is read from
  `<path up to the package>/package.json` resolved on disk, when it exists and has a `version`; otherwise
  it is omitted (Clarification Q4). Other mapped paths are `project`; unmapped files and unmapped
  positions are `unknown` (Clarification Q3, never guessed).
- **Rationale**: the path in the source map is the only reliable signal; reading the installed
  `package.json` gives the version without needing a lockfile parser.
- **Alternatives considered**: lockfile parsing (three formats, and the lockfile may disagree with the
  bundled copy); guessing from bundler module comments (rejected by Clarification Q3).

## R19. Polyfill recognition (FR-013, Clarifications Q1 and Q5)

- **Decision**: a feature is polyfilled for the whole analysis when either source finds it:
  - **Known package** (`via: "package"`): at generation time, `scripts/generate-data.ts` builds a
    `polyfills` table in `features.json` mapping module paths to feature ids:
    - core-js: every `es.*` / `web.*` module from `core-js-compat/modules` (devDependency) converted to a
      BCD key (`es.array.to-sorted` → `javascript.builtins.Array.toSorted`, `es.object.group-by` →
      `javascript.builtins.Object.groupBy`, `es.typed-array.*` → `TypedArray`, `web.structured-clone` →
      `api.structuredClone`); modules that match no BCD key are dropped. Entry points
      (`core-js/actual/array/to-sorted`, `core-js/stable/object/group-by`) map the same way; whole-package
      entries (`core-js`, `core-js/stable`, `core-js/actual`, `core-js/full`) cover every mapped module.
    - es-shims: package names equal to the lower-cased member path (`array.prototype.tosorted`,
      `object.groupby`, `string.prototype.replaceall`), generated from the built-in features.
    - a short reviewed list of single-feature packages: `whatwg-fetch` → `api.fetch`,
      `@ungap/structured-clone` → `api.structuredClone`, `abortcontroller-polyfill` →
      `api.AbortController`, `intersection-observer` → `api.IntersectionObserver`,
      `resize-observer-polyfill` → `api.ResizeObserver`, `url-polyfill` → `api.URL`.
    Packages are recognized from (a) the `sources` of every source map in the analysis and (b) import and
    `require` specifiers (static `import`, side-effect `import '…'`, `require('…')`) in analysed files.
  - **Install pattern** (`via: "pattern"`): an AST pattern that installs a built-in or global feature
    when missing: an assignment to the feature's path inside the falsy branch of a guard on the same path
    (`if (!X.m) X.m = …`, `if (!('m' in X)) …`, `if (typeof X.m !== 'function') …`), `X.m || (X.m = …)`,
    `X.m ||= …`, `X.m = X.m || …`; or `Object.defineProperty` / `Reflect.defineProperty` /
    `Object.defineProperties` on `X` or `X.prototype` with a literal key `m`. Paths may be rooted at
    `globalThis`, `window` or `self`. Unconditional plain assignments are not installs.
  - Each polyfill records the feature, `via`, the package (for `package`) and the location where it was
    found (the import, or the first mapped source of the package, or the pattern).
  - Findings of a polyfilled feature are marked `polyfilled` and do not count toward minimums, unless the
    user sets `includePolyfilled` (CLI `--include-polyfilled`), which keeps the default required by FR-013
    ("by default") reversible.
- **Rationale**: core-js installs features through an internal export helper that no AST pattern
  recognizes, so package recognition is essential; patterns cover hand-written polyfills. Deriving the
  core-js and es-shims tables from data keeps the hand-written part to six entries (constitution III
  allows code→dataset mappings).
- **Alternatives considered**: per-file polyfill scope (rejected by Clarification Q5); user-declared
  polyfills only (rejected by Clarification Q1); running the polyfills (not static, not offline-safe).

## R20. Unique method names in build output (FR-005 exception, Clarification Q2)

- **Decision**: in `--kind output`, an instance call with an unknown receiver is **certain** when the
  method name is a compound camelCase name (`toSorted`, `findLast`, `replaceAll`, `padStart`) and all
  candidate owners for it belong to one family. Families: `{Array, TypedArray}`
  (TypedArray's methods mirror Array's, and the spike found identical support data); every other owner
  is its own family. The finding is attributed to the candidate with the earliest support, as for probable
  findings today (R5). Names shared across families stay **probable**. Source analysis is unchanged.
- **Rationale**: without this, `toSorted` and `findLast`, the clarification's own examples, would stay
  probable because BCD lists them on both Array and TypedArray. 198 of 240 names become eligible; the 42
  shared names (`at`, `includes`, `get`, `has`, …) are the ones most likely to collide with user code.
- **Benchmark finding (implementation, confirmed by the user)**: without the compound-name condition,
  minified typescript.js went from Safari 13.1 to 27.3 because its own `.dispose()` methods matched
  `DisposableStack.prototype.dispose`, and 131 calls to its own `.with()` matched `Array.prototype.with`
  (Safari 16). Every name that caused trouble was a single word (`dispose`, `with`, `then`, `push`, `test`,
  `bold`, …); the compound names promoted were all old features. Single-word names therefore stay
  **probable**; this costs a few distinctive single words (`flat`, `union`), which remain visible as
  "could rise to". Data-driven, no hand-written list.
- **Risk and check**: the SC-004 benchmark on minified typescript.js reports the findings promoted by the
  rule and fails on known false positives; a unit test pins `dispose`/`with`/`push` as probable. A false
  certain from a user method with a compound built-in name (spec Edge Cases) can be suppressed.

## R21. Performance and memory for maps

- **Decision**: load and decode a map only for files analysed in output mode, after parsing succeeds;
  drop the `TraceMap` with the AST after each file (R10). Package versions are cached per package
  directory for the run. Polyfill detection from map `sources` is a string scan, independent of decoding.
- **Rationale**: SC-004 (10 MB output < 60 s); typical maps are 3–5× the output size and decode in well
  under a second with trace-mapping.

---

# Milestone 4: User Story 4 (compatibility manifest)

**Date**: 2026-12-06. The spec has no clarification session for US4; the decisions below settle the open
questions (where the manifest lives, what it contains, which dependencies are read, what happens when a
dependency is both bundled and declared) and are listed in [plan.md](plan.md) for review before
`/speckit-tasks`. They build on R14 (the `package.json` key `browserRequirements` was reserved for this),
R18 (package names and versions) and [docs/VISION.md](../../docs/VISION.md) §1.

## R22. Where the manifest lives

- **Decision**: in the package's own `package.json`, under the key `browserRequirements`, next to
  `engines`. No separate file.
- **Rationale**:
  - It is read in the same place as `engines.node`, the convention the spec wants to mirror.
  - The npm registry copies every `package.json` field into the package metadata (packument), so
    registries and package sites can show "Runs on Safari 16+" **without downloading the tarball**, and
    `npm view <pkg> browserRequirements` works today. A separate file would only be reachable inside the
    tarball.
  - Consumers already read each dependency's `package.json` for the version (R18); no extra file I/O.
- **Alternatives considered**: a `browser-requirements.json` file listed in `files` (invisible to the
  registry metadata, one more file per package); a field pointing to a file (two reads, and a broken
  pointer becomes a new failure mode).

## R23. What the manifest contains

- **Decision**: a small, versioned object (shape fixed by
  [contracts/manifest.schema.json](contracts/manifest.schema.json), normative text in
  [contracts/manifest-spec.md](contracts/manifest-spec.md)):
  - `schemaVersion` (`"1.0.0"`), `generator` (`{ name, version }`), `analyzed` (`source` | `output`);
  - `datasets`: the BCD and web-features versions the minimums were computed with (acceptance scenario
    US4-1 and US4-3);
  - `browsers`: a map BCD browser id → `{ minimum, limitedBy, partialSince?, couldRiseTo? }`, with the
    same `Support` values and ordering as the report (`null` = no requirement);
  - `where`: for each limiting feature, one location `file:line:column` **in published files**: the
    `generated` (build-output) position when the report mapped it, else the location itself, so a
    consumer can find the code inside the installed package (Principle I);
  - `baseline`: `{ status, year? }` as in the report;
  - `suppressions`: `{ feature, reason }[]` the author applied, so consumers see what was excluded on
    purpose (Principle IV).
  Identifiers are BCD browser ids and feature keys only: the format invents no vocabulary, and CSS/HTML
  keys (`css.*`, `html.*`) fit without a breaking change (FR-016).
- **Not included**: every finding (the full report is the place for that), probable findings beyond
  `couldRiseTo`, polyfills the library ships (a library that installs a global polyfill also covers the
  app's own code; modelling that is a later extension, the manifest leaves room for it because consumers
  MUST ignore unknown fields).
- **Rationale**: acceptance scenario US4-1 asks for per-browser minimums, limiting features and dataset
  versions, and agreement with the report; everything else is explanation kept short enough to live in
  `package.json` (≈1 KB for 9 browsers).

## R24. Generating the manifest

- **Decision**: a new `manifest` command (`browser-requirements manifest [paths...]`) with every `analyze`
  option, plus:
  - default: print the manifest JSON to stdout;
  - `--write`: set `browserRequirements` in the package's `package.json` (found as in R25 step 1), keeping the file's indentation, key
    order (an existing key is replaced in place, a new key is appended) and trailing newline;
  - `--check`: exit 1 when the `browserRequirements` in `package.json` differs from the computed one
    (stale or missing), for CI and `prepublishOnly`;
  - `--report <file>`: build the manifest from an existing JSON report instead of analysing.
  The manifest is a pure function of the report (`createManifest(report)`), so it agrees with the report by
  construction (US4-1). Inheritance (R25) is **always off** while generating a manifest: a manifest
  describes the package's own published code; its dependencies publish their own and the consumer reads
  them all, so minimums are never counted twice through nesting.
- **Recommended flow for library authors** (documented): analyse what ships
  (`manifest dist --kind output --write`) when preparing a release, commit the change, and run
  `manifest dist --kind output --check` in `prepublishOnly`. Writing `package.json` during `npm publish`
  is avoided on purpose: whether npm re-reads a `package.json` modified by a lifecycle script for the
  registry metadata differs between npm versions and other clients; `--check` makes the published value
  reliable everywhere.
- **Alternatives considered**: a `publish` command wrapping `npm publish` (VISION.md's working name;
  couples the tool to one package manager); computing the manifest at install time in the consumer (that
  is re-scanning, which the story exists to avoid).

## R25. Which dependencies are inherited (FR-015)

- **Decision**: inheritance is **on by default** in `analyze`, `check` and the action, and can be turned
  off with `--no-inherit` / config `inherit: false`.
  1. Start from the **package of the analysed code**: the nearest `package.json` at or above the deepest
     directory common to the analysed paths (`analyze apps/web/dist` from a monorepo root finds
     `apps/web/package.json`; `analyze src` finds the project's own). This mirrors how the config file is
     looked up from the analysed path (R14) and keeps the analysis root (cwd) out of it, so running from a
     repository root never picks up the wrong package.
  2. Its `dependencies` and `optionalDependencies` are the runtime roots; `devDependencies` are added only
     with `--inherit-dev-dependencies` / config `inheritDevDependencies: true` (many front-end apps keep
     bundled libraries in `devDependencies`; including dev tools by default would raise minimums for code
     that never ships). `peerDependencies` are not followed: the consumer declares and installs them
     itself.
  3. Each name is resolved like Node does: `node_modules/<name>/package.json` in the requiring package's
     directory, then in each parent directory. The resolved directory's real path is used to resolve that
     package's own `dependencies` and `optionalDependencies` (this follows pnpm's `.pnpm/…/node_modules`
     layout and npm/yarn hoisting alike) and to visit each package once (cycles, duplicates).
  4. A resolved package with a valid `browserRequirements` is **inherited**; one without it is listed in
     `withoutManifest`; one whose manifest fails validation is listed in `invalid` with the reason and
     contributes nothing (never guessed); a declared, non-optional dependency that does not resolve is
     listed in `missing`.
  5. Only `package.json` files are read: no lockfile, no network, no code execution (FR-019).
- **Status**: the report records `inherited.status`: `read`, `disabled`, `no-package-json` (nothing to
  start from), or `not-installed` (runtime dependencies are declared but none resolves, e.g. a fresh
  checkout without `node_modules`).
- **Rationale**: the production dependency graph is what an application can ship, and it is computable
  from installed `package.json` files alone; the status makes an empty inheritance explainable instead of
  silently looking like "no requirements".
- **Alternatives considered**: every package under `node_modules` (includes dev tools and their
  dependencies); lockfile parsing (three formats, see R18); only direct dependencies (a library's own
  runtime dependencies ship too, and they publish their own manifests).

## R26. Merging inherited minimums

- **Decision**: per browser, the reported `minimum` is the maximum (same ordering as today:
  `"not-supported"` > `"unknown"` > versions > `null`) of the minimum computed from the analysed code and
  the `minimum` of every inherited manifest **used** (R27).
  - `limitedBy` keeps listing features of the analysed code that equal the minimum; a new
    `limitedByPackages` lists `{ package, version, features }` for each manifest whose minimum equals it
    (`features` = the manifest's `limitedBy` for that browser). Ties keep both.
  - A new `codeMinimum` keeps the minimum of the analysed code alone, so a comparison can fall back to it
    (R28).
  - `couldRiseTo` also considers manifests' `couldRiseTo`, attributed to the package.
  - Baseline: the merged status is the weakest among the code and the used manifests; the year is the
    latest.
  - A browser absent from a manifest contributes nothing for that package (the manifest says nothing
    about it); the package lists it in `missingBrowsers`. Treating it as `"unknown"` would make every
    browser unknown as soon as one package publishes a shorter list.
  - The manifest's stated minimums are used as published, never recomputed with the consumer's dataset:
    the manifest is the published fact (like `engines`), and its `datasets` are shown next to it (US4-3).
    When they differ from the report's datasets, the text output marks the package with the manifest's BCD
    version.
  - Target checks (FR-009) and the PR comparison count inherited minimums like findings; violations and
    causes name the package.
- **Rationale**: Principle I (every raised minimum names a feature **and** a package) without inventing
  findings: a manifest has no location in the consumer's code, so turning it into fake findings would
  break the Finding contract (location, snippet) and re-look up versions in a different dataset.

## R27. A dependency that is both bundled and declared (US4-4)

- **Decision**: in `--kind output`, a package whose code appears in the analysed output (its
  `node_modules/<name>/` path occurs in the `sources` of a source map, the same scan R19 uses) is measured
  by the **analysis**, and its manifest is **not** merged (`used: "analysis"`). Its manifest is still read
  and compared: the per-browser minimum of that package's own counting findings (findings whose `origin`
  is that package) against the manifest's minimum. Every browser where they differ is recorded in
  `disagreements` with both values and a direction:
  - `analysis-higher`: the bundled code needs more than the manifest says (stale or wrong manifest, or
    the package was analysed with suppressions the consumer does not share): a warning in the text
    output and the comparison;
  - `analysis-lower`: expected when the bundler tree-shook the package; shown only in `--details` and the
    JSON.
  Packages in the dependency graph that do not appear in the output (externals, CDN scripts, code in an
  unmapped file) keep `used: "manifest"`. In `--kind source`, `node_modules` is never analysed, so every
  inherited package is `used: "manifest"`.
- **Rationale**: Principle II (what ships is the truth) and acceptance scenario US4-4 ("states which
  source was used and flags disagreements"). Comparing only by `origin.package` reuses R18 and needs no
  new mapping.
- **Alternatives considered**: always prefer the manifest (would hide what the bundle really contains);
  merge both (double-counts, and a tree-shaken package would be raised back to the whole library's
  minimum); flag only exact mismatches as warnings (tree-shaking makes `analysis-lower` routine noise).

## R28. Comparisons and the GitHub Action

- **Decision**:
  - `compare` adds `inheritedCause` to rows whose direction is explained by manifests:
    `{ package, version?, baseVersion?, minimum, features }` (a dependency upgrade that raises Safari names
    the package, both versions and the manifest's limiting features).
  - When the two reports have different `inherited.status` (typically base `not-installed` in a worktree
    without `node_modules`, head `read`) or different `options.inheritDevDependencies`, `compare`
    compares `codeMinimum` on both sides and adds a warning, instead of reporting every inherited minimum
    as a raise.
  - The action needs no new input: its `build-command` already runs in both trees, and the contract now
    says it must install dependencies (`npm ci && npm run build`) for inheritance to apply to the base; the
    warning above covers workflows that do not.
- **Rationale**: SC-005 (zero comments for changes that raise nothing) would otherwise break on every PR of
  a project whose base worktree has no `node_modules`.

## R29. Validation, determinism and performance

- **Decision**:
  - Manifests are validated with the published schema (`schemas/manifest-1.json`) through a small
    hand-written validator in `src/model/manifest.ts` (Ajv stays a devDependency; the schema is small and
    the contract test checks validator and schema agree on the same fixtures). Accepted: `schemaVersion`
    `1.x.y`; unknown properties are ignored (forward compatibility, manifest-spec "Extensibility"); a
    different major is `invalid` with reason `unsupported schemaVersion`.
  - `inherited.packages`, `withoutManifest`, `invalid` and `missing` are sorted by package name; package
    paths are root-relative POSIX (`node_modules/lib-a/package.json`), the path where resolution first
    found the package, never the real path or an absolute path.
  - The graph walk reads each `package.json` once (cache by real path). Measured order of magnitude for a
    typical app: a few hundred to ~2,000 small JSON files, well under a second; SC-004 is unaffected and
    the benchmark records the time.
- **Rationale**: no new runtime dependency for a ~60-line check; FR-019 determinism.

## Report and schema versions

Report schema `1.1.0` → `1.2.0`, comparison and config schemas gain optional fields (minor), new manifest
schema `1.0.0`. All changes are additive (constitution V). Tool release `0.3.0`.
