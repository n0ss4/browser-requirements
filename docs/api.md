# Library API

Everything the CLI does is available from JavaScript and TypeScript. The package is ESM-only and ships its
own type definitions.

```bash
npm install --save-dev browser-requirements
```

```ts
import { analyze, analyzeOutput, checkTargets, compare, formatComparison, formatReport, loadConfig, resolveTargets } from 'browser-requirements';
// also exported: ConfigError, PathNotFoundError, REPORT_SCHEMA_VERSION
```

## `analyze(options): Promise<Report>`

Analyses files and returns a [report](reading-the-report.md#the-json-report).

```ts
const report = await analyze({ paths: ['src'] });

const safari = report.browsers.find((b) => b.browser === 'safari');
console.log(`Safari ${safari?.minimum} because of ${safari?.limitedBy.join(', ')}`);
// Safari 16 because of javascript.builtins.Array.toSorted
```

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `paths` | `string[]` | `['.']` when empty | Files or folders, relative to `root` or absolute |
| `root` | `string` | `process.cwd()` | Locations in the report are relative to this folder |
| `browsers` | `string[]` | config, then the 9 defaults | [Browser ids](configuration.md#browser-ids) |
| `kind` | `'source' \| 'output'` | `'source'` | `'output'` for [build output](build-output.md) |
| `ignore` | `string[]` | | Extra ignore globs, added to the config's |
| `config` | `Config \| string` | looked up | A configuration object, or the path to a config file |
| `includePolyfilled` | `boolean` | config, then `false` | Count polyfilled features |
| `inherit` | `boolean` | config, then `true` | Merge dependencies' [compatibility manifests](manifests.md) |
| `inheritDevDependencies` | `boolean` | config, then `false` | Also follow `devDependencies` when inheriting |
| `usage` | `string` | config, then `'global'` | Audience for [coverage](reading-the-report.md#coverage): `'global'`, a country code, or a statistics file relative to `root` |
| `css` | `'report' \| 'count' \| 'off'` | config, then `'report'` | [Stylesheets](css.md): own minimums in `report.styles`, counted like any feature, or not analysed |
| `html` | `'report' \| 'count' \| 'off'` | config, then `'report'` | [HTML pages](html.md): own minimums in `report.markup`, counted like any feature, or not analysed |

It throws `PathNotFoundError` (with the `path` as given) when a path doesn't exist, and `ConfigError` for an
invalid configuration or a malformed inline suppression. Files that can't be
parsed don't throw: they end up in `report.skipped`, and a dependency's invalid manifest ends up in
`report.inherited.invalid`.

## `analyzeOutput(options): Promise<Report>`

Analyses build output you already have in memory, for example inside your own build tool plugin. The
[build tool integrations](integrations.md) use it. The report is the one `analyze({ kind: 'output' })`
gives for the same files and maps on disk.

```ts
const report = await analyzeOutput({
  root: process.cwd(),
  units: [{ file: 'dist/main.js', code, map }],
  build: { tool: 'esbuild', excluded: [] }, // optional: becomes report.analyzed.build
});
```

`options` takes every `analyze` option except `paths` and `kind`, plus:

| Option | Type | Description |
| --- | --- | --- |
| `units` | `OutputUnit[]` | The emitted JavaScript files: `file` (path relative to `root`, POSIX, unique), `code`, and optionally `map` (source map JSON text or object; `null` means "no source map") and `mapDir` (the absolute folder the map's `sources` are relative to; default: the folder of `file`). Without `map`, the map is looked up on disk as for `analyze`. Optionally `modules`: the source modules the bundler put in the file (absolute or root-relative paths; virtual ids are ignored), used only when the file has no map, to recognise bundled polyfill packages and dependencies. |
| `build` | `BuildInfo` | `{ tool, environment?, excluded }`, copied to `report.analyzed.build`. |

Units are sorted by `file`, so the result doesn't depend on the order you pass them in. Two units with the
same `file` throw `ConfigError`.

## `formatReport(report, format, options?): string`

Turns a report into the CLI's text, JSON or one-line summary output.

```ts
process.stdout.write(formatReport(report, 'text', { details: true, color: false }));
fs.writeFileSync('report.json', formatReport(report, 'json'));
console.log(formatReport(report, 'summary'));
// ✓ Runs on Chrome 110+ · Edge 110+ · Firefox 115+ · Safari 16+ … (Baseline 2023 · limited by Array.prototype.toSorted)
```

`options` for `'text'`: `details` (like `--details`) and `color` (ANSI colours, off by default). For
`'summary'`: `color`, and `warnings`, extra lines shown under the summary (for example, targets not met).

## `compare(base, head): Comparison`

Compares two reports. It is pure: no files, no git.

```ts
const base = JSON.parse(fs.readFileSync('base.json', 'utf8'));
const head = await analyze({ paths: ['src'] });
const comparison = compare(base, head);

if (comparison.changed) {
  for (const b of comparison.browsers.filter((row) => row.direction !== 'unchanged')) {
    console.log(`${b.browser}: ${b.base} → ${b.head}`, b.cause.map((c) => c.feature));
  }
}
```

Each row of `comparison.browsers` has `browser`, `base`, `head`, `direction` (`'raised'`, `'lowered'` or
`'unchanged'`) and `cause`: the features responsible, with their findings. `comparison.errors` is
non-empty when a report is invalid (then `changed` is `false`, but don't treat that as "no change").
`comparison.warnings` notes differences such as different `includePolyfilled` settings.

Make both reports with the same `browsers`, otherwise browsers present on only one side show up as changes.

## `formatComparison(comparison, format): string`

`'text'`, `'markdown'` (the pull request comment) or `'json'`. Text and Markdown are empty strings when
nothing changed.

```ts
const markdown = formatComparison(comparison, 'markdown');
if (markdown) await postComment(markdown); // your own function
```

## `history(options): Promise<History>` and `formatHistory(history, format)`

The minimums at each commit that touched `paths`, oldest first, read from git without checking anything
out ([How the requirements moved](history.md)). Throws `HistoryError` outside a git repository.

| Option | Type | Default | |
| --- | --- | --- | --- |
| `paths` | `string[]` | `['.']` | As for `analyze` |
| `root` | `string` | `process.cwd()` | A directory inside the repository; paths are relative to it |
| `revision` | `string` | `'HEAD'` | Where the history ends |
| `max` | `number` | `20` | The newest commits analysed |
| `since` | `string` | | As `git log --since` |
| `browsers`, `ignore`, `includePolyfilled`, `config`, `usage`, `css`, `html` | | | As for `analyze`; `config` applies one file to every commit |

```ts
const result = await history({ paths: ['src'], max: 50 });
const raised = result.entries.filter((e) => e.changes.some((c) => c.direction === 'raised'));
console.log(formatHistory(result, 'markdown'));
```

## `analyzeUrl(address, options?): Promise<Report>`

Downloads a published page, its scripts and stylesheets, and analyses them as build output
([Checking a published site](sites.md)). Throws `FetchError` when the page can't be fetched; scripts and
stylesheets that can't be fetched are listed in `skipped`.

| Option | Type | Default | |
| --- | --- | --- | --- |
| `publicOnly` | `boolean` | `true` | Refuse addresses that resolve to private networks |
| `userAgent` | `string` | a current desktop Chrome | |
| `timeoutMs` | `number` | `10000` | Per file |
| `maxBytes` | `number` | `5000000` | Per file, after decompression |
| `maxFiles` | `number` | `60` | Scripts and stylesheets read |
| `maxTotalBytes` | `number` | `25000000` | For the whole site |
| `worksToday` | `boolean` | `true` | Features missing in a current browser are optional and don't count; partial support counts ([why](sites.md#a-site-that-works-today)) |
| `browsers`, `includePolyfilled`, `usage`, `css`, `html` | | | As for `analyze` |

```ts
const report = await analyzeUrl('example.com');
console.log(report.analyzed.url?.page, report.browsers.map((b) => `${b.browser} ${b.minimum}`));
```

## `resolveTargets(query, root, configTargets?): TargetSet`

Resolves browser targets the way `check` does: `query` if given, then `configTargets`, then the
browserslist config found from `root`, then `defaults`.

```ts
const targets = resolveTargets('safari >= 15.4, firefox >= 115', process.cwd());
// { query: 'safari >= 15.4, firefox >= 115', source: 'argument', browsers: [{ browser: 'firefox', version: '115' }, …] }

const fromProject = resolveTargets(undefined, process.cwd()); // uses .browserslistrc / package.json
```

## `checkTargets(report, targets): TargetCheck`

Compares a report's minimums with targets. Accepts a `TargetSet` or a browserslist query string.

```ts
const check = checkTargets(report, 'safari >= 15.4');
if (!check.met) {
  for (const v of check.violations) {
    console.error(`${v.browser} ${v.target} needs ${v.minimum}:`, v.findings.map((f) => `${f.location.file}:${f.location.line}`));
  }
  process.exitCode = 1;
}
```

`check.unknown` lists target browsers without data, which are never counted as met. Each violation has
`afterFixes` (`{ minimum, limitedBy, met }`): the minimum left if every certain polyfill were added.

## `loadUsage(audience, { root }): Usage` and `computeCoverage(report, usage): Coverage`

The share of an audience the minimums cover ([Coverage](reading-the-report.md#coverage)). `analyze` already
puts it in `report.coverage` (option `usage`); use these for another audience without re-analysing.

```ts
import { analyze, computeCoverage, loadUsage } from 'browser-requirements';

const report = await analyze({ paths: ['dist'], kind: 'output' });
for (const country of ['ES', 'US', 'JP']) {
  console.log(country, computeCoverage(report, loadUsage(country, { root: process.cwd() })).covered);
}
```

`loadUsage` throws `ConfigError` for an unknown country or an unreadable statistics file.

## `remedyFor(feature, context): Remedy` and `remediesFor(findings, coreJsInstalled): Remedy[]`

How to remove a feature from the requirements: the polyfill to import, whether it can be transpiled, or how
to guard it ([Fixes](reading-the-report.md#fixes)). Reports carry them in `report.remedies`; these functions
compute them for other findings. Pure.

```ts
import { remedyFor } from 'browser-requirements';

const remedy = remedyFor('javascript.builtins.Array.toSorted', { findings: [], installed: false });
// { kind: 'polyfill', confidence: 'certain', polyfill: { module: 'es.array.to-sorted',
//   import: "import 'core-js/actual/array/to-sorted';", packages: [], installed: false }, … }
```

## `loadConfig(path): Config` and `ConfigError`

Reads and validates a config file. Throws `ConfigError` with a readable message when it's invalid.

```ts
import { ConfigError, loadConfig } from 'browser-requirements';

try {
  const config = loadConfig('browser-requirements.config.json');
  const report = await analyze({ paths: ['src'], config });
} catch (error) {
  if (error instanceof ConfigError) console.error(error.message);
  else throw error;
}
```

## Compatibility manifests

Functions behind the [`manifest` command](cli.md#manifest). All are pure except `analyze`.

```ts
import { analyze, createManifest, manifestDiff, readManifest, writeManifest, manifestErrors, ManifestError } from 'browser-requirements';
import fs from 'node:fs';

const report = await analyze({ paths: ['dist'], kind: 'output', inherit: false });
const manifest = createManifest(report);                // agrees with the report by construction

const text = fs.readFileSync('package.json', 'utf8');
const stale = manifestDiff(readManifest(JSON.parse(text)), manifest); // [] when up to date
if (stale.length > 0) fs.writeFileSync('package.json', writeManifest(text, manifest));
```

| Function | Returns |
| --- | --- |
| `createManifest(report)` | The `Manifest` of the analysed code |
| `manifestErrors(value)` | Why a value is not a valid manifest (`[]` when valid); unknown properties are accepted |
| `readManifest(packageJson)` | The manifest of a parsed `package.json`, `null` without one; throws `ManifestError` when invalid |
| `writeManifest(text, manifest)` | The `package.json` text with `browserRequirements` set, formatting kept |
| `manifestDiff(published, computed)` | One line per difference (`safari: 15.4 → 16`), ignoring `generator.version` and key order |

## Runtime guard

Functions behind the [`guard` command](cli.md#guard), and the browser-side check.

```ts
import { analyze, createGuardData, guardDiff, guardScript } from 'browser-requirements';

const data = createGuardData(await analyze({ paths: ['dist'], kind: 'output' })); // agrees with the report
const script = guardScript(data);                                                 // the ES5 pre-app script
```

| Function | Returns |
| --- | --- |
| `createGuardData(report)` | The `GuardData` of the analysed code: minimums, limiting features and their tests |
| `guardErrors(value)` | Why a value is not valid guard data (`[]` when valid); unknown properties are accepted |
| `guardDiff(committed, computed)` | One line per difference (`safari: 16 → 17.4 (…)`), ignoring `generator.version` and key order |
| `guardScript(data)` | The self-contained pre-app script, safe to serve and to inline in a `<script>` element |

In the browser, `browser-requirements/browser` exports `checkBrowser(data, options?)`; see
[Telling users their browser is too old](runtime-guard.md#2-inside-the-app).

## Types and constants

```ts
import type {
  Report, Finding, BrowserMinimum, Comparison, TargetSet, TargetCheck, Config,
  Origin, Polyfill, UnmappedFile, Manifest, Inherited, InheritedPackage, BrowserId, FeatureId, Support, Version,
  OutputUnit, BuildInfo, BuildTool, ExcludedOutput, AnalyzeOptions, AnalyzeOutputOptions,
  GuardData, GuardBrowser, GuardFeature, GuardPaths, Remedy, AfterFixes, Coverage, Audience, Usage,
  History, HistoryEntry, HistoryChange, HistoryOptions,
} from 'browser-requirements';
import { REPORT_SCHEMA_VERSION, MANIFEST_SCHEMA_VERSION, GUARD_SCHEMA_VERSION, HISTORY_SCHEMA_VERSION } from 'browser-requirements'; // '1.8.0', '1.0.0', '1.2.0', '1.0.0'
```

The JSON schemas are exported too, for validating reports in other tools:

```ts
import reportSchema from 'browser-requirements/schemas/report-1.json' with { type: 'json' };
```

## Example: a custom check in a test suite

Keep a requirement as a test, next to your other tests:

```ts
// tests/browser-requirements.test.ts
import { analyze } from 'browser-requirements';
import { expect, it } from 'vitest';

it('keeps supporting Safari 15.4', async () => {
  const report = await analyze({ paths: ['src'], browsers: ['safari'] });
  const safari = report.browsers[0]!;
  expect(safari.minimum === null || Number.parseFloat(safari.minimum) <= 15.4, `limited by ${safari.limitedBy}`).toBe(true);
});
```

For a full gate with every target and location, prefer `check` in CI. See [CI and pull requests](ci.md).
