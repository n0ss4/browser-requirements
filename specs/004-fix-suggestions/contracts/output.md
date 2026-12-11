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

One added line per failing browser: `Fix: 3 polyfills (certain), 1 transpile, 1 guard → Safari 18`.

## `analyze --details`

A `Fixes` section listing the remedy of each limiting feature.

## `compare --format markdown` (PR comment)

For each cause feature of a raised minimum, a `Fix:` cell or line with the same text as `check`, when the
head report has remedies.

## Library

```ts
import { remedyFor, remediesFor, afterFixes } from 'browser-requirements';
```

`remediesFor(report)` returns `Remedy[]` (what `report.remedies` holds); `remedyFor(feature, context)` one;
`afterFixes(report, violation)` the minimum after certain fixes.
