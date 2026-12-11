# Analysing your build

Your source code is not what users run. Between the two, your build:

- **rewrites modern syntax** for older browsers (optional chaining, class fields…), so a source scan can
  report requirements that no longer exist;
- **pulls in your dependencies**, which may use newer features than your own code, so a source scan
  misses them;
- **may include polyfills**, which make some features safe to use.

Analysing the build output gives you the truth about what ships.

> **Using Vite, Rollup, Rolldown, webpack, Rspack, esbuild or Next.js?** The
> [build tool integrations](integrations.md) are the easiest way: one plugin, and every production build
> ends with the minimums, with source maps handled for you. This page explains the analysis they run, and
> how to run it yourself with the CLI.

## Quick start

```bash
npm run build                                          # produce dist/ with source maps
npx browser-requirements analyze dist --kind output
```

```text
Minimum browser requirements (output, 1 file, BCD 8.1.12)

Browser  Minimum  Limited by                Where
Safari   15.4     Array.prototype.findLast  node_modules/late-dep/index.js:1:32 (late-dep 1.0.0)

Baseline 2022 (widely available)
Guarded: 0 · Suppressed: 0 · Polyfilled: 2 · Skipped files: 0
```

Here, your own code isn't the limit: the dependency `late-dep` (version 1.0.0) uses `findLast`, which
sets Safari's minimum to 15.4.

`--kind output` tells the tool it is looking at built files. It changes three things: it uses source
maps, it attributes findings to packages, and it applies the minified-code confidence rule described
[below](#minified-code).

## Source maps

With source maps, every finding points at your original file instead of a position in a minified bundle.
The tool looks for a map for each built file, in this order:

1. a `//# sourceMappingURL=` comment at the end of the file: either a path to a `.map` file (relative to
   the built file) or an inline `data:application/json;base64,…` map;
2. if there is no comment, a `<file>.map` next to the file (what "hidden" source maps produce).

Remote URLs (`https://…`) are never downloaded: analysis always runs offline.

Mapped findings keep both positions. In `--details`, the Notes column shows the built one
(`built at dist/assets/index-3f2a.js:1:4521`), and in JSON it is the `generated` field.

**Include the sources in your maps** (`sourcesContent`, the default in most bundlers). The tool uses them
to show the original line as the snippet, and to read
[inline suppressions](configuration.md#inline-suppressions) from your original code. Bundles usually
strip comments, so without `sourcesContent` inline suppressions can't be seen.

### Enabling source maps in your bundler

Don't deploy the maps: they contain your source code. Generate them for the analysis, preferably hidden
(not referenced from the bundles), and delete them or leave them out of the upload afterwards.

| Tool | Setting |
| --- | --- |
| Vite | `build: { sourcemap: true }` (or `'hidden'`) in `vite.config.ts` |
| webpack | `devtool: 'source-map'` (or `'hidden-source-map'`) |
| esbuild | `--sourcemap` (or `sourcemap: true` in the JS API) |
| Rollup | `output: { sourcemap: true }` |
| Next.js | `productionBrowserSourceMaps: true` in `next.config.js`, then analyse `.next/static` (Next.js serves these maps publicly: delete `.next/static/**/*.map` after the analysis) |
| Parcel | on by default for production builds |
| tsc | `"sourceMap": true` in `tsconfig.json` |

Example with Vite:

```ts
// vite.config.ts
import { defineConfig } from 'vite';

export default defineConfig({
  build: { sourcemap: 'hidden' }, // maps are written, but not referenced from the bundles
});
```

```bash
npx vite build
npx browser-requirements analyze dist/assets --kind output
```

Webpack-style source paths (`webpack://my-app/./src/index.ts`) and pnpm paths
(`node_modules/.pnpm/pkg@1.0.0/node_modules/pkg/…`) are understood.

## Dependencies

When a finding maps to a file inside `node_modules`, the report names the package:

```text
node_modules/late-dep/index.js:1:32 (late-dep 1.0.0)
```

- The **package name** comes from the path in the source map (the folder after the last `node_modules/`,
  including the scope, like `@scope/name`).
- The **version** is read from that package's `package.json` when it is installed where the path points.
  If it isn't (for example, you analyse a build on a machine without `node_modules`), only the name is shown.

In JSON, the finding's `origin` is `{ "type": "dependency", "package": "late-dep", "version": "1.0.0" }`.

Pull request comments name the package too, so a reviewer sees immediately that the minimum went up
because of a dependency upgrade, not because of new code.

## Polyfills

A polyfill makes a feature work in browsers that lack it, so features covered by one don't raise the
minimums. They are still listed, so you can check them.

The tool recognizes polyfills in two ways:

**Known packages**, from the source map (bundled files) or from `import`/`require` statements:

| Package | Recognized as |
| --- | --- |
| [core-js](https://github.com/zloirock/core-js) | Each module (`core-js/modules/es.array.to-sorted.js`), entry point (`core-js/actual/array/to-sorted`, `core-js/stable/object/group-by`) or whole entry (`core-js`, `core-js/stable`, `core-js/actual`, `core-js/full`) covers the matching features |
| [es-shims](https://github.com/es-shims) | Packages named after the feature: `array.prototype.tosorted`, `object.groupby`, `string.prototype.replaceall`… |
| Others | `whatwg-fetch`, `@ungap/structured-clone`, `abortcontroller-polyfill`, `intersection-observer`, `resize-observer-polyfill`, `url-polyfill` |

**Install patterns** in your own code, the usual shapes of a hand-written polyfill:

```js
if (!Array.prototype.at) Array.prototype.at = function (i) { /* … */ };
if (!('at' in Array.prototype)) { Array.prototype.at = /* … */ }
if (typeof Array.prototype.at !== 'function') Array.prototype.at = /* … */;
Array.prototype.at || (Array.prototype.at = /* … */);   // what minifiers turn the `if` into
Array.prototype.at ||= /* … */;
Object.defineProperty(Array.prototype, 'at', { value: /* … */ });
if (!globalThis.structuredClone) globalThis.structuredClone = /* … */; // also window. and self.
```

An unconditional assignment (`Array.prototype.at = f`) is *not* treated as a polyfill.

Both work when analysing source too, which helps when you import polyfills in an entry file.

**One polyfill covers the feature everywhere.** Polyfills change global objects, so once one runs, every
later use benefits. A `polyfills.js` chunk covers code in other chunks. The report names where the
polyfill was found, so you can check that it is really loaded on every page.

To count polyfilled features anyway (for example, to see what you'd need without them):

```bash
npx browser-requirements analyze dist --kind output --include-polyfilled
```

or set `"includePolyfilled": true` in the [configuration](configuration.md).

> Babel's `useBuiltIns: "usage"` adds core-js imports during the build, so analyse the build output (not
> the source) to see them.

## Files without a source map

A built file without a usable map is still analysed. Its findings stay at their position in the built
file, with origin `unknown`, and the report lists the file and the reason:

```text
Unmapped: 3 files analysed without a source map (findings shown at build locations, origin unknown)
  dist/dangling.js  source-map-not-found (dist/dangling.js.map)
  dist/invalid.js   invalid-source-map (unsupported source map version 2)
  dist/nomap.js     no-source-map
```

| Reason | What happened | Fix |
| --- | --- | --- |
| `no-source-map` | No `sourceMappingURL` comment and no `<file>.map` next to the file | Enable source maps in your bundler |
| `source-map-not-found` | The comment points to a file that doesn't exist, or to a remote URL | Keep the `.map` files next to the bundles when analysing |
| `invalid-source-map` | The map isn't valid JSON, isn't version 3, or can't be decoded | Regenerate it; check that nothing rewrote it |

Unmapped files never make the command fail. Their minimums are still correct, but you can't tell your
code from a dependency's.

## Minified code

Minifiers rename variables, so a call like `t.toSorted(…)` gives no clue about what `t` is. When
analysing source, the tool would mark it *probable* and not count it. In build output that would hide
almost every requirement coming from dependencies, so one extra rule applies:

> In `--kind output`, a method call counts as **certain** when its name is a compound camelCase name
> (`toSorted`, `findLast`, `replaceAll`, `padStart`) that belongs to a single built-in.

`Array` and typed arrays count as one built-in here, since they share these methods. Names shared by
several built-ins (`at`, `includes`, `slice`) and single-word names (`push`, `then`, `with`, `dispose`)
stay probable, because they are common in application code too. A custom method with a distinctive
built-in name (say, your own `toSorted()`) would be counted. If that happens,
[suppress it](configuration.md#ignoring-findings).

## Tips

- **Analyse only what runs in the browser.** Point the tool at the client bundle folder
  (`dist/assets`, `.next/static`), not at server bundles.
- **Exclude vendor files you don't ship** with `--ignore "dist/legacy/**"`.
- **Analyse source and output in CI.** Source analysis is fast and works on every pull request without a
  build. Output analysis catches dependencies. The [GitHub Action](ci.md) can do either.
