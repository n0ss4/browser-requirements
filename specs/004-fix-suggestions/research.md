# Research: Fix Suggestions

Decisions taken while planning [spec.md](spec.md). Each has the decision, why, and what was rejected.

## R1. Which core-js entry to suggest (FR-003, SC-002)

**Decision**: at data generation, for every core-js module in the polyfill table, pick from
`core-js-compat/entries` the entries under `core-js/actual/` that load it, and keep the narrowest: fewest
modules, then entries without `/virtual/` or `/instance/` (those return helpers and are meant for other
uses), then the shortest path, then alphabetical. Store it as `polyfills.coreJsEntries[module]`. The
suggested line is `import '<entry>';`. A module no `actual` entry loads (none today) falls back to
`core-js/modules/<module>.js`.

Examples (core-js 3.51): `es.array.to-sorted` → `core-js/actual/array/to-sorted`; `es.object.group-by` →
`core-js/actual/object/group-by`; `web.structured-clone` → `core-js/actual/structured-clone`.

**Why**: `actual` covers stable features and finished proposals, which is what the dataset reports. The
entry table is core-js's own, versioned and already a devDependency; checking every suggested entry
against it is a dataset-wide test. Narrowest keeps bundles small.

**Rejected**: `core-js/stable/...` (misses finished proposals still in `actual`); deriving paths from
module names by string rules (wrong for e.g. `es.array.iterator`); `core-js/modules/...` everywhere
(internal paths, discouraged by core-js for direct use).

## R2. Remedy precedence and confidence (FR-001, FR-002, FR-006)

**Decision**: for a feature, in order:

1. **Curated syntax table** (R3): lowerable → `transpile` (`likely`); not lowerable → `guard`
   (`certain` that nothing can be added). Regular-expression flags and `BigInt` are syntax here even
   though their ids are under `builtins`: core-js's `es.regexp.dot-all` fixes the constructor, not
   literals, so a literal `/./s` is not fixed by it.
2. **core-js module** covering the feature → `polyfill`: `certain` for `es.*` modules, `likely` for
   `web.*` modules (web polyfills, such as `structuredClone`, cover common cases, not every input).
3. **Reviewed package only** (the hand-reviewed list in `scripts/lib/build-polyfills.ts`) →
   `polyfill`, `likely`, with `import '<package>';`.
4. Otherwise → `guard`, `certain` that no polyfill is known to the tool.

Alternatives listed next to a polyfill are only reviewed packages. The rest of the package table is
derived from feature names (es-shims naming) to *recognise* imports; a derived name may not exist on npm,
so it is never suggested.

**Why**: the order puts the most precise evidence first; confidence says whether the tool's own data
proves the remedy works.

## R3. Syntax lowerability table (FR-006, FR-014)

**Decision**: `src/data/remedies.ts` classifies each syntax feature id the detectors emit (26 today; a
test fails when a detector emits one that is not classified):

| Feature | Lowerable | Note |
| --- | --- | --- |
| private class fields, methods, `#x in obj`, public and static class fields, static blocks | yes | |
| optional chaining, nullish coalescing, logical assignment (`&&=`, `\|\|=`, `??=`), exponentiation, numeric separators, object spread, optional catch binding | yes | |
| async functions | yes | needs a generator runtime below ES2015 |
| async generators | yes | Babel; esbuild cannot lower them below ES2018 |
| `using` declarations | yes | Babel and esbuild; needs `Symbol.dispose` (core-js) |
| RegExp `s` flag | yes | Babel only |
| RegExp `v` flag | yes | Babel only, for most patterns |
| hashbang comments, `import.meta`, import attributes | bundler | removed or replaced by bundlers |
| top-level await | no | |
| RegExp `d` flag (`hasIndices`) | no | |
| `BigInt` (literals) | no | |

`bundler` is reported as `transpile` with the note that the bundler, not the transpiler, removes it.

**Why**: no dataset records transpiler capabilities. The table holds no browser versions (principle
III); it is small, documented by the transpilers, and tested for coverage.

## R4. Where the finding is, and which build-tool option (FR-005)

**Decision**: a remedy records `inProject` (some counting finding has origin `project`) and
`dependencies` (sorted package names of dependency origins). The text output then advises:

- in the project: make the transpiler's targets include the failing browser;
- in dependencies, by `report.analyzed.build.tool`:
  - webpack / Rspack: loaders usually `exclude: /node_modules/`; include the package
    (`exclude: /node_modules\/(?!(pkg)\/)/`);
  - Next.js: `transpilePackages: ['pkg']`;
  - Vite: dependencies are lowered to `build.target`; set it, or use `@vitejs/plugin-legacy`;
  - Rollup / Rolldown: the Babel plugin's `exclude` / `include`;
  - esbuild: `target` applies to dependencies too; set it;
  - unknown (source analysis): the webpack and Next.js options, as the common cases.

**Why**: origins are already computed per finding (source maps for output). The advice is text only
(policy FR-002a).

## R5. Exact older equivalents (FR-011)

**Decision**: a curated list, each exactly equivalent under the stated condition:

| Feature | Before | After | Condition |
| --- | --- | --- | --- |
| `Array.prototype.at` | `arr.at(i)` | `arr[i < 0 ? arr.length + i : i]` | integer `i` |
| `String.prototype.at` | `str.at(i)` | `str[i < 0 ? str.length + i : i]` | integer `i` |
| `Array.prototype.toSorted` | `arr.toSorted(cmp)` | `[...arr].sort(cmp)` | |
| `Array.prototype.toReversed` | `arr.toReversed()` | `[...arr].reverse()` | |
| `Object.hasOwn` | `Object.hasOwn(o, k)` | `Object.prototype.hasOwnProperty.call(o, k)` | |

Not included: `structuredClone` (JSON round-trips differ), `replaceAll` (`split/join` differs on `$`
patterns), `findLast` (index argument differs), `with` (range errors differ).

## R6. Guard examples (FR-007, SC-003)

**Decision**: generated from the feature id in a form `guards.ts` recognises: static member
`typeof Object.groupBy === 'function'`; prototype member `'toSorted' in Array.prototype`; global
`typeof structuredClone !== 'undefined'`; Web API member of `Document` / `Window` / `Navigator`
`'startViewTransition' in document` (instance objects); other members no example (text says to test the
member before use). For syntax that cannot be lowered, no detection is possible in the same file: the
text suggests loading that code with a dynamic `import()` behind a check, or the runtime guard's pre-app
script. A test wraps fixture uses in each example and checks they analyse as guarded.

## R7. Minimum after fixes (FR-009, SC-004)

**Decision**: for each violation, recompute the browser's minimum from the counting features minus those
whose remedy is `polyfill` and `certain`, plus the minimums of inherited packages (their features are
not ours to polyfill). Unknown support anywhere keeps `unknown`. Result: `afterFixes: { minimum,
limitedBy }` on the violation, and `met` (whether the target would pass).

**Why**: tells the team whether the cheap fixes are enough, without guessing about transpiler config.

## R8. Installed polyfill library (FR-004)

**Decision**: `analyze` reads the root `package.json` (already read for inheritance) and sets
`polyfill.installed` when `core-js` is in `dependencies` or `devDependencies`.

## R9. Schema and outputs (FR-010)

**Decision**: report schema 1.4.0 adds optional `remedies: Remedy[]`, one per distinct counting feature,
sorted by feature. Older reports have none, and every output treats that as "no suggestions" (the
comparison of a 1.3 base with a 1.4 head works). `targetCheck` (not covered by a schema) gains
`violations[].afterFixes`. `analyze --details` prints remedies for limiting features; plain `analyze`
does not.
