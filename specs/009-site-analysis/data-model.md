# Data Model: Site Analysis

- **Report.analyzed.url** (1.8.0): `page` (after redirects), `userAgent`.
- **Finding.optional** (1.8.0): `missingIn` (browser ids). **ReportOptions.worksToday** (1.8.0).
- **SiteSummary** (API): `page`, `files`, `browsers[] { browser, name, minimum, because[] { feature, name,
  where? } }`, `baseline`, `coverage? { audience, covered, unknown }`, `styles?`, `markup?`, `skipped`,
  `counted`, `guarded`, `optional[] { name, missingIn }`, `datasets`, `tool`.
