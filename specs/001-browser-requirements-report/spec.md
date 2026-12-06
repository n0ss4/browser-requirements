# Feature Specification: Browser Requirements Report

**Feature Branch**: `docs/spec-kit-vision`

**Created**: 2026-12-05

**Status**: Draft (revised 2026-12-05 after prior-art review)

**Input**: User description: "I want to know on which browsers, and which versions of each, a project can run, and why. The problem came up because some users could not use an application because it used a very recent JavaScript array sorting method (`toSorted`). It could become a standard, something frameworks could adopt."

## Context

A developer shipped a web app that called `Array.prototype.toSorted()`. It worked on every
machine the team tested, but users on Safari 15, Firefox 102 ESR, or older Chrome builds got a
broken page with no explanation.

### What already exists (and is out of scope here)

A prior-art review showed that most compatibility *checking* is already well served:

| Question | Already answered by |
| --- | --- |
| "Does my source code stay within the browsers I declared?" | eslint-plugin-compat, eslint-plugin-baseline-js, eslint-plugin-es-x |
| "Does my bundle stay within the browsers I declared?" | es-compat, es-check |
| "Which Baseline year does my project meet?" | Several web-features-based CLIs (baseline-check, baseline-guard, and others) |
| "Which ECMAScript version does my code need?" | fast-brake |
| "Which browsers support this list of features?" | browserslist-generator |
| "Add what my targets are missing" | Babel preset-env with core-js (`useBuiltIns: "usage"`) |

The original incident would have been prevented by a browserslist configuration plus one of
these linters, or by automatic polyfilling. This project therefore **does not** aim to be another
linter or another Baseline checker, and it does not re-implement feature detection where an
existing open-source detector can be reused.

### The gap this feature fills

None of the tools above answers, in one report:

1. **The reverse question with its explanation**: "What is the oldest version of *each* browser
   that can run this code, which feature sets that minimum, and where is it used?" Existing tools
   answer yes/no against declared targets, or give a single coarse label (an ES version or a
   Baseline year).
2. **For the code that actually ships**, including dependencies, with locations mapped back to
   source and attributed to the package responsible.
3. **As a change over time**: "this pull request raises the minimum Safari version from 15.4 to 16
   because of `toSorted` in `src/list/sort.ts:42`".
4. **As a publishable, inheritable fact**: libraries declare their computed minimums in a standard
   manifest, so applications inherit them without re-scanning, the way `engines.node` works for Node.

## Clarifications

### Session 2026-12-05

- Q: Should "probable" findings (constructs that cannot be confirmed statically, e.g. `x.at(-1)` with an unknown receiver) count toward the headline minimums used by reports, pull request comparisons, and target checks? → A: No. Headline minimums use only "certain" findings; probable findings are shown separately as "could rise to…".
- Q: Should a feature used only behind a feature-detection check (e.g. `if ('toSorted' in Array.prototype)`) raise the minimums? → A: No. It never raises the minimums; it is listed in the report as "guarded" with its location so it can be reviewed.
- Q: Should the first release also analyze CSS (e.g. `:has()`, container queries, nesting), or only JavaScript and TypeScript? → A: Only JavaScript and TypeScript (including JSX/TSX). CSS is a later specification; the report and manifest formats must allow adding it without breaking changes.
- Q: Should partial support (partial implementation, vendor prefix, or behind a flag) count as supported when computing the minimums? → A: No. Only full support counts; the report notes separately the version from which partial support exists (e.g. "Safari 15.4 partial, full from 16").
- Q: Who posts the pull request comment on GitHub? → A: The CLI only produces the comparison (Markdown and JSON); an official GitHub Action published by this project posts the comment. The core tool never handles platform tokens.

### Session 2026-12-06

- Q: How should the tool decide that a feature is "covered by an included polyfill"? → A: Both: a feature is polyfilled when a known polyfill package (core-js, es-shims and similar, recognized through source maps or module paths) or a code pattern that installs the missing feature (`if (!X) X = …`, `Object.defineProperty(proto, 'name', …)`) provides it.
- Q: In minified build output, should a method call like `e.toSorted()` count as "certain" when its name matches only one built-in method, even though the receiver's type is unknown? → A: Yes, in build output only: a method name that belongs to exactly one built-in is certain; names shared by several built-ins (`at`, `includes`) stay probable. Source analysis keeps the existing rule. *Refined during implementation (benchmark): only compound camelCase names count (`toSorted`, `findLast`, `replaceAll`); single-word names (`dispose`, `with`, `push`) stay probable, because minified TypeScript's own `.dispose()` and `.with()` methods raised its Safari minimum from 13.1 to 27.3. Confirmed by the user.*
- Q: When a bundle has no source map, or its source map is missing or broken, what should the report do with that file's findings? → A: Analyze it and report findings at their build-output location with origin "unknown", plus a warning naming the file and why mapping failed (no map, map not found, invalid map).
- Q: When a finding comes from a dependency, how should the report identify that dependency? → A: By package name taken from the `node_modules/...` path in the source map, plus its version when the installed package's `package.json` can be read; otherwise the name alone.
- Q: When a polyfill for a feature appears in one file, is the feature polyfilled everywhere in the analysis or only in that file or chunk? → A: Everywhere: a polyfill found in any analyzed file covers that feature in all of them, and the report names the file where it was found.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - See the minimum browsers my project runs on, and why (Priority: P1)

A developer points the tool at a project (its source or its build output). The tool reports, for
each major browser (Chrome, Edge, Firefox, Safari, Safari on iOS, Samsung Internet, Opera, Chrome
for Android, Firefox for Android), the oldest version that supports everything the code uses.
Next to each version it names the *limiting feature*: the most recent feature that sets that
minimum, with the file and line where it is used. The developer can expand any browser to see the
next features that come close to the limit.

**Why this priority**: this is the question the developer could not answer when the incident
happened, and the one no existing tool answers directly. With only this story the developer would
have seen "Safari ≥ 16, because of `toSorted` in `src/list/sort.ts:42`".

**Independent Test**: run the tool on a fixture project whose newest feature is `toSorted` and
confirm that it reports Chrome 110, Firefox 115, and Safari 16, and names `toSorted` with the
correct file and line for each.

**Acceptance Scenarios**:

1. **Given** a project whose newest feature is `Array.prototype.toSorted`, **When** the developer
   runs a scan, **Then** the report lists Chrome ≥ 110, Firefox ≥ 115, Safari ≥ 16 and identifies
   `toSorted` and its location as the reason for each.
2. **Given** a project using both `Array.prototype.at` and `Object.groupBy`, **When** the developer
   runs a scan, **Then** `Object.groupBy` is reported as the limiting feature and `at` appears
   only in the expanded detail list.
3. **Given** a project that uses a feature some browser has never shipped, **When** the developer
   runs a scan, **Then** that browser is reported as "not supported" with the feature named,
   rather than being left out of the report.
4. **Given** a finding that cannot be confirmed statically (a method call whose receiver type is
   unknown), **When** the report is shown, **Then** the finding is labeled "probable", it does not
   affect the headline minimums, and the report shows separately the version the minimum
   "could rise to" if probable findings were confirmed.

---

### User Story 2 - Know when a change raises the minimum browsers (Priority: P2)

On every pull request, the tool compares the minimums of the proposed code with those of the base
branch. When any browser's minimum goes up, it reports which browsers changed, from which version
to which, and the feature and location responsible, in a form suitable for a pull request comment.
When nothing changes, it stays silent. Teams that have declared targets can additionally make the
check fail when a minimum exceeds them.

**Why this priority**: story 1 informs once; story 2 keeps the information current with no effort,
at the moment a reviewer can still act. Existing linters flag violations of declared targets; none
report *changes to the minimum itself*, which matters most to teams that never declared targets.

**Independent Test**: on a fixture repository at "Safari ≥ 15.4", add one `toSorted` call on a
branch and confirm the comparison reports "Safari 15.4 → 16, `toSorted`, file:line"; on a branch
that changes no features, confirm it reports no change.

**Acceptance Scenarios**:

1. **Given** a base revision whose Safari minimum is 15.4, **When** a change introduces `toSorted`,
   **Then** the comparison reports Safari 15.4 → 16 (and the other affected browsers) with the
   feature and location.
2. **Given** a change that does not alter any minimum, **When** the comparison runs, **Then** it
   reports no change and produces no comment.
3. **Given** a change that lowers a minimum (a feature was removed), **When** the comparison runs,
   **Then** the decrease is reported as an improvement.
4. **Given** declared targets that include Safari 15, **When** a change raises the Safari minimum to
   16 and failing on targets is enabled, **Then** the check fails and names the feature, the broken
   target, and the location.
5. **Given** a finding the team has accepted, **When** it is suppressed with a written reason,
   **Then** it no longer affects the minimums or the check, and the suppression and its reason
   still appear in the report.

---

### User Story 3 - Analyze what actually ships to users (Priority: P3)

A developer points the tool at the build output instead of the source. Syntax that the build
already rewrote for older browsers no longer counts, and modern code that arrived through
third-party dependencies now does. When source maps are present, locations are reported in the
original source files and dependency code is attributed to the package it came from. Polyfills
included in the output are recognized.

**Why this priority**: source scans can be wrong in both directions. Shipped code is the truth,
but stories 1–2 are already useful on source.

**Independent Test**: build a fixture app whose source uses optional chaining (lowered by the
build) and whose dependency uses `Array.prototype.findLast` (not lowered). Scanning the output must
not count optional chaining, must count `findLast`, and must attribute it to the dependency.

**Acceptance Scenarios**:

1. **Given** build output where optional chaining was transpiled away, **When** scanned, **Then**
   optional chaining does not affect the minimums.
2. **Given** a dependency in the bundle that uses `findLast`, **When** scanned with source maps,
   **Then** the finding names the dependency package as its origin.
3. **Given** a polyfill for a feature is included in the output, **When** scanned, **Then** that
   feature is reported as polyfilled and does not raise the minimums.

---

### User Story 4 - Publish and inherit minimums through a compatibility manifest (Priority: P4)

A library author generates a compatibility manifest from the computed minimums and publishes it
with the package. When an application that depends on the library is analyzed, the library's
minimums are merged into the application's, attributed to the library, without re-analyzing the
library's code. The manifest format is documented independently of this tool so that other tools,
registries, and frameworks can read and write it.

**Why this priority**: this is the part with the potential to become a convention ("`engines.node`
for browsers"). It depends on stories 1 and 3 producing trustworthy minimums.

**Independent Test**: generate a manifest from a fixture library, add the library as a dependency of
a fixture app, and confirm the app's report includes the library's minimums and cites the manifest
as their source.

**Acceptance Scenarios**:

1. **Given** a library project, **When** the author generates a manifest, **Then** it contains the
   per-browser minimums, the limiting features, and the dataset versions, and agrees with the report.
2. **Given** an application whose dependency publishes a manifest, **When** the application is
   analyzed, **Then** the dependency's minimums are merged and attributed to it.
3. **Given** a dependency whose manifest was computed with an older dataset, **When** merged,
   **Then** the report shows the dataset version the manifest was computed with.
4. **Given** a dependency that publishes a manifest *and* is present in the build output, **When**
   both are available, **Then** the report states which source was used and flags disagreements.

---

### User Story 5 - Understand the impact and share the result (Priority: P5)

For the computed minimums, the developer sees what share of users (global usage statistics by
default, or the team's own analytics export) cannot run the project, and can ask "what if this
feature were removed or polyfilled?". The developer can export the minimums as a browser target
list, a Baseline label, and a README badge.

**Why this priority**: useful for decisions and communication, but partly available elsewhere
(Baseline labels and badges exist in other tools), so it comes last.

**Independent Test**: on a fixture project, confirm that excluding the limiting feature lowers the
reported minimums to the next-limiting feature and changes the coverage figure accordingly.

**Acceptance Scenarios**:

1. **Given** computed minimums, **When** the report is produced, **Then** it shows the percentage of
   users covered and not covered, and names the usage data source and its date.
2. **Given** the developer asks what happens without a specific feature, **When** the report is
   recomputed, **Then** it shows the new minimums, the new limiting feature, and the coverage change.
3. **Given** computed minimums, **When** the developer exports them, **Then** the target list, the
   Baseline label, and the badge all agree with the report.

### Edge Cases

- A feature exists in the compatibility dataset but has no data for one browser: that browser is
  reported as "unknown" for that feature, never as supported.
- A feature is supported only behind a flag, with a vendor prefix, or partially: it does not count
  as supported; the report states the version from which partial support exists and why it is partial.
- Code is guarded by feature detection (`if ('toSorted' in Array.prototype)`): the finding is still
  reported, marked as "guarded" with its location, and never raises the minimums.
- A build file has no source map, or its map is missing or invalid: findings stay at build-output
  locations with origin "unknown", and the report warns with the file and the reason.
- A polyfill lives in a different chunk than the code using the feature (e.g. a `polyfills.js`
  entry): the feature is still polyfilled, and the report names the polyfill's file. Whether every
  page actually loads that chunk is not checked.
- Files cannot be parsed (syntax error, unsupported language): they are listed as skipped with the
  reason; the analysis does not abort.
- Construct names that collide with user code (a custom `.at()` method on a class): reported as
  "probable", never "certain". In build output, a user method whose compound name belongs to exactly
  one built-in (a custom `.toSorted()`) is reported as "certain"; this accepted trade-off can be
  corrected with a suppression. Single-word names (a custom `.dispose()` or `.with()`) stay "probable".
- Identifiers inside strings or comments: never reported.
- The base revision of a comparison cannot be analyzed (it does not build): the comparison reports
  that it could not run and why, instead of reporting "no change".
- A browser is discontinued (Internet Explorer): excluded from the default list, available on request.
- Very large projects or bundles: the analysis completes and reports progress; see SC-004.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: The system MUST compute, for each browser in the report, the minimum version that
  supports every feature detected in the analyzed code.
- **FR-001a**: Only full support (no partial implementation, vendor prefix, or flag) MUST count as
  supported; the report MUST note, per browser, the version from which partial support exists.
- **FR-002**: For each browser, the system MUST name the limiting feature(s) and every location
  (file, line, column) where they are used.
- **FR-003**: The system MUST detect JavaScript and TypeScript (including JSX/TSX) features, and
  only those, at three levels: syntax
  (e.g. optional chaining, class fields), built-in APIs (e.g. `Array.prototype.toSorted`,
  `Object.groupBy`), and web platform APIs (e.g. `structuredClone`, `navigator.clipboard`).
- **FR-004**: The system MUST NOT report constructs that appear only in strings or comments.
- **FR-005**: Every finding MUST carry a confidence level: "certain" or "probable". Headline
  minimums, revision comparisons (FR-007), and target checks (FR-009) MUST use only "certain"
  findings; the report MUST list probable findings separately with the minimum they "could
  raise" each browser to. Exception for build output only: a method call whose name is a compound
  camelCase name belonging to exactly one built-in (e.g. `toSorted`, `findLast`, `replaceAll`) is
  "certain" even when its receiver's type is unknown; names shared by several built-ins (e.g. `at`,
  `includes`) and single-word names (e.g. `dispose`, `with`, `push`) stay "probable". Source analysis
  keeps the receiver-type rule.
- **FR-006**: The system MUST record, in every report, the versions of the compatibility and usage
  datasets used.
- **FR-007**: The system MUST compare the minimums of two revisions of a project and report every
  browser whose minimum increased or decreased, with the responsible features and locations.
- **FR-008**: The comparison MUST be available as Markdown (suitable for a pull request comment) and
  as JSON, and MUST produce no comment when nothing changed. The command-line tool MUST NOT require
  or handle source-hosting credentials.
- **FR-008a**: The project MUST provide an official GitHub Action that runs the comparison on pull
  requests and posts, updates, or removes a single comment with the result.
- **FR-009**: The system MUST optionally compare the minimums against declared browser targets and
  exit with a failure status when any target is not met.
- **FR-010**: Users MUST be able to suppress individual findings or whole features, with a required
  reason, both in configuration and inline in code; suppressions MUST appear in the report.
- **FR-011**: The system MUST analyze either source files or build output, and the report MUST state
  which one it analyzed.
- **FR-012**: When source maps are available, the system MUST report original source locations and
  attribute dependency code to its package. When a build file has no source map, or its map cannot be
  found or is invalid, the file MUST still be analyzed: its findings are reported at their
  build-output location with origin "unknown", and the report MUST warn, naming the file and the
  reason (no map, map not found, invalid map). The origin MUST never be guessed.
  A dependency is identified by its package name (including scope), taken from the
  `node_modules/...` path of the mapped source, plus its version when the installed package's
  `package.json` can be read; otherwise by name alone.
- **FR-013**: The system MUST recognize features covered by included polyfills and exclude them from
  the minimums by default while still listing them. A feature is polyfilled when either (a) a known
  polyfill package (core-js, es-shims and similar) included in the analyzed code provides it,
  recognized through source maps or module paths, or (b) the analyzed code contains a pattern that
  installs the feature when missing (`if (!X) X = …`, `Object.defineProperty(proto, 'name', …)`).
  The report MUST name which of the two recognized it. A polyfill found in any analyzed file covers
  that feature across the whole analysis (polyfills modify globals), and the report MUST name the
  file and location where the polyfill was found. Features used only behind a feature-detection
  check MUST NOT raise the minimums and MUST be listed as "guarded" with their location.
- **FR-014**: The system MUST generate a compatibility manifest from the computed minimums, and the
  manifest format MUST be documented as a standalone, versioned specification.
- **FR-015**: The system MUST read compatibility manifests published by dependencies and merge them
  into the project's minimums, attributed to the dependency.
- **FR-016**: The system MUST produce a human-readable report and a machine-readable report with a
  documented, versioned schema. The report and manifest schemas MUST be able to include CSS and
  HTML features in a later version without breaking changes.
- **FR-017**: The system MUST report the share of users covered by the computed minimums, from global
  usage data by default or from user-provided statistics, and support "what if" recomputation with
  chosen features excluded.
- **FR-018**: The system MUST export the minimums as a browser target list, a Baseline label, and a badge.
- **FR-019**: The system MUST run offline and produce identical output for identical input,
  configuration, and dataset versions.
- **FR-020**: Every capability MUST be usable from the command line and from a programmatic API.

### Key Entities

- **Feature**: a language or platform capability (e.g. `Array.prototype.toSorted`) identified by its
  entry in the compatibility dataset; has per-browser minimum versions and a Baseline status.
- **Finding**: one use of a feature in the analyzed code; has a location, a confidence level, an
  origin (project code, a named dependency with its version when known, or "unknown" for unmapped
  build output), and flags for guarded, polyfilled, or suppressed.
- **Browser Minimum**: for one browser, the minimum supported version plus the limiting feature(s)
  and their findings.
- **Compatibility Report**: the set of browser minimums for one analysis, with what was analyzed
  (source or output), coverage figures, suppressions, skipped files, and dataset versions.
- **Report Comparison**: the per-browser differences between two reports, with the findings that
  explain each difference.
- **Target Set**: the browsers and versions a project has promised to support (optional).
- **Compatibility Manifest**: a publishable summary of a package's browser minimums, limiting
  features, and the dataset versions they were computed with.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: On the reference fixture reproducing the original incident (`toSorted`), a developer
  who has never used the tool can identify the minimum Safari version and the responsible line in
  under 2 minutes from installation.
- **SC-002**: On a curated benchmark of at least 100 feature fixtures, every "certain" finding is
  correct (zero false positives among "certain"), and at least 95% of feature uses are detected.
- **SC-003**: The minimum versions reported on the benchmark match the compatibility dataset for
  100% of features covered.
- **SC-004**: A project of 5,000 source files, or a 10 MB build output, is analyzed in under
  60 seconds on a typical developer laptop.
- **SC-005**: On a benchmark of pull requests, 100% of changes that raise a minimum are reported with
  the correct feature and location, and 0% of changes that do not raise a minimum produce a comment.
- **SC-006**: The tool adds no more than one feature detector that duplicates an existing,
  maintained open-source detector without a documented reason (reuse over reinvention).
- **SC-007**: Within six months of the first release, at least one open-source library publishes a
  compatibility manifest, and it is consumed by an application analysis.

## Assumptions

- Feature detection and the mapping from code to compatibility-dataset entries reuse existing,
  maintained open-source work wherever licensing and quality allow; this project's own contribution
  is computing and explaining the minimums, comparing them across revisions, and the manifest.
- This project is not a linter and does not replace eslint-plugin-compat or similar tools; editor
  and per-keystroke feedback are out of scope. The two are complementary: this tool can tell a team
  what targets to declare, and linters can then enforce them.
- First release covers JavaScript and TypeScript (including JSX/TSX). CSS and HTML features are a
  follow-up specification; the report and manifest are designed so they can be added later.
- The default browser list is the set of major browsers listed in User Story 1; discontinued browsers
  are opt-in.
- "Supported" means fully supported without flags or prefixes; partial support is reported but
  always treated as unsupported (see Clarifications).
- Declared targets are optional. When target checking is enabled without declared targets, the
  browserslist "defaults" query is used and the tool says so explicitly.
- Global usage statistics come from the same public source browserslist uses; their date is shown.
- Compatibility data comes from MDN browser-compat-data and the web-features (Baseline) project, per
  the constitution.
- Pull request integration is delivered first for GitHub, as an official GitHub Action; the comparison
  itself is platform-agnostic, so other CI systems can post its Markdown output themselves.
- The original incident's method is `Array.prototype.toSorted` (ES2023). JavaScript has no built-in
  `sortBy`; if the app used a different method, the fixture will be adjusted.
- Node.js-only and server-side code is out of scope; the tool targets code that runs in browsers.
