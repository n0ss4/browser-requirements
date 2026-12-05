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
