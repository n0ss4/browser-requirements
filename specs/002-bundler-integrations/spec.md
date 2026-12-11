# Feature Specification: Build Tool Integrations

**Feature Branch**: `feat/bundler-integrations`

**Created**: 2026-12-06

**Status**: Draft

**Input**: User description: "Framework and bundler integrations (docs/VISION.md section 2). The best place for the check is the build, where the final code exists. Bundler plugins (Vite / Rollup, webpack, esbuild, Rspack) analyze the output chunk-by-chunk after transforms, using the bundler's source maps, and print the minimum browser requirements at the end of every production build, reusing the existing analysis engine, report model, configuration, suppressions, inherited manifests and target checking (optionally failing the build when declared targets are exceeded). Framework CLIs (Next.js, Nuxt, SvelteKit, Astro, Angular) can show the minimums in the build summary alongside bundle sizes, e.g. \"✓ Compiled · runs on Safari 16+ (Baseline 2023)\", ideally through the bundler plugins rather than one integration per framework. Dev overlay: in development, warn the first time a feature newer than the declared targets is used, with the browsers it breaks. Editor hover is out of scope."

## Context

Spec 001 delivered the analysis: per-browser minimums with their cause, for source or build output,
with source maps, dependency attribution, polyfills, suppressions, target checks and inherited
manifests. Today a team gets that answer by running a separate command after the build
(`browser-requirements analyze dist --kind output`). In practice that step is forgotten, run against
a stale `dist/`, or run without source maps, and the answer arrives after the moment it was useful.

The build is where the final code exists: transforms are applied, dependencies are bundled, and the
build tool already knows every chunk it emits and its source map. This feature brings the existing
analysis *into* the build, so every production build ends with the minimum browsers it produced, and
development warns as soon as code exceeds the team's targets.

This feature adds no new analysis. It reuses the engine, report, configuration, suppressions,
inherited manifests and target checks from spec 001 unchanged, and only changes *where and when*
they run and how the result is shown.

## Clarifications

### Session 2026-12-06

- Q: Next.js builds with its own bundler by default, which does not accept webpack or Vite plugins. How is Next.js covered? → A: A Next.js-specific adapter that analyses the client output (`.next/static`) right after `next build` and prints the same summary (FR-016).
- Q: Where do development warnings appear? → A: In the development server's terminal and in the browser console; never in the on-page error overlay (FR-019). **Superseded 2026-12-07**: terminal only, since putting them in the browser console means changing the served code (see the policy below).

## User Scenarios & Testing *(mandatory)*

### User Story 1 - See the minimum browsers at the end of every production build (Priority: P1)

A developer adds the integration to their build configuration once. From then on, every production
build ends with a short summary of the minimum browser versions the build produces, the feature that
limits each one and where it comes from (their own file and line, or the dependency responsible),
next to the output the build already prints. No separate command, no separate source-map setup.

**Why this priority**: this is the core of the feature and delivers value alone: the answer appears
every time, for the code that actually ships, without anyone remembering to ask for it.

**Independent Test**: build a fixture app whose newest feature is `toSorted`, with the integration
added and no other configuration, and confirm the build output ends with Chrome 110, Firefox 115,
Safari 16 limited by `toSorted` at the original source file and line; confirm the result equals what
`analyze --kind output` reports on the same build.

**Acceptance Scenarios**:

1. **Given** an app built with the integration and no configuration, **When** a production build
   completes, **Then** the build output ends with the per-browser minimums, the limiting feature and
   its original source location, and the dataset version.
2. **Given** the newest feature comes from a dependency, **When** the build completes, **Then** the
   summary names the dependency and its version as the origin, as the CLI does.
3. **Given** the project's existing configuration file (browsers, ignores, suppressions, polyfill
   settings, manifest inheritance), **When** the build runs, **Then** the integration applies it
   exactly as the CLI would, with no duplicate configuration needed.
4. **Given** the build is configured not to emit source maps, **When** the build runs, **Then**
   findings are still mapped to original sources, and no extra map files are added to the build output.
5. **Given** a build that produces several chunks, **When** the summary is shown, **Then** the
   minimums cover all chunks together, and the detailed view can tell which chunk each finding is in.
6. **Given** the integration is configured to write the report, **When** the build completes,
   **Then** the full JSON report (the same schema as the CLI's) is written to the configured path, so
   CI can keep it or compare it.

---

### User Story 2 - Fail the build when it exceeds the declared targets (Priority: P2)

A team that declares browser targets turns on the gate in the integration. When a build produces code
that needs a newer browser than the targets allow, the build fails with the feature, the broken
target and the location, the same explanation `check` gives. Accepted findings are suppressed with a
reason and no longer fail the build.

**Why this priority**: turns the information from story 1 into a guarantee at the earliest point in
CI, without a separate job. It depends on story 1's analysis being in the build.

**Independent Test**: with targets "safari >= 15.4" and the gate on, build the `toSorted` fixture and
confirm the build fails naming `toSorted`, Safari 15.4 → 16 and the location; suppress the finding
with a reason and confirm the build passes and the summary lists the suppression.

**Acceptance Scenarios**:

1. **Given** targets that include Safari 15.4 and the gate on, **When** the build produces code that
   needs Safari 16, **Then** the build fails with a non-success status and names the feature, the
   broken target and the location.
2. **Given** the same project with the gate off (the default), **When** the build runs, **Then** the
   build succeeds and the exceeded target is shown as a warning in the summary.
3. **Given** targets are not set in the integration, **When** the gate is on, **Then** targets are
   resolved the same way `check` resolves them (configuration, then the project's browserslist, then
   `defaults`), and the summary says where they came from.
4. **Given** a finding suppressed with a reason, **When** the build runs with the gate on, **Then** it
   does not fail the build and the summary counts it as suppressed.

---

### User Story 3 - Get the summary in framework builds (Priority: P3)

A developer using a framework (Next.js, Nuxt, SvelteKit, Astro, Angular, Remix/React Router) adds the
integration through the framework's normal configuration, and the framework's production build ends
with the minimum browsers, on one line next to the framework's own build summary, for example
"✓ Runs on Chrome 110+, Firefox 115+, Safari 16+ (Baseline 2023 · limited by `toSorted`)". Only the
code that runs in the browser is analysed; server bundles produced by the same build are left out.

**Why this priority**: most teams build through a framework rather than calling a bundler directly.
Reaching them through the bundler integrations, rather than one integration per framework, keeps the
surface small, but each framework needs its client output identified and a documented setup.

**Independent Test**: for each supported framework, build a minimal fixture app containing
`toSorted` in client code and a newer feature only in server code; confirm the build summary reports
Safari 16 limited by `toSorted`, and that the server-only feature does not appear.

**Acceptance Scenarios**:

1. **Given** a supported framework app with the integration added as documented, **When** its
   production build runs, **Then** the summary line appears in the build output.
2. **Given** a framework build that produces both client and server bundles, **When** the build runs,
   **Then** only client bundles are analysed, and the report says which outputs were analysed.
3. **Given** a framework whose build tool cannot host the integration, **When** the developer follows
   its documented setup, **Then** the same summary is produced from the framework's client output
   right after its build, without extra configuration beyond that setup.

---

### User Story 4 - Warn in development when code exceeds the targets (Priority: P4)

While the development server runs, the first time code is loaded that uses a feature newer than the
declared targets, the developer gets a warning naming the feature, the browsers and versions it
breaks, and the file and line. Each feature is reported once per session, not on every reload.
Development is never blocked.

**Why this priority**: moves the feedback from "after the build" to "while writing the code", which is
the cheapest moment to choose another approach. It is less precise than the build (development code
is not transpiled or bundled the same way), so it complements stories 1 and 2 rather than replacing them.

**Independent Test**: start the development server for a fixture app with targets "safari >= 15.4",
add a `toSorted` call to a loaded module and confirm one warning names `toSorted`, Safari 15.4 (needs
16) and the file and line; save the file again and confirm no second warning.

**Acceptance Scenarios**:

1. **Given** targets "safari >= 15.4" and a running development server, **When** a module using
   `toSorted` is loaded, **Then** one warning names the feature, the broken targets with the version
   each needs, and the source location.
2. **Given** that warning was already shown, **When** the same or another module using `toSorted` is
   loaded again in the same session, **Then** no new warning is shown for it.
3. **Given** a feature that is within the targets, guarded by feature detection, polyfilled or
   suppressed, **When** the module is loaded, **Then** no warning is shown.
4. **Given** development warnings are enabled, **When** the dev server runs, **Then** module loading
   is not blocked and the warning never stops the page from rendering.

---

### Edge Cases

- **Build fails for another reason**: no summary is printed and the integration adds no error of its own.
- **Watch mode / rebuilds**: each completed production rebuild prints a fresh summary; development
  warnings stay once-per-feature for the whole session.
- **Several build passes in one run** (client + server, SSR, multiple environments or targets): only
  browser-facing outputs are analysed, and the summary is printed once per run, not once per pass.
- **Library builds** (a package built with the bundler, not an app): the summary is shown the same
  way; the integration can also write the package's compatibility manifest, equivalent to
  `manifest --write`.
- **Non-JavaScript assets** (CSS, images, HTML, WebAssembly): ignored, as the CLI ignores them;
  scripts inlined in emitted HTML are not analysed in this version.
- **Chunks the build does not write** (in-memory builds, test runners): analysed from memory when the
  build tool exposes them; otherwise the integration says it had nothing to analyse.
- **Dependency manifests**: inherited exactly as in the CLI; a dependency's invalid manifest is a
  warning, not a build failure.
- **Very large builds**: the analysis must not make the build noticeably slower (see SC-003); when it
  exceeds its time budget the integration warns rather than failing silently.
- **Integration error** (a bug or an unreadable file): the build still succeeds with a warning unless
  the gate is on, in which case the build fails and says the check could not run, never reporting a
  pass it did not verify.
- **No targets declared and development warnings enabled**: warnings use the same default targets as
  `check` and say so once at startup.

## Requirements *(mandatory)*

### Functional Requirements

**Build integration**

- **FR-001**: The project MUST provide integrations that run the existing build-output analysis at the
  end of a production build for Vite, Rollup, webpack, Rspack and esbuild.
- **FR-002**: The integrations MUST analyse the code the build emits, after all transforms, using the
  build's own source maps when it produces them. When the build emits none, they MUST analyse without
  maps (build locations, origin `unknown`) and say what is lost; they MUST NOT turn maps on.
  *(Changed 2026-12-07: it first required original locations without the build's maps, which meant
  generating maps inside the build.)*
- **FR-002a** (policy, 2026-12-07): The integrations MUST NOT change the build tool's configuration, its
  output or the code it serves, nor drive the build. Their options MUST only change browser-requirements'
  own behaviour (browsers, targets, reports, gate, manifest). Anything the analysis can use from the build
  (source maps, esbuild's `metafile`) is the project's to turn on; without it the integration analyses what
  it can and says what is missing.
- **FR-003**: Results MUST be identical to `analyze --kind output` on the same emitted code and maps
  with the same configuration: same minimums, limiting features, locations, origins, confidence,
  guarded, polyfilled and suppressed findings, and dataset versions.
- **FR-004**: The integrations MUST read the project's existing configuration file, and MUST accept
  the same options inline, with inline options taking precedence; option names and meaning MUST match
  the configuration file and the library API.
- **FR-005**: The integrations MUST apply inline and configured suppressions, polyfill detection and
  manifest inheritance exactly as the CLI does.
- **FR-006**: At the end of each production build the integrations MUST print a concise summary to
  the build's output: per-browser minimums, limiting feature and location, Baseline status, counts of
  guarded, suppressed and polyfilled findings, and the dataset version. A one-line form MUST be
  available for build tools and frameworks that show a compact summary.
- **FR-007**: The integrations MUST be able to write the full report in the CLI's JSON schema, and its
  text or Markdown form, to a configured path.
- **FR-008**: The integrations MUST say which outputs were analysed and which were skipped and why
  (non-JavaScript, server-only, excluded by configuration).
- **FR-009**: Library builds MUST be able to write or check the compatibility manifest from the
  build, with the same result as `manifest --write` / `--check`.
- **FR-010**: The integrations MUST be silent in development builds unless development warnings
  (FR-017) are enabled, and MUST be possible to turn off entirely (for example by an option or an
  environment variable) without removing them from the configuration.

**Target gate**

- **FR-011**: The integrations MUST offer an opt-in gate that fails the build when any minimum exceeds
  the targets, with the same explanation as `check`: feature, broken target, required version, location.
- **FR-012**: Targets MUST be resolved as `check` resolves them, and the summary MUST say where they
  came from. With the gate off, exceeded targets MUST still be shown as warnings.
- **FR-013**: When the gate is on and the analysis cannot complete, the build MUST fail with a message
  saying the check did not run; it MUST NOT report a pass it did not verify.

**Frameworks**

- **FR-014**: The project MUST document a setup, tested against a fixture app, for Next.js, Nuxt,
  SvelteKit, Astro, Angular and React Router, preferring the bundler integrations over
  framework-specific code.
- **FR-015**: In framework builds, only browser-facing outputs MUST be analysed; server, edge and
  prerender outputs MUST be excluded, and the report MUST list what was analysed.
- **FR-016**: Where a framework's build tool cannot host a bundler integration, the project MUST
  provide a way to produce the same summary from that framework's client output immediately after its
  build. For Next.js, whose default bundler does not accept these integrations, this MUST be a
  Next.js adapter that analyses its client output (`.next/static`) right after `next build` and prints
  the same summary, honouring the gate.

**Development warnings**

- **FR-017**: The integrations for build tools with a development server MUST offer opt-in warnings
  when a loaded module uses a feature that exceeds the targets, naming the feature, each broken
  target with the version it needs, and the original location.
- **FR-018**: Each feature MUST be warned about at most once per development session; guarded,
  polyfilled, suppressed and within-target features MUST NOT be warned about; probable findings MUST
  be labeled as probable.
- **FR-019**: Development warnings MUST NOT block module loading or page rendering, and MUST NOT fail
  the development server. Warnings MUST appear in the development server's terminal; they MUST NOT
  use the build tool's on-page error overlay and MUST NOT change the served code (FR-002a).

**General**

- **FR-020**: Every integration MUST be usable from the build tool's configuration file and typed for
  TypeScript configuration files, and MUST be available programmatically, in line with the
  constitution's tool-first principle.
- **FR-021**: The integrations MUST run offline and be deterministic, as the CLI is.
- **FR-022**: Editor hover and per-keystroke feedback are out of scope (spec 001); existing linters
  cover them.

### Key Entities

- **Build integration**: the piece added to a build tool's configuration. Holds the same options as
  the configuration file plus integration options (summary format, report output path, gate, development
  warnings). Produces a report per build run.
- **Emitted chunk**: a JavaScript file the build produces, with its source map and whether it is
  browser-facing. The unit the integration analyses; the report records which chunk each finding is in.
- **Build summary**: the human-readable result printed at the end of a build, in full or one-line form.
- **Development warning**: a one-time notice for a feature that exceeds the targets: feature, broken
  targets with required versions, location, confidence.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: A developer can go from no integration to seeing the minimums at the end of a production
  build by adding one dependency and one line of build configuration, in under 5 minutes, for each
  supported build tool.
- **SC-002**: On the shared fixture apps, the minimums, limiting features and locations reported at the
  end of the build match `analyze --kind output` on the same build in 100% of cases.
- **SC-003**: The integration adds no more than 10% (or 3 seconds, whichever is greater) to the
  production build time of the fixture apps and of one real-world app of at least 5 MB of emitted JavaScript.
- **SC-004**: For each supported framework, the fixture app's build shows the summary with only client
  code analysed: 0 server-only features appear in the result.
- **SC-005**: In development, a feature that exceeds the targets produces exactly one warning per
  session, within 2 seconds of the module being loaded, and 0 warnings for within-target, guarded,
  polyfilled or suppressed features.
- **SC-006**: With the gate on, 100% of builds that exceed a target fail with the feature and location,
  and 0% of builds within their targets fail because of the integration.

## Assumptions

- Production builds are the source of truth (constitution principle II). Development warnings analyse
  code before bundling and before the production transforms, so they are an early hint, may differ from
  the build's result, and say so.
- The integrations reuse the analysis engine, report schema, configuration file, suppressions,
  manifest inheritance and target resolution from spec 001 without changing their behaviour; any
  difference from the CLI is a defect (FR-003).
- The gate is off by default: the integration informs before it enforces, as the CLI's `analyze` does.
- Integrations ship as part of the existing package, so their version always matches the engine's;
  how they are exposed (entry points, names) is a planning decision.
- Supported build-tool versions are the currently maintained major versions at release time; older
  majors are not targeted.
- Rollup-compatible plugin hosts other than Vite and Rollup (for example Rolldown) are expected to work
  through the Rollup integration but are only supported if covered by a fixture.
- Parcel is out of scope for the bundler integrations and remains covered by the existing CLI step on the
  build output. Next.js with its default bundler is covered by the adapter in FR-016.
- CSS and HTML analysis are not part of this feature (VISION section 7); scripts inlined in HTML are
  not analysed.
