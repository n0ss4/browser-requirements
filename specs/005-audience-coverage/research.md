# Research: Audience Coverage

## R1. Usage data (FR-002, FR-003, FR-009)

**Decision**: three audiences, one shape (`browserslist name + version → share`):

- `global` (default): `browserslist.usage.global`; recorded as `caniuse-lite <version>` (read from the
  installed `caniuse-lite/package.json`, resolved from browserslist).
- a country code (`ES`, `US`, two letters): loaded by browserslist (`coverage([], code)` loads
  `browserslist.usage[code]`); an unknown code is a usage error.
- a file path (anything else): JSON in browserslist's statistics format, `{ browser: { version: share } }`,
  optionally wrapped in `dataByBrowser`; recorded by its path relative to the project root. Invalid file →
  usage error (exit 2).

**Why**: browserslist is already a dependency, works offline, and its statistics format is what analytics
exporters (browserslist-ga and similar) already produce.

**Rejected**: parsing each analytics tool's export (many formats, out of scope); fetching data at run time
(constitution: offline).

## R2. Sorting usage into buckets (FR-001, SC-002)

For each entry `name version share`: map the name to a BCD browser (`fromBrowserslistName`). No mapping, or
a browser not in the report → **unknown**. Version: lower bound of a range; non-numeric (`all`, `TP`) →
unknown. Minimum `null` → covered; `unknown` → unknown; `not-supported` → not covered; otherwise covered
iff version ≥ minimum. Shares are percentages of the total of all entries (so files that don't sum to 100
still give covered + not covered + unknown = 100). Rounded to 2 decimals at the end; the parts are rounded
so they still sum to exactly 100 (largest remainder).

## R3. Recoveries (FR-005, SC-003)

For each counting feature: the minimum of every browser without it (the spec 004 R7 computation, moved to
`minimumWithout`), coverage with those minimums, minus coverage with the same computation and nothing
removed (not the report's rows, so both sides use the same rule). Keep positive ones, sort by share desc
then id; text shows 5, JSON all. Each carries the remedy's kind and confidence when the report has
remedies. Single removals only (combinations would be exponential; the top entry is the next step anyway).

## R4. Where it appears (FR-007)

- Report 1.5.0 `coverage` (always, with the default audience) — `analyze`, `check`, integrations' JSON.
- Text: after the Baseline line, `Covers 94.21% of global usage (caniuse-lite 1.0.30001830)`, then
  `Left out: Safari 1.20%, Safari on iOS 0.80%` (largest first, top 5) and `Most users recovered by:` lines
  (`Object.groupBy: 2.80% (polyfill, certain)`).
- Summary: `· 94.2% of global usage` in the parenthesis.
- Comparison 1.5.0 `coverage: { audience, base, head, change }` when both reports have coverage for the
  same audience and data; otherwise `warnings` gets a note. Markdown: `**Estimated impact:** −1.90% of
  global usage (94.21% → 92.31%)`.

## R5. Configuration (FR-002)

`usage` in the config file (string), `--usage` on `analyze` and `check`; integrations get it through the
config (their options extend it). A relative file path is resolved from the config file's directory (config)
or the working directory (CLI).
