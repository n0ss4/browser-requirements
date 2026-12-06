# Data Model: Build Tool Integrations

The report, finding, configuration, target and manifest entities from spec 001
([data-model](../001-browser-requirements-report/data-model.md)) are reused unchanged. This feature adds
the entities below. Types are TypeScript; fields marked `?` are optional.

## OutputUnit (input to `analyzeOutput`)

One emitted JavaScript file, handed over by a build tool (research R1, R2).

| Field | Type | Rules |
| --- | --- | --- |
| `file` | `string` | Output path relative to `root`, POSIX separators. Unique within a call. |
| `code` | `string` | The emitted code, exactly as written (or as it would be written). |
| `map` | `string \| object \| null` | Source map v3 (JSON text or parsed). `null` → treated as "no source map" (unmapped warning, origin `unknown`). |
| `mapDir` | `string?` | Absolute directory the map's `sources` are relative to. Default: directory of `file`. |

Units are sorted by `file` before analysis, so results do not depend on the host's emit order.

## IntegrationOptions

Options accepted by every host (`browserRequirements(options)`) and by the Next.js adapter.

| Field | Type | Default | Meaning |
| --- | --- | --- | --- |
| *Config fields* | `browsers`, `targets`, `ignore`, `includePolyfilled`, `suppressions`, `inherit`, `inheritDevDependencies` | from config file | Same meaning and validation as the [configuration file](../../docs/configuration.md); inline values override the file field by field. |
| `config` | `string \| false` | looked up | Path to a config file; `false` = don't look one up. |
| `summary` | `'full' \| 'line' \| false` | `'full'` (`'line'` for Next.js) | What is printed after a production build. |
| `report` | `{ json?: string; text?: string; markdown?: string }` | none | Files to write, relative to the root. |
| `check` | `boolean \| string` | `false` | Gate (FR-011). A string is a browserslist query that overrides resolved targets. |
| `manifest` | `'write' \| 'check' \| false` | `false` | Library builds (FR-009). |
| `dev` | `boolean` | `false` | Development warnings (FR-017). |
| `include` / `exclude` | `string[]` | all browser-facing JS | Globs over output paths. |
| `enabled` | `boolean` | `true` | `false` (or `BROWSER_REQUIREMENTS=off`) makes the integration a no-op. |

Validation: unknown keys and wrong types throw `ConfigError` when the build starts, naming the key, as the
configuration file does.

## BuildRun

The state of one integration instance during one build invocation (internal).

| Field | Type | Notes |
| --- | --- | --- |
| `tool` | `BuildTool` | `'vite' \| 'rollup' \| 'rolldown' \| 'webpack' \| 'rspack' \| 'esbuild' \| 'next'` |
| `root` | `string` | Research R2. |
| `units` | `OutputUnit[]` | Collected from every browser-facing output of the run. |
| `excluded` | `ExcludedOutput[]` | Outputs not analysed and why. |
| `addedMaps` | `string[]` | Map files/assets the integration caused, removed after the analysis (R4). |

Lifecycle: **collecting** (per output/environment pass) → **analysing** (once, after the last
browser-facing pass of the run) → **reported** (summary printed, files written, gate applied). Rebuilds in
watch mode start a new BuildRun. Several passes in one run (client + SSR) produce one report (spec edge case).

## ExcludedOutput → `Report.analyzed.build.excluded[]`

| Field | Type | Notes |
| --- | --- | --- |
| `file` | `string` | Root-relative output path. |
| `reason` | `'server-output' \| 'not-javascript' \| 'excluded-by-option'` | Research R5, R9. |

## Report change (schema 1.3.0, minor)

`analyzed` gains an optional `build` object, present only when the report comes from an integration:

```ts
analyzed: {
  kind: 'source' | 'output';
  root: '.';
  files: number;
  build?: { tool: BuildTool; environment?: string; excluded: ExcludedOutput[] };
};
```

Everything else is identical to a CLI report on the same output (FR-003). Consumers that ignore unknown
fields are unaffected.

## DevWarning

One per feature per development session (FR-018).

| Field | Type | Notes |
| --- | --- | --- |
| `feature` | `FeatureId` | Dedupe key. |
| `name` | `string` | Display name. |
| `location` | `Location` | Original source position (source analysis, no map needed). |
| `confidence` | `'certain' \| 'probable'` | Probable warnings say so. |
| `broken` | `{ browser: BrowserId; target: Version; needs: Support }[]` | From `checkTargets` on a one-module report. |

Not emitted for guarded, suppressed, polyfilled (unless `includePolyfilled`) or within-target findings.
Targets are resolved once at dev-server start.
