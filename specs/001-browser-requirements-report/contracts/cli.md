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

## `browser-requirements check [paths...]`

Runs `analyze` and compares the minimums against browser targets (FR-009).

| Option | Default | Description |
| --- | --- | --- |
| `--targets <query>` | config `targets`, then the project's browserslist config, then `defaults` | Browserslist query |
| `--format <text\|json>` | `text` | `json`: `{ report, targetCheck }` |
| plus all `analyze` options | | |

When the `defaults` query is used because nothing was declared, the output says so explicitly.
Exit code 1 when any target is not met; violations list the feature, the target, and every location.
