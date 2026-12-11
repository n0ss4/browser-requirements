# Data Model: Fix Suggestions

## Remedy (report 1.4.0, `report.remedies[]`)

| Field | Type | Notes |
| --- | --- | --- |
| `feature` | FeatureId | unique in the list; sorted |
| `kind` | `"polyfill" \| "transpile" \| "guard"` | R2 |
| `confidence` | `"certain" \| "likely"` | R2 |
| `polyfill` | object, when `kind` is `polyfill` | `{ module?, import?, packages: string[], installed: boolean }`; `module` = core-js module (`es.array.to-sorted`), `import` = `import 'core-js/actual/array/to-sorted';`; both absent when only packages cover it |
| `transpile` | object, when `kind` is `transpile` | `{ by: "transpiler" \| "bundler", note?: string }` |
| `guard` | object, when `kind` is `guard` | `{ reason: "no-polyfill" \| "not-lowerable" }` |
| `example` | string, optional | a feature-detection test the analysis recognises (R6), for any kind: guarding is always an option |
| `inProject` | boolean | some counting finding is in the project's code |
| `dependencies` | string[] | sorted package names of findings in dependencies |
| `equivalent` | object, optional | `{ before, after, condition? }` (R5) |

Rules: exactly one of `polyfill` / `transpile` / `guard`, matching `kind`. Deterministic.

## Violation additions (`targetCheck.violations[]`)

| Field | Type | Notes |
| --- | --- | --- |
| `afterFixes` | `{ minimum: Support, limitedBy: FeatureId[], met: boolean }` | R7; `limitedBy` sorted; inherited packages' features are included |

## Data additions (`features.json`)

`polyfills.coreJsEntries: Record<module, entry>` (R1), generated; checked against
`core-js-compat/entries` in tests.
