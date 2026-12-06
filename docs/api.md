# Library API

Everything the CLI does is available from JavaScript and TypeScript. The package is ESM-only and ships its
own type definitions.

```bash
npm install --save-dev browser-requirements
```

```ts
import { analyze, checkTargets, compare, formatComparison, formatReport, loadConfig, resolveTargets } from 'browser-requirements';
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

It throws `PathNotFoundError` (with the `path` as given) when a path doesn't exist, and `ConfigError` for an
invalid configuration or a malformed inline suppression. Files that can't be
parsed don't throw: they end up in `report.skipped`, and a dependency's invalid manifest ends up in
`report.inherited.invalid`.

## `formatReport(report, format, options?): string`

Turns a report into the CLI's text or JSON output.

```ts
process.stdout.write(formatReport(report, 'text', { details: true, color: false }));
fs.writeFileSync('report.json', formatReport(report, 'json'));
```

`options` applies to `'text'`: `details` (like `--details`) and `color` (ANSI colours, off by default).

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

`check.unknown` lists target browsers without data, which are never counted as met.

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

## Types and constants

```ts
import type {
  Report, Finding, BrowserMinimum, Comparison, TargetSet, TargetCheck, Config,
  Origin, Polyfill, UnmappedFile, Manifest, Inherited, InheritedPackage, BrowserId, FeatureId, Support, Version,
} from 'browser-requirements';
import { REPORT_SCHEMA_VERSION, MANIFEST_SCHEMA_VERSION } from 'browser-requirements'; // '1.2.0', '1.0.0'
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
