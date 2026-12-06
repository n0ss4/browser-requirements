# Quickstart: validating Milestone 1 (US1 + US2)

Runnable scenarios that prove the milestone works end to end. Formats are defined in
[contracts/](contracts/); entities in [data-model.md](data-model.md).

## Prerequisites

- Node.js 22.12+ and pnpm 10
- A clone of this repository

```bash
pnpm install
pnpm generate:data     # regenerates src/data/generated/features.json from BCD + web-features
pnpm build
pnpm test              # unit + fixture + integration tests (Vitest)
```

## Scenario 1: the incident (US1, SC-001)

```bash
node dist/bin/cli.js analyze tests/fixtures/incident
```

Expected:

- Chrome ≥ 110, Edge ≥ 110, Firefox ≥ 115, Safari ≥ 16, Safari on iOS ≥ 16, Samsung Internet ≥ 21,
  each limited by `Array.prototype.toSorted` at `app.js:3`.
- `Object.groupBy` (inside `if ('groupBy' in Object)`) listed as guarded; it does not raise Safari to 17.4.
- `toSorted` inside the string and the comment does not appear anywhere.
- Exit code 0.

## Scenario 2: probable findings (US1-4, Clarification Q1)

```bash
node dist/bin/cli.js analyze tests/fixtures/probable --details
```

Expected: `list.toSorted()` on a function parameter is labelled probable; headline minimums ignore it;
the output shows "could rise to Safari 16".

## Scenario 3: JSON report is valid and deterministic (FR-016, FR-019)

```bash
node dist/bin/cli.js analyze tests/fixtures/incident --format json --output /tmp/a.json
node dist/bin/cli.js analyze tests/fixtures/incident --format json --output /tmp/b.json
cmp /tmp/a.json /tmp/b.json && echo identical
```

Expected: `identical`; both validate against [report.schema.json](contracts/report.schema.json)
(the test suite checks this); `datasets` records the BCD and web-features versions.

## Scenario 4: comparison between revisions (US2-1..3)

```bash
node dist/bin/cli.js analyze tests/fixtures/compare/base --format json --output /tmp/base.json
node dist/bin/cli.js analyze tests/fixtures/compare/head --format json --output /tmp/head.json
node dist/bin/cli.js compare /tmp/base.json /tmp/head.json --format markdown
node dist/bin/cli.js compare /tmp/base.json /tmp/base.json --format markdown | wc -c
```

Expected: the first `compare` prints the marker and "Safari 15.4 → 16" (plus the other raised browsers)
caused by `toSorted` with its location; comparing a report with itself prints nothing (`0`).

## Scenario 5: target check and suppressions (US2-4, US2-5)

```bash
node dist/bin/cli.js check tests/fixtures/incident --targets "safari >= 15"; echo "exit $?"
node dist/bin/cli.js check tests/fixtures/suppressed --targets "safari >= 15"; echo "exit $?"
```

Expected: the first exits 1 naming `toSorted`, Safari 15 and the location; the second (same code with an
inline `browser-requirements-ignore` and a reason) exits 0 and still lists the suppression and its reason.
A suppression without a reason exits 2.

## Scenario 6: performance (SC-004)

```bash
pnpm bench   # downloads typescript@5.9 lib/typescript.js (9.1 MB) into a temp dir and analyses it
```

Expected: completes in well under 60 s (spike: ~1 s); no false positives for `reportError`,
`Error.captureStackTrace` or `Error.stackTraceLimit` (research R3, R6, R7).

## Scenario 7: GitHub Action (FR-008a)

On a test repository using the [example workflow](contracts/github-action.md): a PR adding `toSorted`
gets one comment "Safari 15.4 → 16 …"; pushing a commit that removes it deletes the comment; a PR that
changes no features gets no comment.

---

# Milestone 3: validating User Story 3 (analyze what ships)

Fixture: `tests/fixtures/ship/` — a small app whose TypeScript source uses optional chaining and
`toSorted`, with a dependency fixture package `node_modules/late-dep` that uses `findLast`, a
`core-js/actual/array/to-sorted` import, and a hand-written `if (!Array.prototype.at) Array.prototype.at = …`
polyfill. A committed `dist/` holds its esbuild bundle (`--bundle --minify --sourcemap --target=es2019`)
plus copies without a map, with a dangling `sourceMappingURL` and with an invalid map. Shapes are in
[data-model.md](data-model.md) (Milestone 3 changes).

## Scenario 8: lowered syntax does not count (US3 scenario 1)

```bash
node dist/bin/cli.js analyze tests/fixtures/ship/dist --kind output --format json
```

Expected: no finding for `javascript.operators.optional_chaining`; `analyzed.kind` is `output`.

## Scenario 9: dependency attribution (US3 scenario 2, FR-012)

Same command. Expected: a certain finding for `Array.prototype.findLast` (FR-005 output exception: unknown
minified receiver, Array/TypedArray family) at `node_modules/late-dep/index.js:<line>:<col>` with
`origin: { type: "dependency", package: "late-dep", version: "1.0.0" }` and a `generated` location in
`dist/main.js`. Project findings point at `src/*.ts` with `origin.type = "project"`.

## Scenario 10: polyfills (US3 scenario 3, FR-013)

Same command. Expected:

- `polyfills` lists `javascript.builtins.Array.toSorted` via `package` (`core-js`) and
  `javascript.builtins.Array.at` via `pattern` with the location of the `if (!Array.prototype.at)` line.
- Findings of those features are marked `polyfilled` and do not set any minimum.
- With `--include-polyfilled`, Safari rises to 16 (`toSorted`) and `options.includePolyfilled` is `true`.

## Scenario 11: files without a usable map (Clarification Q3)

```bash
node dist/bin/cli.js analyze tests/fixtures/ship/dist-unmapped --kind output
```

Expected: exit code 0; findings at build locations with origin `unknown`; `unmapped` lists one file per
reason (`no-source-map`, `source-map-not-found`, `invalid-source-map`), and the text output prints them
after the table.

## Scenario 12: performance with maps (SC-004)

```bash
pnpm bench
```

Expected: the minified typescript.js run (with a generated map) still completes well under 60 s, and the
benchmark prints how many findings became certain under the output rule (research R20).

---

# Milestone 4: validating User Story 4 (compatibility manifest)

Fixtures under `tests/fixtures/manifest/` (shapes in [data-model.md](data-model.md), Milestone 4 changes;
format in [contracts/manifest-spec.md](contracts/manifest-spec.md)):

- `lib/`: a library `list-utils@2.0.0` whose `dist/index.js` uses `toSorted`; its `package.json` has no
  manifest yet. `lib-stale/`: the same library with an outdated `browserRequirements` (Safari 15.4).
- `app/`: an application using `Array.prototype.at` (Safari 15.4), with committed `node_modules`:
  - `list-utils` (dependency) with a manifest computed with an **older** BCD (`7.2.0`): Safari 16,
    `toSorted`;
  - `plain-dep` (dependency, no manifest) depending on `deep-dep`, whose manifest lists only Chrome 117 and
    Firefox 119 (`Object.groupBy`);
  - `bad-lib` (dependency) with `schemaVersion: "2.0.0"`;
  - `dev-only` (devDependency) with a manifest saying Safari 18;
  - `missing-dep` declared in `dependencies` but not installed.
- `bundled/`: an app whose committed esbuild bundle (built by `pnpm fixtures:ship`) includes
  `lagging-lib` (manifest Safari 15, bundled code uses `findLast`, Safari 15.4) and one old function of
  `shaken-lib` (manifest Safari 17.4), and declares `external-lib` (manifest Safari 16) which is not
  bundled.

## Scenario 13: generate a manifest (US4-1, FR-014)

```bash
node dist/bin/cli.js manifest tests/fixtures/manifest/lib/dist --kind output
(cd tests/fixtures/manifest/lib && node ../../../../dist/bin/cli.js analyze dist --kind output --format json --output /tmp/lib.json)
node dist/bin/cli.js manifest --report /tmp/lib.json
```

Expected: both `manifest` commands print the same JSON; it validates against
[manifest.schema.json](contracts/manifest.schema.json); `browsers.safari` is
`{ "minimum": "16", "limitedBy": ["javascript.builtins.Array.toSorted"] }` and every browser's `minimum`
equals the report's; `datasets` equals the report's; `where` points at `dist/index.js`, relative to the
package root even when `manifest` runs from the repository root (`--report` keeps the report's locations,
so that report is made from the package folder).

## Scenario 14: write and check the manifest (FR-014, R24)

```bash
cp -r tests/fixtures/manifest/lib /tmp/lib && cd /tmp/lib
node "$OLDPWD/dist/bin/cli.js" manifest dist --kind output --check; echo "exit $?"   # 1: missing
node "$OLDPWD/dist/bin/cli.js" manifest dist --kind output --write
node "$OLDPWD/dist/bin/cli.js" manifest dist --kind output --check; echo "exit $?"   # 0
git diff --no-index "$OLDPWD/tests/fixtures/manifest/lib/package.json" package.json
cd "$OLDPWD" && node dist/bin/cli.js manifest tests/fixtures/manifest/lib-stale/dist --kind output --check; echo "exit $?"
```

Expected: exit 1, then 0; the diff only adds the `browserRequirements` key (indentation and other keys
unchanged); the stale library exits 1 and names `safari: 15.4 → 16`.

## Scenario 15: inherit dependencies' minimums (US4-2, US4-3, FR-015)

```bash
cd tests/fixtures/manifest/app && node ../../../../dist/bin/cli.js analyze src --details; cd -
```

Expected:

- Chrome 117 and Firefox 119 limited by `deep-dep` (manifest, `Object.groupBy`), found through
  `plain-dep`; Safari 16 limited by `list-utils 2.0.0 (manifest, BCD 7.2.0)`; the app's own `at` appears as
  the code minimum (Safari 15.4).
- `deep-dep` lists Safari and the other browsers as missing from its manifest; they are not raised by it.
- `bad-lib` is under "Invalid manifests" (unsupported schemaVersion) and changes nothing; `plain-dep` is
  counted among dependencies without a manifest; `missing-dep` is reported as missing; `dev-only` is
  ignored.
- JSON: `inherited.status = "read"`, `codeMinimum` on each browser, `limitedByPackages` on Chrome, Firefox
  and Safari; the report validates against schema 1.2.0.
- `--inherit-dev-dependencies` raises Safari to 18 (`dev-only`); `--no-inherit` gives Safari 15.4 and
  `inherited.status = "disabled"`.

## Scenario 16: bundled and declared dependency (US4-4)

```bash
cd tests/fixtures/manifest/bundled && node ../../../../dist/bin/cli.js analyze dist --kind output --details; cd -
```

Expected (dependencies are resolved from `tests/fixtures/manifest/bundled/package.json`):

- `lagging-lib`: `used: "analysis"`, disagreement `analysis-higher` on Safari (analysis 15.4, manifest
  15), printed as a warning; its `findLast` finding sets the minimum, not its manifest.
- `shaken-lib`: `used: "analysis"`, `analysis-lower` disagreement, shown only in `--details`/JSON; its
  manifest's Safari 17.4 does not raise the minimum.
- `external-lib`: `used: "manifest"`; its Safari 16 is merged.

## Scenario 17: comparisons and target checks with inherited minimums (R28)

```bash
cd tests/fixtures/manifest/app
CLI=../../../../dist/bin/cli.js
node $CLI analyze src --format json --output /tmp/head.json
node $CLI analyze src --no-inherit --format json --output /tmp/base.json
node $CLI compare /tmp/base.json /tmp/head.json --format markdown
node $CLI check src --targets "safari >= 15.4"; echo "exit $?"
cd -
```

Expected: the comparison is empty (code minimums are equal) and its JSON carries a warning that the
reports used different inheritance; `check` exits 1 naming `list-utils 2.0.0` and `toSorted` for Safari.
A unit fixture with two reports that both read manifests, where `list-utils` moves from 1.4.0 (Safari 15.4)
to 2.0.0 (Safari 16), reports "Safari 15.4 → 16" with `inheritedCause` naming both versions.

## Scenario 18: performance with inheritance (SC-004)

```bash
pnpm bench
```

Expected: unchanged limits; the benchmark also prints the time spent resolving dependencies and reading
manifests for the repository's own installed `node_modules` (expected well under one second).
