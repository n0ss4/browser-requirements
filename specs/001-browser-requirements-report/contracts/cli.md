# CLI Contract: `browser-requirements`

Human-readable output goes to stdout, diagnostics to stderr. Colours follow `NO_COLOR` / `FORCE_COLOR`.
Output is deterministic for the same input, configuration and tool version.

## Exit codes

| Code | Meaning |
| --- | --- |
| 0 | Success (for `check`: all targets met) |
| 1 | `check` only: at least one target not met |
| 2 | Usage or configuration error (bad flag, a path that does not exist, invalid config, suppression without reason, unreadable report) |
| 3 | Unexpected internal error |

Files that cannot be parsed never cause a non-zero exit; they are listed under `skipped`.

## `browser-requirements analyze [paths...]`

Computes the minimum browser requirements of the given files or directories (default: `.`).

| Option | Default | Description |
| --- | --- | --- |
| `--format <text\|json>` | `text` | Output format; `json` follows [report.schema.json](report.schema.json) |
| `--output <file>` | stdout | Write the report to a file |
| `--browsers <ids>` | default list (research R11) | Comma-separated BCD browser ids |
| `--kind <source\|output>` | `source` | What is being analysed (FR-011); recorded in the report |
| `--config <file>` | `browser-requirements.config.json` in the root, if present | Configuration file ([config.schema.json](config.schema.json)) |
| `--ignore <glob>` | — | Extra ignore globs (repeatable); `node_modules` and `.git` are always ignored in `source` mode |
| `--details` | off | Text format only: show the next limiting features and all findings per browser |
| `--include-polyfilled` | off (config `includePolyfilled`) | Count features covered by a recognized polyfill (M3, FR-013) |
| `--no-inherit` | inherit on (config `inherit`) | Do not merge compatibility manifests published by dependencies (M4, FR-015) |
| `--inherit-dev-dependencies` | off (config `inheritDevDependencies`) | Also follow the analysed package's `devDependencies` when inheriting (M4) |

### Build output (`--kind output`, Milestone 3)

- Source maps are used automatically (research R16): `sourceMappingURL` comment (file or inline `data:`
  URL), else `<file>.map`. Remote URLs are never fetched.
- Mapped findings show the original location; dependency findings name the package (and version when
  installed). The text table's "Where" column reads `src/list/sort.ts:3:10` for project code and
  `node_modules/date-fns/max.mjs:12:3 (date-fns 3.6.0)` for dependencies.
- Files without a usable map are analysed anyway and listed after the table:

  ```text
  Unmapped: 1 file analysed without a source map (findings shown at build locations, origin unknown)
    dist/vendor.js  source-map-not-found (vendor.js.map)
  ```

- The summary line adds `Polyfilled: N`; `--details` lists each polyfill with how it was recognized
  (`core-js` package, or install pattern at `src/polyfills.ts:4:1`).

Text output (example):

```text
Minimum browser requirements (source, 42 files, BCD 8.1.12)

Browser            Minimum  Limited by                  Where
Chrome             110      Array.prototype.toSorted    src/list/sort.ts:42:18
Safari             16       Array.prototype.toSorted    src/list/sort.ts:42:18
...
Could rise to Safari 17.4 if 2 probable findings are confirmed (Object.groupBy?, see --details)
Guarded: 1 · Suppressed: 0 · Skipped files: 0
```

### Inherited manifests (Milestone 4)

- Dependencies' manifests (`package.json` → `browserRequirements`) are read from the production
  dependency graph of the analysed package: the nearest `package.json` at or above the analysed paths (research R25) and merged into the minimums (R26).
- A minimum set by a dependency shows the package in the table:
  `Safari  16  Array.prototype.toSorted  list-utils 2.0.0 (manifest, BCD 7.2.0)`; the BCD version is shown
  only when it differs from the report's.
- After the table:

  ```text
  Inherited: 2 manifests used, 1 measured in the bundle, 37 dependencies without a manifest
    ⚠ late-dep 1.0.0: the bundled code needs Safari 15.4, its manifest says 15 (manifest ignored, analysis used)
  Invalid manifests: bad-lib 0.1.0 (unsupported schemaVersion 2.0.0)
  ```

  Without installed dependencies: `Inherited: none (dependencies are declared but not installed)`.
- `--details` lists every inherited package with its minimums, limiting features and datasets,
  `analysis-lower` disagreements, and the names of dependencies without a manifest.

## `browser-requirements compare <base> <head>`

Compares two JSON reports produced by `analyze --format json`.

| Option | Default | Description |
| --- | --- | --- |
| `--format <text\|markdown\|json>` | `text` | `json` follows [comparison.schema.json](comparison.schema.json) |
| `--output <file>` | stdout | |

- When no browser minimum changed, `text` and `markdown` output is **empty** (FR-008) and exit code is 0.
- If either report is missing or invalid, exit code 2 with the reason (never "no change").
- Markdown starts with the hidden marker `<!-- browser-requirements:comparison -->` so integrations can
  find and update a previous comment.

Inherited minimums (Milestone 4): rows explained by a dependency's manifest name the package and its
version change (`list-utils 1.4.0 → 2.0.0 (manifest): Array.prototype.toSorted`). When the reports were made
with different inheritance (e.g. base without `node_modules`), the code-only minimums are compared and a
warning says so.

## `browser-requirements check [paths...]`

Runs `analyze` and compares the minimums against browser targets (FR-009).

| Option | Default | Description |
| --- | --- | --- |
| `--targets <query>` | config `targets`, then the project's browserslist config, then `defaults` | Browserslist query |
| `--format <text\|json>` | `text` | `json`: `{ report, targetCheck }` |
| plus all `analyze` options | | |

When the `defaults` query is used because nothing was declared, the output says so explicitly.
Exit code 1 when any target is not met; violations list the feature, the target, and every location.
A violation caused by an inherited manifest names the package, its version and the manifest's limiting
features (M4).

## `browser-requirements manifest [paths...]` (Milestone 4)

Computes the compatibility manifest of the analysed package (FR-014, research R24). Inheritance is always
off: a manifest describes the package's own code.

| Option | Default | Description |
| --- | --- | --- |
| `--write` | off | Set `browserRequirements` in the package's `package.json`: the nearest one at or above the analysed paths (research R25), indentation, key order and final newline kept |
| `--check` | off | Exit 1 when `package.json` has no `browserRequirements` or it differs from the computed one; prints the differing browsers |
| `--report <file>` | — | Build the manifest from a JSON report instead of analysing (paths and analyse options are then not allowed) |
| `--output <file>` | stdout | Write the manifest JSON to a file (without `--write`/`--check`) |
| plus `analyze` options except `--format`, `--details`, `--no-inherit` and `--inherit-dev-dependencies` | | |

- `--write` and `--check` are mutually exclusive (exit 2). No `package.json` found with either: exit 2.
- When analysing, locations (`where`) are relative to the directory of the package's `package.json`,
  wherever the command runs from (manifest-spec §4). `--report` keeps the report's locations as they are.
- Comparison for `--check` ignores `generator.version` (a tool upgrade alone is not stale) and key order;
  everything else must be equal.
- Output is deterministic: keys in schema order, browsers in report order, `where` and `suppressions`
  sorted by feature id.

Exit codes: 0 success / up to date, 1 `--check` found the manifest stale or missing, 2 usage or
configuration error, 3 internal error.
