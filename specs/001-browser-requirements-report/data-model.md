# Data Model: Browser Requirements Report (Milestone 1)

**Date**: 2026-12-06 | **Spec**: [spec.md](spec.md) | **Research**: [research.md](research.md)

Types are described language-neutrally; the JSON shapes are fixed by
[contracts/report.schema.json](contracts/report.schema.json) and
[contracts/comparison.schema.json](contracts/comparison.schema.json).

## Common value types

- **BrowserId**: BCD browser id (`chrome`, `edge`, `firefox`, `safari`, `safari_ios`,
  `samsunginternet_android`, `opera`, `chrome_android`, `firefox_android`, …).
- **Version**: dotted numeric string (`"16"`, `"15.4"`, `"21.0"`). Compared numerically per segment;
  missing segments are 0 (`"16"` = `"16.0"`).
- **Support**: `Version` | `"not-supported"` | `"unknown"` (no data in the dataset). `"unknown"` is never
  treated as supported (spec Edge Cases).
- **FeatureId**: BCD key (`javascript.builtins.Array.toSorted`, `api.structuredClone`,
  `javascript.operators.optional_chaining`). The canonical identifier everywhere, including suppressions.
- **Location**: `{ file, line, column }`; `file` relative to the analysis root, POSIX separators;
  `line` and `column` 1-based.

## Feature (generated data)

| Field | Type | Notes |
| --- | --- | --- |
| `id` | FeatureId | unique |
| `name` | string | display name, e.g. `Array.prototype.toSorted` |
| `kind` | `syntax` \| `builtin-global` \| `builtin-static` \| `builtin-instance` \| `web-api` | R4, R8; `builtin-global` = top-level built-ins such as `WeakRef` |
| `owner` | string? | built-in owner for members (`Array`) |
| `member` | string? | member name (`toSorted`) |
| `static` | boolean? | Web API members only: `true` for BCD `_static` members (`URL.canParse`) |
| `support` | map BrowserId → Support | first **full** support (Clarification Q4) |
| `partialSince` | map BrowserId → Version? | first partial/prefixed/flagged support, if earlier than full |
| `baseline` | `{ status: "high" \| "low" \| false, since?: date, webFeatureId?: string }` | from web-features |
| `mdnUrl` | string? | for explanations |

Validation: `support` contains every default browser; versions parse; `id` exists in the recorded BCD version.

## Finding

One use of a feature in analysed code.

| Field | Type | Notes |
| --- | --- | --- |
| `feature` | FeatureId | |
| `location` | Location | |
| `confidence` | `certain` \| `probable` | R5 |
| `origin` | `{ type: "project" }` | M3 adds `{ type: "dependency", package }` |
| `guarded` | boolean | inside a feature check (R6); never counts (Clarification Q2) |
| `suppressed` | `{ reason, source: "config" \| "inline" }`? | never counts; still reported |
| `snippet` | string | the source line, trimmed to 120 chars |

**Counts toward minimums** ⇔ `confidence = certain` ∧ `¬guarded` ∧ `¬suppressed`.

## BrowserMinimum

| Field | Type | Notes |
| --- | --- | --- |
| `browser` | BrowserId | |
| `minimum` | Support | max of `support[browser]` over counting findings; `"not-supported"` wins over any version; `"unknown"` wins over versions but not over `"not-supported"`; no counting findings → `null` (any version) |
| `limitedBy` | FeatureId[] | features whose support equals `minimum` (ties kept, sorted by id) |
| `limitingFindings` | Finding refs | every counting finding of the limiting features |
| `next` | `{ feature, version }[]` | up to 5 next-highest features, for the expanded view (US1-2) |
| `couldRiseTo` | `{ version, feature }`? | max over probable, non-guarded, non-suppressed findings if higher than `minimum` (Clarification Q1) |
| `partialSince` | Version? | for the limiting feature, if partial support exists earlier (FR-001a) |

## Report

| Field | Type | Notes |
| --- | --- | --- |
| `schemaVersion` | string | semver of the report schema, starts at `1.0.0` |
| `tool` | `{ name, version }` | |
| `analyzed` | `{ kind: "source" \| "output", root, files: number }` | FR-011; M1 always `source` unless `--kind output` |
| `datasets` | `{ "browser-compat-data": version, "web-features": version }` | FR-006 |
| `browsers` | BrowserMinimum[] | in requested order |
| `baseline` | `{ year?: number, status }` | derived from counting findings |
| `findings` | Finding[] | all findings, sorted by file, line, column, feature |
| `suppressions` | `{ feature, files?, reason, matched: number }[]` | config suppressions and how many findings they matched |
| `skipped` | `{ file, reason }[]` | parse failures, unsupported files |

Determinism (FR-019): no timestamps or absolute paths; all arrays sorted by stable keys.

## Comparison

Result of comparing a base Report with a head Report.

| Field | Type | Notes |
| --- | --- | --- |
| `schemaVersion` | string | |
| `changed` | boolean | `false` ⇒ Markdown output is empty (FR-008) |
| `browsers` | `{ browser, base: Support\|null, head: Support\|null, direction: "raised" \| "lowered" \| "unchanged", cause: { feature, findings }[] }[]` | `cause` = features newly limiting (raised) or no longer present (lowered) |
| `datasets` | `{ base, head }` | a dataset mismatch is reported as a warning, not a change |
| `errors` | string[] | e.g. base report missing or invalid (spec Edge Case: never report "no change" when the base could not be analysed) |

## TargetSet and TargetCheck

- **TargetSet**: `{ query: string, source: "argument" | "config" | "browserslist-config" | "default", browsers: { browser: BrowserId | string, version: Version }[] }`.
  `source: "default"` uses the browserslist `defaults` query and is announced in the output (spec Assumptions).
- **TargetCheck**: `{ met: boolean, violations: { browser, target: Version, minimum: Support, features: FeatureId[], findings }[], unknown: string[] }`.
  A target is violated when `minimum` > target version, or `minimum` is `"not-supported"`. Browsers without BCD data go to `unknown` (never "met").

## Suppression

- **Config**: `{ feature: FeatureId, files?: glob[], reason: string }` — `reason` required and non-empty.
- **Inline**: `// browser-requirements-ignore <FeatureId> -- <reason>` applies to the next line.
- Validation errors (missing reason, unknown feature id) are configuration errors (exit code 2).

## State and lifecycle

Reports and comparisons are immutable values produced per run; there is no persisted state. Generated
feature data changes only through the data-generation script (R9).

---

# Milestone 3 changes (User Story 3)

Additive only: report schema `1.0.0` → `1.1.0` (constitution V, minor). Research R15–R21.

## Finding (changed)

| Field | Type | Change |
| --- | --- | --- |
| `location` | Location | In output mode with a usable source map: the **original** source position (R17); otherwise the build-output position |
| `generated` | Location? | **New.** The build-output position, present only when `location` was mapped |
| `origin` | `{ type: "project" }` \| `{ type: "dependency", package, version? }` \| `{ type: "unknown" }` | **Changed.** `version` added (R18); `unknown` for unmapped files and unmapped positions (Clarification Q3) |
| `polyfilled` | `{ via: "package" \| "pattern", package?, location }`? | **New.** Set when the feature is covered by a polyfill anywhere in the analysis (R19, Clarification Q5) |

**Counts toward minimums** ⇔ `confidence = certain` ∧ `¬guarded` ∧ `¬suppressed` ∧
(`¬polyfilled` ∨ `includePolyfilled`).

Confidence rule (FR-005): in output mode, an instance call with an unknown receiver is `certain` when its
name is compound camelCase and all candidate owners belong to one family (`{Array, TypedArray}` or a single
owner); otherwise `probable` (R20).

## Polyfill (new)

| Field | Type | Notes |
| --- | --- | --- |
| `feature` | FeatureId | |
| `via` | `package` \| `pattern` | which recognizer found it (FR-013) |
| `package` | string? | for `package`, e.g. `core-js`, `array.prototype.tosorted` |
| `location` | Location | the import/require, the first mapped source of the package, or the install pattern |

One entry per feature, the first by location order (deterministic). A feature recognized by both keeps
the `package` entry.

## UnmappedFile (new)

| Field | Type | Notes |
| --- | --- | --- |
| `file` | string | analysed build file, relative to the root |
| `reason` | `no-source-map` \| `source-map-not-found` \| `invalid-source-map` | R16 |
| `detail` | string? | e.g. the missing map path or the JSON error |

## Report (changed)

| Field | Type | Change |
| --- | --- | --- |
| `schemaVersion` | string | `1.1.0` |
| `polyfills` | Polyfill[] | **New**, sorted by feature id; always present (empty in source mode without polyfill imports) |
| `unmapped` | UnmappedFile[] | **New**, sorted by file; always empty in source mode |
| `options` | `{ includePolyfilled: boolean }` | **New**; records choices that change the minimums, so a comparison of reports made with different options can warn |

## Comparison (changed)

- Cause findings carry the new `origin`, `generated` and `polyfilled` fields unchanged.
- A feature that becomes polyfilled between base and head lowers the minimums like a removed feature; the
  cause names the polyfill.
- New optional `warnings: string[]`: reports made with different `options.includePolyfilled` produce a
  warning there rather than a silent change.

## Config (changed)

- `includePolyfilled?: boolean` (default `false`).

## Validation rules

- `generated` present ⇒ `location.file` ≠ `generated.file` or positions differ (it is a mapped location).
- `origin.type = "dependency"` ⇒ `package` matches `^(@[^/]+/)?[^/@][^/]*$`; `version` only if read from
  the installed `package.json`.
- `unmapped` non-empty ⇒ `analyzed.kind = "output"`.

---

# Milestone 4 changes (User Story 4)

Additive only: report schema `1.1.0` → `1.2.0`; new manifest schema `1.0.0`. Research R22–R29.

## Manifest (new)

Published as `package.json` → `browserRequirements` (R22). JSON shape fixed by
[contracts/manifest.schema.json](contracts/manifest.schema.json); normative rules in
[contracts/manifest-spec.md](contracts/manifest-spec.md).

| Field | Type | Notes |
| --- | --- | --- |
| `schemaVersion` | string | `1.0.0`; consumers accept any `1.x.y` |
| `generator` | `{ name, version }` | the tool that computed it |
| `analyzed` | `source` \| `output` | what was analysed (FR-011) |
| `datasets` | `{ "browser-compat-data", "web-features", … }` | dataset versions the minimums were computed with (US4-1, US4-3) |
| `browsers` | map BrowserId → ManifestBrowser | one entry per browser of the report |
| `where` | map FeatureId → `"file:line:column"` | one published location per limiting feature (R23) |
| `baseline` | `{ status, year? }` | as in the report |
| `suppressions` | `{ feature, reason }[]` | sorted by feature; empty when none |

**ManifestBrowser**: `{ minimum: Support | null, limitedBy: FeatureId[], partialSince?: Version,
couldRiseTo?: { version: Support, feature: FeatureId } }`, copied from the report's `BrowserMinimum`
(`codeMinimum` when present, which equals `minimum` because generation never inherits, R24).

Derivation: `createManifest(report)` is pure. `where[f]` = the first counting finding of `f` by location
order: its `generated` location if present, else `location`. `suppressions` = distinct `(feature, reason)`
of suppressed findings plus config suppressions with `matched > 0`.

## InheritedPackage (new)

One dependency with a valid manifest (R25–R27).

| Field | Type | Notes |
| --- | --- | --- |
| `package` | string | name, same pattern as `Origin.package` |
| `version` | string? | installed `package.json` `version` |
| `manifest` | string | root-relative POSIX path of the `package.json` it was read from |
| `used` | `manifest` \| `analysis` | `analysis` when the package's code is in the analysed output (R27) |
| `browsers` | map BrowserId → `Support \| null` | the manifest's minimums, for the report's browsers present in it |
| `limitedBy` | map BrowserId → FeatureId[] | the manifest's limiting features |
| `missingBrowsers` | BrowserId[] | report browsers absent from the manifest; contribute nothing |
| `datasets` | Datasets | from the manifest (US4-3) |
| `analyzed` | `source` \| `output` | from the manifest |
| `disagreements` | `{ browser, manifest, analysis, direction: "analysis-higher" \| "analysis-lower" }[]`? | only when `used = analysis` and values differ |

## Inherited (new report section)

| Field | Type | Notes |
| --- | --- | --- |
| `status` | `read` \| `disabled` \| `no-package-json` \| `not-installed` | R25 |
| `packages` | InheritedPackage[] | sorted by package |
| `withoutManifest` | string[] | resolved packages without `browserRequirements`, sorted |
| `invalid` | `{ package, version?, manifest, reason }[]` | manifests that failed validation; never used |
| `missing` | string[] | declared, non-optional dependencies that do not resolve |

## BrowserMinimum (changed)

| Field | Type | Change |
| --- | --- | --- |
| `minimum` | Support \| null | Now the maximum of `codeMinimum` and every inherited manifest with `used = manifest` (R26) |
| `codeMinimum` | Support \| null | **New.** Minimum from the analysed code alone; present when `inherited.status = read` |
| `limitedByPackages` | `{ package, version?, features: FeatureId[] }[]` | **New.** Manifests whose minimum equals `minimum`; sorted by package; may be the only cause (then `limitedBy` is empty) |
| `couldRiseTo` | `{ version, feature, package? }`? | **Changed.** `package` set when the value comes from a manifest |

## Report (changed)

| Field | Type | Change |
| --- | --- | --- |
| `schemaVersion` | string | `1.2.0` |
| `inherited` | Inherited | **New**, always present (`status: disabled` with empty lists when off) |
| `options` | `{ includePolyfilled, inheritDevDependencies }` | **Changed.** `inheritDevDependencies` added |
| `baseline` | `{ status, year? }` | Now merged with used manifests (weakest status, latest year) |

## Comparison (changed)

- Rows gain optional `inheritedCause: { package, version?, baseVersion?, minimum: Support | null,
  features: FeatureId[] }[]`: manifests whose minimum newly equals (raised) or no longer equals (lowered)
  the row's minimum.
- Different `inherited.status` or `options.inheritDevDependencies` between base and head: rows compare
  `codeMinimum ?? minimum` and `warnings` explains why (R28).
- `analysis-higher` disagreements in head that are not in base add a warning.

## TargetCheck (changed)

- Violations gain `packages: { package, version?, features }[]` when an inherited minimum breaks the target.

## Config (changed)

- `inherit?: boolean` (default `true`), `inheritDevDependencies?: boolean` (default `false`).

## Validation rules

- `inherited.status ≠ read` ⇒ `packages`, `withoutManifest`, `invalid`, `missing` are empty and no
  `BrowserMinimum` has `codeMinimum` or `limitedByPackages`.
- `used = analysis` ⇒ `analyzed.kind = output`.
- `limitedByPackages` non-empty ⇒ every listed package has `used = manifest` and
  `browsers[browser] = minimum`.
- A generated manifest validates against `manifest-1.json` and `createManifest(report).browsers[b].minimum`
  equals the report's `minimum` for every browser `b` (US4-1).
