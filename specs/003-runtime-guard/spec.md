# Feature Specification: Runtime Guard

**Feature Branch**: `feat/runtime-guard`

**Created**: 2026-12-11

**Status**: Draft

**Input**: User description: "Runtime guard (VISION.md idea 4): fail gracefully instead of blank pages. Provide a typed, dependency-free library entry `browser-requirements/browser` with `checkBrowser(requirements)` returning `{ supported, missing, needs }`, written to run in old browsers. Only the data is generated: `browser-requirements.json` (per-browser minimums and limiting features), imported as JSON so TypeScript projects need no generated code. Kept current like the manifest: a new option and CLI command write the JSON (`write`, locally, committed) or fail when it is out of date (`check`, in CI). Two cases: inside the app, for browsers that load it but miss a feature, the team's own component; before the app, for browsers that cannot parse the bundle, a ready-made ES5 script served from `public/`, never imported, that reveals elements marked `data-browser-unsupported` and sets `browser-supported` / `browser-unsupported` classes on `<html>`, with optional slots like `data-browser-needs=\"safari\"` filled with the version. The tool never injects anything into the app or the build (integration policy FR-002a in spec 002). Open questions to resolve: what to check (feature detection for limiting features, user agent against minimums, or both — current preference both), and whether the ready-made script ships a default message or only reveals the team's markup. Optionally the guard can report how often it fires."

## Context

Specs 001 and 002 tell the team, at development time, which browsers their code needs and why. Users
on older browsers still get a blank or broken page: the bundle fails to parse, or a missing built-in
throws halfway through start-up, and nothing explains what happened.

This feature lets the team show their own "your browser is too old" message instead, using the
minimums and limiting features the tool already computes. It follows the integration policy of spec
002 (FR-002a): the tool never puts anything into the app or the build. It provides a check and the
data the check needs; the team decides where the check runs and what users see.

There are two situations, and each needs a different place for the check:

- **The browser cannot run the bundle at all** (it fails to parse modern syntax). Nothing in the
  bundle runs, so the check must run *before* the app, from a small separate script written in the
  oldest syntax.
- **The browser runs the bundle but lacks a feature** (a built-in or Web API). The app starts, so the
  check can run *inside* it and the team can show their own component.

## Clarifications

### Session 2026-12-11

- Q: What does the check decide on: feature detection, the browser's identification against the minimums, or both? → A: Both; unsupported if either says so, and the result says which decided (FR-006).
- Q: Does the pre-app script show a default message when the page has no marked elements? → A: No; it only sets the page-root marker, and the team's markup is the only thing shown (FR-012).

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Check the browser from inside the app (Priority: P1)

A developer generates the requirements data file once, commits it, and imports it together with a
small check from the package. At start-up the app asks whether the current browser meets the
requirements. If it does not, the app shows the team's own component, which can say which browser
version is needed and which features are missing, instead of crashing later.

**Why this priority**: it is the smallest slice that turns a broken page into a clear message, and it
works in every app that loads at all. It needs no markup conventions and no static files.

**Independent Test**: in a fixture app whose minimums are Chrome 110 / Safari 16 limited by
`toSorted`, call the check with the generated data in a browser environment where `toSorted` is
missing, and confirm it returns "not supported", names `toSorted` as missing and says Safari 16 is
needed; in an environment where it is present, confirm it returns "supported".

**Acceptance Scenarios**:

1. **Given** the generated data file and a current browser that meets every minimum, **When** the app
   runs the check, **Then** it reports the browser as supported, with nothing missing.
2. **Given** a browser that lacks a limiting feature, **When** the app runs the check, **Then** it
   reports the browser as unsupported, lists the missing features by their dataset identifier, and
   gives the minimum version of the current browser.
3. **Given** a TypeScript project, **When** the developer imports the check and the data file,
   **Then** both are fully typed and no generated code is needed.
4. **Given** the check is added to an app, **When** the project is analysed again, **Then** the
   reported minimums do not rise because of the check itself.

---

### User Story 2 - Keep the requirements data current (Priority: P2)

The team keeps the data file up to date the same way as the compatibility manifest: a command (and an
option in the build integrations) writes it locally, and the same command in check mode fails CI when
the committed file no longer matches what the code needs, saying what differs.

**Why this priority**: a stale data file is worse than none: the guard would let through browsers the
app no longer runs on, or block browsers it does. Story 1 is usable with a one-off file; this story
makes it trustworthy over time.

**Independent Test**: write the data file for a fixture, add a newer feature to the fixture, run the
check mode and confirm it fails and names the browser whose minimum changed and the new limiting
feature; run write mode and confirm check mode then passes.

**Acceptance Scenarios**:

1. **Given** a project, **When** the developer runs the write mode, **Then** the data file is written
   with the per-browser minimums, the features that limit them and the dataset versions used.
2. **Given** a committed data file that matches the code, **When** CI runs the check mode, **Then** it
   succeeds with exit code 0.
3. **Given** a committed data file that is missing or out of date, **When** CI runs the check mode,
   **Then** it fails with exit code 1 and prints each difference (browser, old and new minimum,
   limiting feature).
4. **Given** a build integration from spec 002 configured to write or check the data file, **When** a
   production build completes, **Then** the result equals the CLI's on the same build output.
5. **Given** the same code, configuration and dataset versions, **When** the file is written twice,
   **Then** the two files are byte-identical.

---

### User Story 3 - Show a message when the app cannot even start (Priority: P3)

For browsers too old to parse the bundle, the team serves a ready-made script from their static files
and references it in the page before the app's own scripts. The team writes the message in their page,
hidden and marked as "shown when unsupported". When the browser does not meet the requirements, the
script reveals that markup, fills in placeholders with the needed version, and marks the page as
unsupported so the team's CSS can react; when it does, it marks the page as supported and does
nothing else.

**Why this priority**: it covers the worst case (a blank page), but it needs more setup (a static file
and markup) and it depends on the data from story 2.

**Independent Test**: serve a fixture page with the script and a hidden unsupported message in a
browser older than the minimums (or a simulated one), and confirm the message becomes visible with
the needed version filled in and the page carries the unsupported marker; in a current browser,
confirm the message stays hidden and the page carries the supported marker.

**Acceptance Scenarios**:

1. **Given** a page with the script and markup marked as shown when unsupported, **When** a browser
   below the minimums loads it, **Then** the markup is revealed and the page root is marked
   unsupported.
2. **Given** a placeholder that asks for a browser's needed version, **When** the message is revealed,
   **Then** the placeholder shows that browser's minimum version.
3. **Given** a browser that meets the requirements, **When** it loads the page, **Then** nothing is
   revealed and the page root is marked supported.
4. **Given** the oldest browsers in common use that still run scripts, **When** they load the script,
   **Then** it parses and runs without errors.
5. **Given** the team's page, **When** the script runs, **Then** it changes nothing except the
   visibility of the marked elements, their placeholders and the markers on the page root.

---

### User Story 4 - Know how often the guard fires (Priority: P4)

The team can be told, through a function they provide, each time the guard decides a browser is
unsupported, with the browser, its version and what was missing, so they can send it to their own
analytics and see the real cost of their requirements.

**Why this priority**: useful for decisions (VISION idea 5) but not needed to avoid blank pages.

**Independent Test**: register a callback, run the check in an unsupported environment and confirm the
callback receives the result once; run it in a supported environment and confirm it is not called.

**Acceptance Scenarios**:

1. **Given** a callback provided by the team, **When** a browser is found unsupported, **Then** the
   callback receives the browser, version and missing features.
2. **Given** no callback, **When** the guard runs, **Then** nothing is sent anywhere.

### Edge Cases

- **Unknown browser** (not in the data, e.g. a browser the team did not list): treated as supported;
  the result says the browser was not recognized, so the team can decide otherwise. The guard never
  blocks a browser it cannot identify.
- **Spoofed or reduced browser identification**: the identification check may wrongly block or let
  through a browser; the result names the method that decided (FR-006), and inside the app feature
  detection still catches a missing built-in.
- **Feature present but broken or partial** (the dataset records partial support): checked against the
  version where support is complete, as the report does.
- **Syntax features** (e.g. a newer operator) cannot be tested safely from inside a running app; if
  the app is running, its syntax already parsed. Inside the app, only built-ins and APIs are tested.
- **Polyfilled features**: when the report counts a feature as polyfilled, the guard does not require
  it, consistent with the `includePolyfilled` setting.
- **Suppressed findings** do not appear in the data and are never required.
- **Data file and installed package from different versions**: the check refuses to run on a data
  format it does not understand and reports it, rather than guessing.
- **Scripts disabled**: neither part can run; the team's `<noscript>` content is the fallback, which
  the docs point out.
- **Several pages or apps in one repository**: the data file path is configurable, so each app can
  keep its own.

## Requirements *(mandatory)*

### Functional Requirements

**Data file**

- **FR-001**: The tool MUST produce a requirements data file containing, for each configured browser,
  the minimum version, the features that set it (dataset identifiers) and whether each is syntax or a
  built-in/API, plus the dataset versions and a format version.
- **FR-002**: The data file MUST be derived from the same analysis as the report (configuration,
  ignores, suppressions, polyfill setting, inherited manifests), so its minimums always equal the
  report's for the same input.
- **FR-003**: A CLI command MUST write the data file (write mode) or verify it (check mode: exit 1 and
  list the differences when missing or out of date, exit 0 when current), with the same analyse
  options as `manifest`. Its output MUST be deterministic.
- **FR-004**: The build integrations of spec 002 MUST offer an option to write or check the data file
  after a production build, with the same result as the CLI on that build's output. The option MUST
  only affect browser-requirements' own behaviour (FR-002a).

**In-app check**

- **FR-005**: The package MUST provide a browser-side check, importable on its own, that takes the
  data file's contents and returns whether the current browser is supported, which features are
  missing and the minimum version needed for the current browser.
- **FR-006**: The check MUST use both methods: feature detection of the limiting built-ins and APIs,
  and the browser's identified name and version against the minimums. The browser is unsupported when
  either method says so, and the result MUST say which method (or both) decided, so a false positive
  from a spoofed or reduced identification can be told apart from a missing feature.
- **FR-007**: The browser-side check MUST have no runtime dependencies, MUST be typed for TypeScript
  users, and MUST NOT itself raise the project's reported minimums.
- **FR-008**: The check MUST NOT modify the page, the global environment or network state; it only
  returns a result (and calls the team's callback, FR-013).

**Pre-app script**

- **FR-009**: The package MUST ship a ready-made script, written so that it parses and runs in the
  oldest browsers that still run scripts, for the team to serve from their static files and reference
  before their app.
- **FR-010**: The script MUST get the current requirements without the team copying version numbers by
  hand, and MUST stay current through the write/check flow of FR-003.
- **FR-011**: When the browser is unsupported, the script MUST reveal elements the team marked as
  shown-when-unsupported, fill placeholders that name a browser with that browser's minimum version,
  and mark the page root as unsupported; otherwise it MUST mark the page root as supported. It MUST
  change nothing else.
- **FR-012**: The script MUST NOT ship or show a message of its own. When the page has no marked
  elements, it only sets the page-root marker; everything users see is the team's markup.

**Reporting and policy**

- **FR-013**: The team MUST be able to pass a callback that receives each unsupported result; without
  one, the guard MUST send nothing anywhere.
- **FR-014**: Nothing in this feature may be added to the app, its pages or its build output by the
  tool. Using the check and the script is always an explicit step by the team (FR-002a of spec 002).
- **FR-015**: Documentation MUST cover both cases with copyable examples for a plain HTML page and for
  at least one framework app, and MUST explain the limits (scripts disabled, unrecognized browsers,
  syntax only detectable before the app).

### Key Entities

- **Requirements data file**: per-browser minimum, limiting features (identifier and kind: syntax or
  built-in/API), dataset versions, format version. Generated, committed, compared in CI.
- **Check result**: supported or not, missing features, the current browser as identified (or
  "unrecognized"), the minimum needed for it, and how the decision was made.
- **Unsupported markup**: elements in the team's page marked to be revealed when unsupported, with
  optional placeholders naming a browser whose minimum version fills them.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: A developer adds the in-app check to an existing app in under 10 minutes following the
  docs, with no generated code to maintain.
- **SC-002**: For every fixture in the test suite, the data file's minimums equal the report's
  minimums for the same input (100% agreement).
- **SC-003**: In a browser below the minimums that cannot parse the app's bundle, the user sees the
  team's message instead of a blank page in 100% of the tested cases.
- **SC-004**: The pre-app script runs without errors in every browser of the oldest tested set. Its code
  adds no more than 2 KB (compressed) to the page; the embedded data, which grows with the number of
  limiting features, adds under 0.5 KB for a typical app.
- **SC-005**: Adding the in-app check to a fixture app leaves its reported minimums unchanged.
- **SC-006**: A data file out of date with the code is detected by CI in 100% of the tested cases, with
  the browser and feature that changed.

## Assumptions

- The data file reuses the manifest's vocabulary (browser and feature identifiers from MDN
  browser-compat-data, the same `minimum` / `limitedBy` meaning), so the two never disagree.
- The data file describes the analysed code including bundled dependencies (output analysis when
  available), unlike the manifest, which describes only a library's own code.
- Default data file path is `browser-requirements.json` next to the configuration, configurable for
  monorepos; the CLI command is a new subcommand alongside `manifest` (name settled in the plan).
- "Oldest browsers that still run scripts" means at least ES5-era engines; the exact tested set is
  settled in the plan.
- Unrecognized browsers are treated as supported, to avoid locking out users of browsers nobody
  listed.
- Sending usage data is out of scope: the tool only calls the team's callback.
- The editor hover, polyfill suggestions (VISION idea 3) and audience-based coverage (idea 5) are out of
  scope.
