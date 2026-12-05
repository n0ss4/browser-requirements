<!--
Sync Impact Report
- Version change: template → 1.0.0 (initial ratification)
- Principles defined: I. Every Verdict Is Explained; II. Analyze What Ships;
  III. One Trusted, Versioned Data Source; IV. Honest Confidence;
  V. Tool-First Interfaces; VI. Fixture-Driven Testing
- Added sections: Technical Constraints, Development Workflow, Governance
- Templates reviewed: plan-template.md (Constitution Check reads this file, no edit needed),
  spec-template.md (no edit needed), tasks-template.md (no edit needed)
- Deferred TODOs: none
-->

# browser-requirements Constitution

## Core Principles

### I. Every Verdict Is Explained

The tool exists to answer two questions: *which browsers and versions can run this project*
and *why*. Any minimum version the tool reports MUST be traceable to the specific feature
that sets it, the place in the code where that feature is used, and the compatibility record
it was looked up in. A bare "incompatible" or a version number without its cause is a defect.

**Rationale**: the original failure (users unable to open an app because of `toSorted`) was
not a lack of data; it was a lack of a clear, actionable explanation at development time.

### II. Analyze What Ships

What runs in the user's browser is the built output, not the source. The tool MUST be able to
analyze build output and, when source maps are available, report locations in the original
source. Analysis of source files remains supported, and the report MUST state which of the
two was analyzed. Transpilation and polyfills that the build applies MUST be taken into
account rather than ignored.

**Rationale**: source-only analysis produces both false alarms (syntax the transpiler lowers)
and misses (modern code pulled in from dependencies).

### III. One Trusted, Versioned Data Source

Browser support data MUST come from maintained community datasets (MDN browser-compat-data
and the web-features / Baseline project), never from version tables maintained by hand in
this repository. Every report MUST record the dataset versions it used, so a result can be
reproduced and explained later. Mapping code constructs to dataset entries is this project's
job; deciding which browser version supports them is not.

### IV. Honest Confidence

Static analysis of a dynamic language cannot always be certain (for example, `x.at(-1)` may be
an array, a string, or a user-defined method). Every finding MUST carry a confidence level
(certain or probable), and the tool MUST NOT silently drop uncertain findings. Users MUST be
able to suppress a finding, and every suppression MUST record a reason that appears in the
report.

### V. Tool-First Interfaces

Every capability MUST be available three ways: a CLI, a programmatic library API, and a
machine-readable report with a documented, versioned schema. The CLI MUST use exit codes that
make it usable as a CI gate, keep human output on stdout and diagnostics on stderr, and offer
a JSON output. Changes to the report schema follow semantic versioning.

### VI. Fixture-Driven Testing

Every feature detector MUST ship with fixtures that prove it detects the construct and that it
does not fire on look-alikes (strings, comments, unrelated methods with the same name). Tests
are written before the detector and must fail first. Tests MUST NOT depend on live network
data; dataset versions used in tests are pinned.

## Technical Constraints

- Runtime: currently supported Node.js LTS releases; the package ships as ESM.
- Language: TypeScript in strict mode.
- Analysis MUST run fully offline; datasets are installed as dependencies, not fetched at scan time.
- Parsing MUST be based on a real parser (AST), not regular expressions over source text.
- Output MUST be deterministic for the same input, configuration, and dataset versions.

## Development Workflow

- Work follows Spec-Driven Development with Spec Kit: specify → clarify → plan → tasks → implement.
- Branches use Conventional Commits prefixes (`feat/`, `fix/`, `docs/`, `refactor/`, `test/`,
  `chore/`) with a short kebab-case description; spec directories under `specs/` are numbered
  independently of branch names.
- Commits follow Conventional Commits.
- Every plan MUST pass the Constitution Check in `plan-template.md` before implementation starts.

## Governance

This constitution supersedes other project practices. Amendments are made by pull request that
updates this file, states the version bump, and lists affected templates and specs. Versioning:
MAJOR for removing or redefining a principle, MINOR for adding a principle or section, PATCH for
wording and clarifications. Reviews MUST check new work against these principles; any deviation
MUST be justified in the plan's Complexity Tracking section.

**Version**: 1.0.0 | **Ratified**: 2026-12-05 | **Last Amended**: 2026-12-05
