# Contract: Coverage in the outputs

```text
$ browser-requirements analyze src --usage stats.json
...
Baseline 2024 (widely available)
Covers 96.10% of your usage (stats.json)
  Left out: Safari 2.80%, Safari on iOS 1.10%
  Most users recovered by: Object.groupBy 2.80% (polyfill, certain), Array.prototype.toSorted 0.40% (polyfill, certain)
  Unknown: 0.00%
```

- `--usage <global|CC|file>` on `analyze` and `check`; config key `usage`. Exit 2 for an unknown country or
  unreadable file.
- Audience label: `global usage`, `usage in ES`, `your usage (stats.json)`; global and regions add the data
  version in parentheses.
- `Unknown` only when above 0.
- Summary: `(Baseline 2024 · limited by Object.groupBy · 96.1% of your usage)`.
- `compare --format markdown`: after the table, `**Estimated impact:** −1.90% of global usage (94.21% →
  92.31%)`; text: `Estimated impact: …`.
- Library: `loadUsage(audience, { root })`, `computeCoverage(report, usage)`.
