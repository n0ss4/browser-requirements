# Contract: Remedies in the outputs

## `check` text

Under each blocking feature, after its locations, one remedy line (and an equivalent line when known):

```text
✗ Safari 15: needs 18
    Document.startViewTransition (Safari 18)
      m.js:5:18  export const d = document.startViewTransition;
      fix: no polyfill. Guard it: if ('startViewTransition' in document) { … }, or require Safari 18
    Object.groupBy (Safari 17.4)
      m.js:2:18  export const b = Object.groupBy([1], String);
      fix (certain): import 'core-js/actual/object/group-by';
    Array.prototype.toSorted (Safari 16)
      m.js:1:18  export const a = [3,1].toSorted();
      fix (certain): import 'core-js/actual/array/to-sorted';  or [...arr].sort(cmp)
    private class fields (Safari 14.1)
      node_modules/pkg/index.js:3:3
      fix (likely): transpilable; pkg is probably not transpiled. webpack: exclude: /node_modules\/(?!(pkg)\/)/
    After these polyfills: Safari 18 (Document.startViewTransition)
```

- `fix (certain|likely):` — confidence in parentheses; guard lines carry none when nothing can be added.
- When `core-js` is not a dependency: `(install core-js)` is appended to the first polyfill line.
- An inherited package line: `from pkg@1.2.0's requirements: update or replace it, or require Safari N`.
- `After these polyfills:` only when at least one certain polyfill applies; `✓ would pass` when met.

## `check --format json`

`{ report, targetCheck }`: `report.remedies` (schema 1.4.0) and `targetCheck.violations[].afterFixes`.

## `check --format summary` and the plugins' gate

Each target warning ends with what the certain polyfills would do:
`Safari 18 exceeds target 15 (Document.startViewTransition) — 3 certain polyfills would leave 18` (or
`would pass`); nothing is added when no blocking feature has one.

## `analyze --details`

A `Fixes for the limiting features` section: the remedy of each feature in a `limitedBy`, for the first
browser it limits.

## `compare --format markdown` (PR comment)

A **How to fix** list after the table: one bullet per feature that raises a minimum, with the same text as
`check` and code in backticks, when the head report has remedies. The comparison JSON (1.4.0) carries
`cause[].remedy` for raised rows. A 1.3.0 base still compares.

## Library

```ts
import { remedyFor, remediesFor, checkTargets } from 'browser-requirements';
```

`remediesFor(findings, coreJsInstalled)` returns `Remedy[]` (what `report.remedies` holds, for the counting
findings); `remedyFor(feature, { findings, installed })` one. `checkTargets` sets `afterFixes` on each
violation.
