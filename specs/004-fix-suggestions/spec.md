# Feature Specification: Fix Suggestions

**Feature Branch**: `feat/fix-suggestions`

**Created**: 2026-12-11

**Status**: Draft

**Input**: User description: "Close the loop with the transpiler (VISION.md idea 3). When the code exceeds the declared targets (`check`, the plugins' check option, the PR comment), say for each blocking feature how to fix it, not only that it blocks: (1) a built-in with a polyfill: name the exact core-js module and import (`import 'core-js/actual/array/to-sorted'`), using the core-js mapping the tool already ships; (2) syntax the transpiler can lower (private fields, optional chaining, class static blocks…): say it is transpilable and, when the finding comes from a dependency, that the dependency is probably excluded from transpilation (node_modules), with how to include it; (3) a Web API that can't be polyfilled or syntax that can't be lowered (top-level await, regex lookbehind): say there is no polyfill and suggest guarding it with feature detection (the tool already recognises guards) or raising the target; (4) optionally an equivalent older expression for a small curated set (`toSorted` → `[...arr].sort()`, `at(-1)` → `arr[arr.length - 1]`, `structuredClone` …). Suggestions are advice only: the tool never edits code or build config (policy FR-002a). They appear in text, JSON (schema minor bump) and markdown/PR comment output. Honest confidence: say when a remedy is certain (core-js module exists) vs. likely."

## Context

When code exceeds the declared targets, `check`, the build plugins' gate and the pull request comment
say which features block which browser, and where they are used. The team then has to work out the
fix themselves: is there a polyfill, and which one? Should the transpiler have lowered this syntax, and
why didn't it? Is there no fix but to guard the code or drop the old browser?

Transpilers and polyfill libraries already lower syntax and add built-ins for the declared targets, but
they trust their own configuration and nobody checks the result. This tool sees what still exceeds the
targets after all that, and it already knows which polyfill covers which feature (it uses that to
recognise polyfills). This feature closes the loop: each blocking feature comes with the fix that would
remove it, and how sure the tool is that the fix works.

It follows the integration policy of spec 002 (FR-002a): the tool suggests, the team decides. It never
edits code, dependencies or build configuration.

## Clarifications

### Session 2026-12-11

Decided without asking, from the request and the project's principles (the user asked to continue
without stopping; any of these can be revisited):

- Q: Where do suggestions appear? → A: Wherever the tool reports features that exceed targets: `check`
  (text, JSON, summary), the plugins' gate, and the comparison/PR comment when the change adds a blocking
  feature. `analyze`, which has no targets, shows them only in the JSON and with `--details` (FR-010).
- Q: Which polyfill entry point is suggested? → A: The narrowest one that covers the feature: one module
  per feature, from the entry that includes stable features and finished proposals (FR-003).
- Q: Are older equivalent expressions in scope? → A: Yes, as the lowest priority (User Story 4), for a
  small curated list where the rewrite is exactly equivalent; none where it is only approximately so.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Get the exact polyfill for a missing built-in (Priority: P1)

A team's `check` fails: Safari 15 lacks `Array.prototype.toSorted` and `Object.groupBy`. Under each
blocking feature the output names the polyfill that covers it and the exact line to add, and says the
fix is certain. After the list, it says what the minimum would become if all certain fixes were applied,
and which features would still block.

**Why this priority**: Missing built-ins are the most common blocking findings in application code, and
the most mechanical to fix; today the team has to look up each module by hand.

**Independent Test**: Run `check` with a target that a polyfillable built-in exceeds; the output names
the polyfill module and import line for that feature, marked certain, and the minimum after fixes.

**Acceptance Scenarios**:

1. **Given** code using `Array.prototype.toSorted` and the target `safari >= 15`, **When** `check` runs,
   **Then** under `Array.prototype.toSorted` it suggests `import 'core-js/actual/array/to-sorted'`,
   marked certain.
2. **Given** a Web API with a recognised polyfill package (`structuredClone`), **When** `check` runs,
   **Then** it suggests the polyfill module that covers it, and the alternative packages the tool
   recognises.
3. **Given** two blocking built-ins, both polyfillable, and a third blocking feature that is not,
   **When** `check` runs, **Then** it says the minimum after applying the certain fixes is set by the
   third feature, and names it.
4. **Given** the polyfill library is already a dependency of the project but the feature is not
   imported, **When** `check` runs, **Then** the suggestion says the library is installed and only the
   import is missing.

---

### User Story 2 - Know why syntax was not lowered (Priority: P2)

A blocking finding is syntax (private class fields, a class static block, optional chaining). The output
says whether transpilers can lower it for the target. When the finding comes from a dependency, it says
that dependencies are usually excluded from transpilation and how to include that package with the build
tool in use; when it comes from the project's own code, that the transpiler's targets probably don't
include the browser.

**Why this priority**: Syntax in dependencies is the classic "it worked in tests, blank page in
production" case, and the cause (an excluded folder) is invisible in the build configuration.

**Independent Test**: Analyse build output whose map points a private-field finding into a dependency;
the suggestion names the package, says it is likely not transpiled, and names the build tool's option.

**Acceptance Scenarios**:

1. **Given** a blocking private class field in the project's own code, **When** `check` runs, **Then** it
   says the syntax can be lowered and that the transpiler's targets should include the failing browser,
   marked likely.
2. **Given** the same syntax in a dependency, in an analysis of a build made with a known build tool,
   **When** `check` runs, **Then** it names the dependency, says it is probably excluded from
   transpilation, and names that build tool's option for including a package.
3. **Given** syntax no transpiler can lower for the target (top-level await, a regular-expression
   feature that needs the engine), **When** `check` runs, **Then** it says it cannot be lowered and
   offers the remedies of User Story 3.

---

### User Story 3 - Know when there is nothing to add (Priority: P2)

Some blocking features have no polyfill and cannot be lowered (most Web APIs, some syntax). For those the
output says so plainly and gives the remaining options: guard the use with feature detection (and the
forms the tool recognises, so the guarded use stops counting), show a message to old browsers with the
runtime guard, or raise the target to the version that supports it.

**Why this priority**: Telling the team quickly that there is no polyfill saves a search, and the options
left are few and known.

**Independent Test**: Run `check` on a use of `document.startViewTransition` with a target that lacks it;
the output says there is no polyfill and suggests a guard, with an example the tool recognises, and the
target that would pass.

**Acceptance Scenarios**:

1. **Given** a blocking Web API without a polyfill, **When** `check` runs, **Then** it says no polyfill is
   known, suggests guarding it with an example the analysis recognises as a guard, and states the version
   the target would need.
2. **Given** a blocking feature that comes only from a dependency's published manifest (no location in
   the analysed code), **When** `check` runs, **Then** it names the dependency as the source and suggests
   updating or replacing it, besides raising the target.

---

### User Story 4 - See an equivalent older expression (Priority: P3)

For a short list of built-ins with an exact older equivalent, the output shows it next to the location:
`arr.toSorted()` → `[...arr].sort()`, `arr.at(-1)` → `arr[arr.length - 1]`, `Object.hasOwn(o, k)` →
`Object.prototype.hasOwnProperty.call(o, k)`.

**Why this priority**: Useful for one-off uses where a polyfill is not worth adding, but optional: the
polyfill already fixes these cases.

**Independent Test**: Run `check` on `arr.at(-1)` with a target that lacks `at`; the output shows the
older equivalent along with the polyfill.

**Acceptance Scenarios**:

1. **Given** a blocking `Array.prototype.at`, **When** `check` runs, **Then** it shows the older
   equivalent for the pattern, in addition to the polyfill.
2. **Given** a blocking built-in with no exact equivalent (`structuredClone`), **When** `check` runs,
   **Then** no older expression is shown.

---

### Edge Cases

- A feature covered by several polyfills: the narrowest certain one is suggested first, others listed.
- A feature only partly supported in the target (`partialSince`): the suggestion says what the partial
  support lacks and that a polyfill may still be needed, marked likely.
- A blocking feature already polyfilled but counted with `--include-polyfilled`: no suggestion is made;
  the output says the polyfill is present.
- A feature with an unknown support version in the target browser: the remedy is shown, but the minimum
  after fixes is reported as unknown, never guessed.
- The same feature used in many places: one suggestion per feature, not per location.
- Build tool unknown (source analysis, or a build without plugin): syntax advice is generic, naming the
  usual options of the common tools.
- A suggestion data entry refers to a module the installed polyfill library version doesn't have: the
  suggestion names the minimum library version that has it, when known.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: For every feature that makes a target fail, the tool MUST attach a remedy of exactly one
  kind: `polyfill`, `transpile`, or `guard` (nothing can be added). A dependency whose published manifest
  makes a target fail MUST get advice of its own: update or replace it, or raise the target.
- **FR-002**: Each remedy MUST carry a confidence: `certain` when the tool's own data says the remedy
  covers the feature for the failing browsers, `likely` when it depends on configuration the tool cannot
  see (transpiler targets, which files are transpiled, partial support).
- **FR-003**: A `polyfill` remedy MUST name the module and the exact import statement, from the polyfill
  mapping the tool already uses to recognise polyfills, choosing the narrowest entry that covers the
  feature, and MUST list the other recognised packages that cover it.
- **FR-004**: A `polyfill` remedy MUST say when the polyfill library is already a dependency of the
  analysed project.
- **FR-005**: A `transpile` remedy MUST say whether the finding is in the project's own code or in a
  dependency (naming it), and for dependencies MUST name the option of the build tool in use that
  includes a package in transpilation; when the tool is unknown, the options of the common tools.
- **FR-006**: Syntax that transpilers cannot lower for the failing browser MUST get a `guard` remedy, not
  `transpile`.
- **FR-007**: A `guard` remedy MUST say that no polyfill is known, MUST give a feature-detection example
  that the analysis itself recognises as a guard for that feature, and MUST mention the runtime guard.
- **FR-008**: Every remedy MUST state the target version that would pass without it.
- **FR-009**: For each failing browser the tool MUST report the minimum that would remain after applying
  every `certain` remedy, and the features that would still set it; unknown support stays unknown.
- **FR-010**: Remedies MUST appear in `check` text output (under each blocking feature), in the JSON
  report (schema minor version bump, additive), in the summary format, in the plugins' gate message, and
  in the comparison markdown for features a change adds. `analyze` MUST include them in JSON and with
  `--details` only.
- **FR-011**: An older equivalent expression MUST only be shown for features in a curated list where the
  rewrite is exactly equivalent for every input, and MUST NOT be shown otherwise.
- **FR-012** (policy FR-002a): The tool MUST NOT change code, dependencies, lockfiles or build
  configuration; remedies are text and data only.
- **FR-013**: Remedies MUST be deterministic: the same input gives the same remedies, in the same order.
- **FR-014**: The remedy data (which syntax can be lowered, the curated equivalents) MUST be versioned
  with the package and covered by tests that check every entry against the feature dataset.

### Key Entities

- **Remedy**: for one feature: kind (`polyfill`, `transpile`, `guard`), confidence, and kind-specific
  details (polyfill module, import line, alternative packages, installed or not; whether it is in the
  project's code and which dependencies; guard example), and an optional older equivalent. The version a
  target needs without it is the feature's support, already in the report.
- **Minimum after fixes**: per failing browser, the version that would remain with every certain remedy
  applied, and the features that set it.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Every feature that makes a target fail has exactly one remedy, in every output format.
- **SC-002**: Every polyfill import line suggested resolves to an existing module in the polyfill library
  version the tool's data was built from (checked for the whole dataset in tests).
- **SC-003**: Every guard example, analysed by the tool, makes the guarded use count as guarded.
- **SC-004**: For a fixture whose blocking built-ins all have polyfills, adding the suggested imports
  makes `check` pass, and the reported "minimum after fixes" equals the minimum measured after adding
  them.
- **SC-005**: The JSON report stays valid for consumers of the previous schema version (additive change
  only).
- **SC-006**: Running the tool with suggestions leaves the analysed project and its build byte-identical.

## Assumptions

- The polyfill mapping the tool ships (core-js modules and recognised standalone packages) is the source
  of truth for `polyfill` remedies; features outside it get no polyfill remedy.
- Which syntax transpilers can lower is curated data kept with the package, since the feature dataset
  doesn't say; it reflects the common transpilers' documented capabilities.
- "Build tool in use" is known only when analysing a build through a plugin or when the report records
  it; otherwise advice is generic.
- Suggestions are in English, like the rest of the output.
