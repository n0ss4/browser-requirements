# Data Model: CSS Features

- **Feature** (existing): new `kind: "css"`. `name` as written in CSS: `aspect-ratio`, `display: grid`,
  `:has()`, `::backdrop`, `CSS nesting`, `@container`, `@media (prefers-color-scheme)`,
  `@media range syntax`, `@supports selector()`, `color-mix()`, `dvh, dvw… units`.
- **Finding** (existing): unchanged shape; `feature` starts with `css.`; `confidence` is `certain`.
- **Report.options.css** (new, optional): `"report" | "count"`. Absent in older reports (no CSS findings).
- **Report.styles** (new, optional): `{ browsers: BrowserMinimum[] }`, present in `report` mode when CSS
  findings exist: the minimums of the CSS findings alone.
- **Config.css** (new): `"report" | "count" | "off"`, default `"report"`.
- **GuardFeature.kind**: adds `"css"` (no probe).
