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
