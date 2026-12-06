# Contract: Build Tool Integrations

Entry points are subpath exports of the `browser-requirements` package (research R3). Every entry point
exports a default function and a named `browserRequirements`, typed with
[`IntegrationOptions`](../data-model.md#integrationoptions).

| Entry point | Returns | Hosts |
| --- | --- | --- |
| `browser-requirements/vite` | Vite plugin | Vite 8 (and Vite-based Nuxt, SvelteKit, Astro, React Router) |
| `browser-requirements/rollup` | Rollup plugin | Rollup 4, Rolldown 1 |
| `browser-requirements/webpack` | webpack plugin (class instance) | webpack 5 |
| `browser-requirements/rspack` | Rspack plugin (class instance) | Rspack 2 |
| `browser-requirements/esbuild` | esbuild plugin | esbuild ≥ 0.25 |
| `browser-requirements/next` | Next.js adapter module | Next.js ≥ 16.5 (`adapterPath`) |

Bundlers are optional `peerDependencies`; importing an entry point never imports a bundler.

## Usage

```ts
// vite.config.ts
import { defineConfig } from 'vite';
import browserRequirements from 'browser-requirements/vite';

export default defineConfig({
  plugins: [browserRequirements({ check: true, dev: true })],
});
```

```js
// webpack.config.js (Rspack: 'browser-requirements/rspack', same options)
import BrowserRequirements from 'browser-requirements/webpack';
export default { plugins: [new BrowserRequirements({ summary: 'line' })] };
```

```js
// build.mjs
import * as esbuild from 'esbuild';
import browserRequirements from 'browser-requirements/esbuild';
await esbuild.build({ entryPoints: ['src/main.ts'], bundle: true, outdir: 'dist', plugins: [browserRequirements()] });
```

```js
// next.config.mjs
export default { adapterPath: import.meta.resolve('browser-requirements/next') };
// options and an optional delegate adapter: browser-requirements.config.json, field "next":
// { "summary": "line", "check": true, "adapter": "@vercel/next-adapter" }
```

Next.js loads adapters by path, so the adapter reads its options from the configuration file's `next`
object (added to the config schema, minor) instead of a function call. `adapter` names a module whose
`NextAdapter` hooks are called after ours (research R6).

## Behaviour

| Situation | Behaviour |
| --- | --- |
| Production build succeeds | Collect browser-facing JS outputs → one `analyzeOutput()` call per run → print summary → write `report` files → `manifest` → gate. |
| Build fails before output | Nothing printed, nothing added. |
| Dev server (`dev: true`) | Development warnings (research R10); no build summary. |
| Dev server (`dev: false`) / development build | No-op. |
| `enabled: false` or `BROWSER_REQUIREMENTS=off` | No-op, including no source-map changes. |
| Targets exceeded, `check` off | Summary shows the violations as warnings; build succeeds. |
| Targets exceeded, `check` on | Build fails; message = `check` text output (feature, broken target, location). |
| Integration throws, `check` off | Warning `browser requirements: analysis failed: <message>`; build succeeds. |
| Integration throws, `check` on | Build fails: `browser requirements could not be checked: <message>`. |
| Build emitted no maps | Maps generated internally and removed (research R4); build output unchanged. Not for Next.js. |

## Library API addition

```ts
import { analyzeOutput } from 'browser-requirements';

const report = await analyzeOutput({
  root: process.cwd(),
  units: [{ file: 'dist/main.js', code, map }],
  // same options as analyze(), except paths and kind
});
```

`analyzeOutput(options): Promise<Report>` — `options` = `AnalyzeOptions` without `paths`/`kind`, plus
`units: OutputUnit[]` and `build?: Report['analyzed']['build']`. The report is the one `analyze({ kind:
'output' })` would produce for the same files on disk (FR-003).

`formatReport(report, 'summary')` returns the one-line summary (research R7).

## CLI addition

`analyze` and `check` accept `--format summary`. Exit codes are unchanged.

```text
$ browser-requirements analyze dist --kind output --format summary
✓ Runs on Chrome 110+ · Edge 110+ · Firefox 115+ · Safari 16+ · Samsung Internet 21+ … (Baseline 2023 · limited by Array.prototype.toSorted)
```

## Development warning format

Terminal (once per feature per session):

```text
[browser-requirements] Array.prototype.toSorted in src/list/sort.ts:42:18 needs Safari 16 (target 15.4), Firefox 115 (target 102)
```

Browser console: the same text through `console.warn`, appended to the module that first used the feature.
Probable findings add `(probable: receiver type unknown)`. At dev-server start, once: `[browser-requirements]
development hints against <query> (<source>); production builds are authoritative.`
