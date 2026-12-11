# Data Model: Audience Coverage

## Coverage (report 1.5.0, `report.coverage`)

| Field | Type | Notes |
| --- | --- | --- |
| `audience` | `{ kind: "global" \| "region" \| "file", name: string }` | `global`, `ES`, or the file path relative to the root |
| `data` | string | `caniuse-lite 1.0.30001830`, or `file` for a statistics file |
| `covered`, `notCovered`, `unknown` | number | percent, 2 decimals, sum 100 |
| `browsers` | `{ browser: BrowserId; notCovered: number }[]` | only browsers leaving users out, largest first |
| `recoveries` | `{ feature: FeatureId; share: number; kind?: Remedy["kind"]; confidence?: Remedy["confidence"] }[]` | share > 0, largest first |

## Comparison (1.5.0, `comparison.coverage`)

`{ audience, data, base: number, head: number, change: number }` (`change = head − base`, 2 decimals);
absent when either side lacks coverage or audiences/data differ (then a warning).

## Config

`usage?: string` — `global`, a two-letter country code, or a path to a statistics file.
