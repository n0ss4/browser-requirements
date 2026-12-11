# Data Model: Requirements History

- **History**: `schemaVersion`, `tool`, `paths`, `revision`, `datasets`, `audience`, `truncated`, `entries`.
- **HistoryEntry**: `commit`, `date`, `subject`, `files`, `browsers[] { browser, minimum, limitedBy }`,
  `coverage?`, `changes[]`, `error?`. Oldest first.
- **HistoryChange**: `direction` (`raised` | `lowered`), `browsers[] { browser, from, to }`,
  `features[] { feature, name, location? }`.
