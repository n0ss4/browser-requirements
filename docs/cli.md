# CLI reference

```text
browser-requirements <command> [options]

Commands:
  analyze [paths...]     Compute the minimum browser versions the code needs, and why
  compare <base> <head>  Compare two JSON reports and show which minimums changed and why
  check [paths...]       Fail when the minimums exceed the browser targets
```

`browser-requirements --help`, `browser-requirements <command> --help` and `browser-requirements --version`
work as usual. Reports go to standard output and errors to standard error.

## `analyze`

Computes the minimum browser versions of the given files or folders (default: the current folder).

```bash
browser-requirements analyze [paths...] [options]
```

| Option | Default | Description |
| --- | --- | --- |
| `--format <text\|json>` | `text` | `json` follows [the report schema](reading-the-report.md#the-json-report) |
| `--output <file>` | stdout | Write the result to a file |
| `--browsers <ids>` | the 9 [default browsers](configuration.md#browser-ids) | Comma-separated browser ids, e.g. `chrome,safari,safari_ios` |
| `--kind <source\|output>` | `source` | `output` analyses [build output](build-output.md): source maps, package names, minified-code rule |
| `--config <file>` | [looked up](configuration.md#where-it-is-looked-up) | Configuration file |
| `--ignore <glob>` | | Skip matching files; repeat for several globs |
| `--include-polyfilled` | off | Count features covered by a recognized polyfill |
| `--details` | off | Text only: next limiting features, polyfills and every finding |

Examples:

```bash
browser-requirements analyze                                     # current folder
browser-requirements analyze src lib                             # several folders
browser-requirements analyze src --browsers safari,safari_ios    # only Safari
browser-requirements analyze src --ignore "**/*.test.ts" --ignore "**/*.stories.tsx"
browser-requirements analyze src --details                       # everything
browser-requirements analyze src --format json --output report.json
browser-requirements analyze dist --kind output                  # what ships
```

## `compare`

Compares two reports produced by `analyze --format json` (usually from the base branch and from your
change) and shows each browser whose minimum went up or down, with the cause.

```bash
browser-requirements compare <base.json> <head.json> [options]
```

| Option | Default | Description |
| --- | --- | --- |
| `--format <text\|markdown\|json>` | `text` | `markdown` is ready to post as a pull request comment; `json` follows [the comparison schema](../schemas/comparison-1.json) |
| `--output <file>` | stdout | Write the result to a file |

```text
$ browser-requirements compare base.json head.json
Safari 15.4 → 16 (raised by Array.prototype.toSorted at src/cart/sort.ts:5)
Firefox 94 → 115 (raised by Array.prototype.toSorted at src/cart/sort.ts:5)
```

- **When no minimum changed, text and Markdown output are empty**, so a script can post a comment only when
  there is something to say.
- Markdown starts with the hidden marker `<!-- browser-requirements:comparison -->`, so integrations can
  find and update their previous comment.
- If either file is missing or isn't a report, the command fails with exit code `2`. It never reports
  "no change" for a comparison it couldn't make.
- If the reports used different data versions, or different `--include-polyfilled` settings, the output
  adds a note.

## `check`

Runs `analyze`, then compares the minimums with your browser targets, and fails when any target isn't met.

```bash
browser-requirements check [paths...] [options]
```

Takes every `analyze` option, plus:

| Option | Default | Description |
| --- | --- | --- |
| `--targets <query>` | config `targets`, then your browserslist config, then `defaults` | A [browserslist](https://browsersl.ist) query. See [where targets come from](configuration.md#where-targets-come-from) |

Unless you pass `--browsers`, the report shows the browsers your targets mention. With `--format json`, the
output is `{ "report": …, "targetCheck": … }`.

```text
$ browser-requirements check src --targets "safari >= 15.4, firefox >= 115"
...
Targets: safari >= 15.4, firefox >= 115 (from --targets)
✗ Safari 15.4: needs 16
    Array.prototype.toSorted (Safari 16)
      src/cart/sort.ts:5:10  return copy.toSorted((a, b) => a.price - b.price);
1 target not met
```

## Exit codes

| Code | Meaning |
| --- | --- |
| `0` | Success. For `check`: every target met |
| `1` | `check` only: at least one target not met |
| `2` | Usage or configuration error: unknown option, a path that doesn't exist, invalid config, suppression without a reason, unreadable report |
| `3` | Unexpected internal error (please [report it](https://github.com/n0ss4/browser-requirements/issues)) |

Files that can't be parsed and build files without a source map never cause a non-zero exit. They are
listed in the report.

## Environment variables

| Variable | Effect |
| --- | --- |
| `NO_COLOR` | Disables colours |
| `FORCE_COLOR` | Forces colours on (`FORCE_COLOR=0` forces them off), even when not writing to a terminal |
| `BROWSERSLIST`, `BROWSERSLIST_CONFIG`, `BROWSERSLIST_ENV` | Read by browserslist when `check` resolves targets from your project config |

Colours are only used for text written to a terminal, never in files written with `--output`.

## Output stability

- Text output is meant for people and may change between versions.
- JSON output follows a versioned schema: within `1.x`, fields are only added, never removed or renamed.
- For the same files, options and tool version, the output is identical byte for byte. Each tool version
  ships a fixed snapshot of the browser data, recorded in the report.
