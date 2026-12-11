# Quickstart: Fix Suggestions

1. `pnpm build`
2. In a scratch folder, a file with `[3,1].toSorted()`, `Object.groupBy([1], String)`,
   `document.startViewTransition` and a private class field; run
   `browser-requirements check . --targets "safari >= 15"`.
   Expect: a certain core-js import for `toSorted` and `groupBy` (with `[...arr].sort(cmp)` for
   `toSorted`), a guard suggestion for `startViewTransition`, "transpilable" for the private field, and
   `After these polyfills: Safari 18 (Document.startViewTransition)`.
3. Add the two suggested imports and `core-js` to a copy; re-run: those two features no longer block, and
   the minimum equals the "after" line of step 2.
4. `--format json`: `report.schemaVersion` is `1.4.0`, `report.remedies` has one entry per feature,
   `targetCheck.violations[0].afterFixes` matches.
5. Run `compare` with a 1.3.0 base report: works, no suggestions for features from the base.
6. `git status` in the scratch project: unchanged apart from the files you edited (FR-012).
