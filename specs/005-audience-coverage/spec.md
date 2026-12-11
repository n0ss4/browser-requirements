# Feature Specification: Audience Coverage

**Feature Branch**: `feat/audience-coverage`

**Created**: 2026-12-11

**Status**: Draft

**Input**: User description: "Decisions with real users, not global averages (VISION.md idea 5), and the impact line of the PR comment (idea 6): accept usage statistics for the team's own audience and compute the share of users the current requirements cover, the fixes that would recover the most users, and in pull requests how much a change costs or recovers."

## Context

The tool says which browser versions the code needs. Teams then ask the question that matters for them:
how many of *our* users does that leave out, and what is the cheapest way to get them back? Global
averages answer that badly: a B2B app on locked-down corporate machines, or an audience in one country,
looks very different from the world.

Browserslist already ships usage data (global and per country) and reads custom statistics in a standard
JSON format that analytics exporters produce (`browserslist-stats.json`). This feature uses that data: it
turns the per-browser minimums into "covers 96.1% of your users", ranks the fixes of spec 004 by the users
they would recover, and gives pull request comments an impact line.

## Clarifications

### Session 2026-12-11

Decided without asking, from the request and the project's principles (the user asked to continue without
stopping; any of these can be revisited):

- Q: Which audience by default? → A: Global usage from the usage data browserslist ships. A country code
  or a statistics file (the browserslist JSON format, which analytics exporters produce) selects another.
- Q: Which input formats? → A: Only browserslist's statistics format. Raw exports of each analytics tool
  are out of scope; existing converters produce that format.
- Q: Trend over time? → A: Out of scope: it needs historical usage data the tool doesn't have offline.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - See the share of users the code supports (Priority: P1)

A team runs `analyze` or `check` and sees, under the minimums, "Covers 94.2% of global usage", with the
share each browser leaves out. With their own statistics file, the line says "of your usage
(browserslist-stats.json)".

**Why this priority**: The single number the team needs to decide whether a requirement is acceptable.

**Independent Test**: Analyse a fixture with a known statistics file; the covered, left-out and unknown
shares are exactly those computed by hand from the file.

**Acceptance Scenarios**:

1. **Given** code that needs Safari 16 and a statistics file where Safari 15 has 3% of usage, **When**
   `analyze --usage stats.json` runs, **Then** the output says Safari leaves out 3%, and the total
   coverage accounts for it.
2. **Given** no option, **When** `analyze` runs, **Then** coverage is computed against global usage and
   says so, with the usage data version.
3. **Given** usage in browsers the tool has no support data for (Opera Mini, UC Browser), **When**
   coverage is computed, **Then** their share is reported as unknown, never counted as covered.
4. **Given** a country code (`--usage ES`), **When** `analyze` runs, **Then** coverage uses that
   country's usage.

---

### User Story 2 - Know which fix recovers the most users (Priority: P2)

Below the coverage line, the output lists the features whose removal would recover the most users, with
the fix of spec 004: "Polyfilling Object.groupBy (certain) recovers 2.8%".

**Why this priority**: Turns the fix list into a decision ranked by value.

**Independent Test**: With a statistics file, the recovered share of each listed feature equals the
coverage computed after removing it minus the coverage before.

**Acceptance Scenarios**:

1. **Given** two blocking features, one setting Safari 17.4 and one Safari 16, **When** coverage is
   shown, **Then** the first is listed with the share between 16 and 17.4, and the second with zero
   until the first is removed (no double counting).
2. **Given** a feature whose removal recovers nothing, **When** coverage is shown, **Then** it is not
   listed.

---

### User Story 3 - See the impact of a pull request (Priority: P3)

The pull request comment that already reports raised minimums adds "Estimated impact: −1.9% of global
usage" (or "+0.4%" when the change lowers them), from the same usage data.

**Why this priority**: Puts the cost of a change in the terms reviewers decide on.

**Independent Test**: Compare two reports whose coverage differs; the comment shows the difference, with
the audience.

**Acceptance Scenarios**:

1. **Given** a base report and a head report that raises Safari, **When** `compare --format markdown`
   runs, **Then** it shows the impact with one decimal and the audience.
2. **Given** reports computed with different audiences, **When** they are compared, **Then** no impact is
   shown and a note says why.
3. **Given** a base report without coverage (older version), **When** compared, **Then** no impact is
   shown and the comparison still works.

### Edge Cases

- A statistics file that is missing, unreadable or not in the expected format: a usage error, exit 2.
- Usage given per version range (`ios_saf 18.5-18.7`): the lower bound decides.
- A browser with minimum `null` (any version): all of its usage is covered.
- A minimum `unknown` or `not-supported`: unknown usage, or not covered, respectively.
- Shares in a statistics file that don't add up to 100: percentages are of the file's total.
- Probable findings that could raise a minimum: coverage uses the minimum; "could fall to" is shown when a
  probable finding would lower coverage.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: The tool MUST compute the share of an audience's usage that meets the report's minimums,
  the share that doesn't, and the share it can't decide (browsers without data or unknown minimums).
- **FR-002**: The audience MUST be global usage by default, a country code, or a statistics file in the
  browserslist format, selected by a command-line option or the configuration file.
- **FR-003**: Coverage MUST record its audience and the usage data version (or the statistics file's
  path), so a result can be reproduced.
- **FR-004**: The tool MUST report, per browser, the share left out.
- **FR-005**: The tool MUST rank features by the share their removal alone would recover, show the top
  five in text (all in JSON) with their fix kind and confidence, and omit features that recover nothing.
- **FR-006**: The comparison MUST show the coverage difference between base and head when both have
  coverage for the same audience, and say why when it doesn't.
- **FR-007**: Coverage MUST appear in `analyze` and `check` text and JSON (report schema 1.5.0,
  additive), the summary format, and the comparison (schema 1.5.0, additive).
- **FR-008**: Coverage MUST be deterministic for the same report, audience and usage data version.
- **FR-009**: The tool MUST work offline: usage data comes from installed packages or the given file.

### Key Entities

- **Coverage**: audience (kind and name), usage data version or file, covered / not covered / unknown
  shares, per-browser left-out shares, and ranked recoveries (feature, share, fix kind, confidence).

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: For a fixture statistics file, every reported share equals a hand computation to 0.1
  percentage points.
- **SC-002**: Covered + not covered + unknown = 100% of the audience's total usage.
- **SC-003**: For each ranked recovery, re-analysing without that feature raises coverage by the reported
  share (0.1 points).
- **SC-004**: Reports and comparisons from the previous schema versions still compare.

## Assumptions

- Usage data comes from the version of browserslist's data installed with the tool; it changes when that
  dependency is updated, which the report records.
- Statistics files follow the browserslist format: `{ "browser": { "version": share } }`, shares in
  percent.
- Browsers outside the report's browser list count as unknown, not as covered.
