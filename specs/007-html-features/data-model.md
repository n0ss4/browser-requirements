# Data Model: HTML Features

- **HTML feature**: a `Feature` of kind `html`, id `html.elements.*` or `html.global_attributes.*`.
- **Finding**: unchanged shape; `confidence: certain`, `guarded: false` (HTML has no feature detection).
- **Report.markup** (1.7.0): `{ browsers: BrowserMinimum[] }`, the minimums of HTML findings alone, present
  in `report` mode when there are HTML findings.
- **ReportOptions.html** (1.7.0): `report` | `count`.
- **Remedy.guard.reason**: adds `html-ignored`.
- **GuardFeature.kind** (guard data 1.2.0): adds `html`, never probed.
- **Config.html**: `report` | `count` | `off`.
