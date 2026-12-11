# Data Model: Site Analysis

- **Report.analyzed.url** (1.8.0): `page` (after redirects), `userAgent`.
- **SiteSummary** (API): `page`, `files`, `browsers[] { browser, name, minimum, because[] { feature, name,
  where? } }`, `baseline`, `coverage? { audience, covered, unknown }`, `styles?`, `markup?`, `skipped`,
  `counted`, `guarded`, `datasets`, `tool`.
