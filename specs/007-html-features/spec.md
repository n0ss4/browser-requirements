# Feature Specification: HTML Features

**Feature Branch**: `feat/html-features`

**Created**: 2026-12-11

**Status**: Draft

**Input**: User description: "Beyond JavaScript (VISION.md idea 7), the HTML half: apply the same model (feature → per-browser minimum → limiting feature → location) to HTML (`<dialog>`, `popover`). MDN browser-compat-data and web-features already cover it."

## Context

Spec 006 brought stylesheets into the report. Pages use new HTML just as often: `<dialog>`, `popover`,
`inert`, `<search>`, `<input type="date">`, `loading="lazy"`, import maps. Like CSS, unsupported HTML
degrades instead of throwing: the browser ignores an unknown element or attribute and the page still loads,
without what it adds.

## Clarifications

### Session 2026-12-11

Decided without asking, from the request, spec 006 and the project's principles (the user asked to continue
with what was left; any of these can be revisited):

- Q: Do HTML features count toward the minimums? → A: Not by default, as CSS: their own minimums
  ("markup needs …"), an option `html` (`report`, `count`, `off`).
- Q: What about `<script>` and `<style>` inside a page? → A: Analysed as JavaScript and CSS at their
  positions in the page. Inline scripts are code: they count like any JavaScript file.
- Q: Framework templates (JSX, Vue, Svelte) and server templates? → A: Out of scope; their built HTML is
  analysed.
- Q: The markup line on every page says "needs Chrome 1 (limited by `<html>`)"? → A: The text line is
  shown only when the markup needs more than the code for some browser; the JSON always has `markup`.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - See what the pages need (Priority: P1)

A team runs `analyze` on a folder with `.html` files and sees which browser versions support the pages'
elements and attributes, which feature sets each, and where.

**Independent Test**: analyse a fixture page with `<dialog closedby>`, `popover="hint"`, `inert`,
`<input type="date">`; the markup line names the versions and the limiting features.

**Acceptance Scenarios**:

1. **Given** a page with `<div popover="hint">`, **When** the user runs `analyze`, **Then** the markup line
   names `popover="hint"`, and `--details` lists each finding at its line and column, marked not counted.
2. **Given** an inline `<script type="module">` using `toSorted`, **Then** the code minimums name it at its
   line and column in the page.
3. **Given** `--format json`, **Then** the report lists the HTML findings and the `markup` minimums, and
   `browsers` is unchanged by the markup.

### User Story 2 - Count markup as requirements (Priority: P2)

**Acceptance Scenarios**:

1. **Given** `--html count` and targets below a page's needs, **Then** `check` fails, names the feature,
   its location and a fix: a polyfill import where one applies itself, otherwise accept or raise the target.
2. **Given** `--html off`, **Then** pages are not analysed, inline scripts and styles included.

### User Story 3 - Suppressions (Priority: P2)

1. **Given** `<!-- browser-requirements-ignore <feature> -- <reason> -->` on the line before, or a config
   suppression with an `html.*` id, **Then** the finding is suppressed with its reason.

### User Story 4 - What ships (Priority: P3)

1. **Given** `analyze dist --kind output` or a bundler plugin on a build that emits `index.html`, **Then**
   the page is analysed as written (HTML has no source map), and the plugin's report equals the CLI's.

### Edge Cases

- Comments, text (`&lt;dialog&gt;`), SVG and MathML elements are not findings.
- Scripts that are not JavaScript (`importmap`, JSON, templates) are not parsed as code; `<script src>`
  content is ignored.
- `<template>` contents are analysed.
- An inline script or style that doesn't parse: the page is listed as skipped with the reason.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: Analyses `.html` and `.htm` files in the given paths, in source and build-output analysis.
- **FR-002**: Detects, from the dataset: elements; element attributes; `<input type>` values; attribute
  values (each token of `rel`, `sandbox`, `blocking`, `allow`); global attributes and their values.
- **FR-003**: HTML findings have the same shape as the others (certain, origin, location, snippet).
- **FR-004**: Option `html` (`report`, default; `count`; `off`), from the config and `--html`. `report`:
  HTML findings never count; the report has a `markup` section. `count`: they count. `off`: not analysed.
- **FR-005**: `<style>` blocks (no type or `text/css`) and `style` attributes are analysed as CSS, at their
  positions, following the `css` option.
- **FR-006**: Inline JavaScript scripts (no `src`, a JavaScript type or `module`) are analysed as JavaScript
  at their positions, and count like code.
- **FR-007**: The text line is printed only when the markup needs more than the code for some browser.
- **FR-008**: Inline suppressions in HTML comments; config suppressions accept `html.*` ids.
- **FR-009**: In `count` mode, fixes: a polyfill import for features whose package applies itself
  (`popover`, `inert`), otherwise "older browsers ignore it" with the version to require.
- **FR-010**: The Vite/Rollup and webpack/Rspack plugins analyse the HTML pages the build emits.
- **FR-011**: Report schema 1.7.0 (`options.html`, `markup`, `html-ignored`), guard data 1.2.0 (kind `html`),
  config `html`.
- **FR-012**: Support data comes only from MDN browser-compat-data `html.*` (constitution III).

## Success Criteria *(mandatory)*

- **SC-001**: On the fixture page, every construct of FR-002, FR-005 and FR-006 is found at its line and
  column, and no look-alike of the edge cases is.
- **SC-002**: Adding a page without inline scripts changes no code minimum, target or coverage by default.
- **SC-003**: With `--html count`, `check` fails on a target below the page's needs and names the feature.
- **SC-004**: The Vite plugin's report equals `analyze dist --kind output` on a build with `index.html`.

## Assumptions

- Pages are standard HTML; the parser is the browsers' algorithm (parse5), so it never fails on markup.
- Event handler attributes (`onclick="…"`) are not analysed as code in this version.
