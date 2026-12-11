# Feature Specification: CSS Features

**Feature Branch**: `feat/css-features`

**Created**: 2026-12-11

**Status**: Draft

**Input**: User description: "Beyond JavaScript (VISION.md idea 7): apply the same model (feature → per-browser minimum → limiting feature → location) to CSS: `:has()`, container queries, nesting. MDN browser-compat-data and web-features already cover it."

## Context

The tool answers "which browsers can run this code, and why" for JavaScript. Stylesheets use new features
just as often (`:has()`, nesting, container queries, `color-mix()`, `100dvh`), and teams discover them the
same way: a user with an older browser reports that the page looks broken.

CSS fails differently from JavaScript. A browser that lacks a JavaScript feature throws, and the page can
stop working. A browser that lacks a CSS feature ignores the declaration, rule or query: the page still runs,
but looks or lays out differently. A tool that mixed the two in one "runs on" line would overstate what CSS
does, and would suddenly fail the CI gates of every team whose build ships a stylesheet.

## Clarifications

### Session 2026-12-11

Decided without asking, from the request and the project's principles (the user asked to continue without
stopping; any of these can be revisited):

- Q: CSS and HTML together? → A: CSS only. HTML (`<dialog>`, `popover`) is a later spec: it needs another
  parser and its own mapping.
- Q: Do CSS features count toward the minimums? → A: Not by default. They are reported with their own
  minimums ("styles need …"), because an unsupported style degrades instead of breaking. One option makes
  them count like any feature, for teams for whom a broken layout is a broken app; another turns CSS off.
- Q: Preprocessors and CSS-in-JS? → A: Out of scope: Sass, Less, Stylus, CSS in JavaScript strings and
  `<style>` blocks in components are not analysed. Their built CSS is (`--kind output`).

## User Scenarios & Testing *(mandatory)*

### User Story 1 - See what the stylesheets need (Priority: P1)

A team runs `analyze` on a folder with `.css` files and sees, under the JavaScript minimums, which browser
versions render the styles as written and which feature sets each, with its location.

**Why this priority**: it is the whole feature; everything else refines it.

**Independent Test**: analyse a fixture stylesheet that uses `:has()`, nesting and `@container`; the styles
line names the browser versions those features need and where they are used.

**Acceptance Scenarios**:

1. **Given** a stylesheet using `.card:has(img)`, **When** the user runs `analyze`, **Then** the styles line
   gives each browser's minimum for it and names `:has()`, and `--details` lists the finding at its line and
   column.
2. **Given** the same project with JavaScript, **When** the user runs `analyze`, **Then** the JavaScript
   minimums ("Runs on", targets, coverage, comparisons) are unchanged by the stylesheet.
3. **Given** `--format json`, **Then** the report lists the CSS findings and the styles minimums.

### User Story 2 - Count styles as requirements (Priority: P2)

A team whose layout depends on new CSS (a grid that collapses without `subgrid`) wants `check` to fail when
the styles exceed the targets.

**Independent Test**: with the option set to count, the same fixture raises the minimums and `check` fails on
a target below them, with a fix that suggests an `@supports` fallback.

**Acceptance Scenarios**:

1. **Given** the option set to count, **When** the user runs `check` with targets below a CSS feature,
   **Then** the check fails and names the CSS feature, its location and how to fix it.
2. **Given** the option set to off, **Then** stylesheets are not analysed at all.

### User Story 3 - Fallbacks, prefixes and suppressions are respected (Priority: P2)

A team already writes fallbacks: `@supports (display: grid) { … }`, `-webkit-` prefixed declarations, and
suppressions for features it accepts.

**Acceptance Scenarios**:

1. **Given** a feature used inside `@supports (…)`, **Then** the finding is guarded and does not count, as
   feature detection does in JavaScript.
2. **Given** a vendor-prefixed property, selector or at-rule, **Then** it is not reported.
3. **Given** a comment `/* browser-requirements-ignore <feature> -- <reason> */` on the line before, or a
   suppression in the config file, **Then** the finding is suppressed with its reason.

### User Story 4 - What ships (Priority: P3)

A team analyses its build output: minified CSS with source maps.

**Acceptance Scenarios**:

1. **Given** `analyze dist --kind output` on a built `.css` with `/*# sourceMappingURL=… */`, **Then** the
   findings are located in the original stylesheets.

### Edge Cases

- A stylesheet the parser cannot read: it is listed as skipped with the reason, like a JavaScript file.
- Look-alikes: `:has` in a comment, in a string (`content: ":has()"`), or a custom property named
  `--aspect-ratio` are not findings.
- The condition of `@supports` itself (`(display: grid)`) is not a finding: it is the test.
- `@supports not (…)` does not guard its contents: they are what browsers without the feature get.
- A feature the dataset doesn't know (a typo, a non-standard property) is not reported.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: Analyses `.css` files found in the given paths, in source and build-output analysis.
- **FR-002**: Detects, from the dataset: properties; keyword values of a property (`display: grid`);
  pseudo-classes and pseudo-elements; nesting (with or without `&`); at-rules; media features and the range
  syntax of media queries; `@supports selector()`; CSS functions (`clamp()`, `color-mix()`); length units
  (`dvh`, `cqi`, `lh`).
- **FR-003**: Every CSS finding has the same shape as a JavaScript one: feature, name, location, snippet,
  confidence (certain), origin, guarded, suppressed.
- **FR-004**: Option `css` (`report`, default; `count`; `off`), from the config file and `--css`.
  `report`: CSS findings never count toward the browser minimums, Baseline, targets, coverage, remedies,
  comparisons or the runtime guard; the report has a separate `styles` section with per-browser minimums of
  the CSS findings. `count`: CSS findings count like any other. `off`: `.css` files are not analysed.
- **FR-005**: Features inside a positive `@supports` block are guarded; the block's condition is not reported.
- **FR-006**: Vendor-prefixed names are not reported.
- **FR-007**: Inline suppressions use the JavaScript syntax in CSS comments; config suppressions match CSS
  findings by feature and file.
- **FR-008**: Build-output CSS is mapped through its source map (`/*# sourceMappingURL=… */`).
- **FR-009**: Text output shows the styles minimums and their limiting features; `--details` lists CSS
  findings, marked as not counted in `report` mode.
- **FR-010**: In `count` mode, a CSS feature that blocks a target gets a fix: an `@supports` fallback for what
  can be detected, transpiling for nesting, otherwise raising the target.
- **FR-011**: Report schema minor bump (1.6.0): `options.css`, `styles`; config schema `css`.
- **FR-012**: Support data comes only from MDN browser-compat-data `css.*` and web-features (constitution III).

### Key Entities

- **CSS feature**: an entry of `css.properties`, `css.selectors`, `css.at-rules` or `css.types`, with the
  same per-browser support and Baseline data as JavaScript features.
- **Styles minimums**: per-browser minimums computed from the CSS findings only (`report` mode).

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: On the fixture stylesheet, every construct of FR-002 is found at its line and column, and none
  of the look-alikes of the edge cases is.
- **SC-002**: Adding a stylesheet to a project changes none of its JavaScript minimums, targets or coverage in
  the default mode.
- **SC-003**: In `count` mode, `check` fails on a target below the stylesheet's needs and names the feature.
- **SC-004**: Findings of a built, minified stylesheet point to the original file and line.

## Assumptions

- Stylesheets are standard CSS. PostCSS's parser is tolerant like browsers; only files it cannot parse at all
  are skipped.
- Sub-features of selectors and at-rules other than those of FR-002 (for example `:not()` with a selector
  list) are not detected in this version.
- The bundler plugins (spec 002) keep analysing JavaScript chunks; CSS assets they emit are analysed by
  `analyze dist --kind output`.
