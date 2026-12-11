# Quickstart validation: Runtime Guard

Runnable checks that prove the feature end to end. Fixture: `tests/fixtures/guard` (newest feature
`Array.prototype.toSorted`: Chrome 110, Firefox 115, Safari 16).

## Prerequisites

```bash
pnpm install && pnpm build
cd tests/fixtures/guard
```

## 1. Write and check the data (US2)

```bash
node ../../../dist/bin/cli.js guard src --write --script public/browser-guard.js
node ../../../dist/bin/cli.js guard src --check; echo $?          # 0
```

Expected: `browser-requirements.json` lists `safari` minimum `16` limited by
`javascript.builtins.Array.toSorted` with probe `["Array","prototype","toSorted"]`; minimums equal
`analyze src --format json` (SC-002). Running `--write` twice gives identical files.

Add `Object.groupBy(...)` to `src/main.ts`, run `--check` again: exit `1`, the changed browsers are listed
with `javascript.builtins.Object.groupBy`.

## 2. In-app check (US1)

```bash
pnpm vitest run tests/unit/browser-check.test.ts
```

Covers: current UA and all probes present → supported; `toSorted` removed from the fake global →
unsupported, `missing` = [`javascript.builtins.Array.toSorted`], `decidedBy` = [`features`]; Safari 15.4 UA →
unsupported, `needs` = `16`, `decidedBy` includes `identification`; unknown UA → supported unless a probe
fails; frozen iOS `OS 18_6` UA with a higher minimum → inconclusive identification.

## 3. Pre-app script (US3)

```bash
pnpm vitest run tests/unit/guard-script.test.ts
```

Covers: acorn parses the script at `ecmaVersion: 5`; under happy-dom with an old UA the marked element
loses `hidden`, `<html>` gets `browser-unsupported`, `[data-browser-needs="safari"]` reads `16`; with a
current UA nothing but the class changes (DOM snapshot); no marked elements → class only; the script's code
≤ 2 KB gzipped and the embedded data < 0.5 KB (SC-004).

## 4. Integrations and minimums (FR-004, SC-005)

```bash
pnpm vitest run tests/integration/guard-integrations.test.ts
```

Covers: `guard: 'write'` in the Vite and webpack fixtures writes the same file as `guard --kind output`
on that build; `guard: 'check'` fails the build when out of date; analysing the fixture app with
`checkBrowser` imported reports the same minimums as without it.
