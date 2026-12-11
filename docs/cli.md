# CLI reference

```text
browser-requirements <command> [options]

Commands:
  analyze [paths...]     Compute the minimum browser versions the code needs, and why
  compare <base> <head>  Compare two JSON reports and show which minimums changed and why
  check [paths...]       Fail when the minimums exceed the browser targets
  manifest [paths...]    Compute the package's compatibility manifest (package.json browserRequirements)
  guard [paths...]       Write or check the runtime guard's data file and pre-app script
  history [paths...]     Show how the minimums moved over the commits that touched the paths, and why
  site <address>         Compute the minimum browser versions a published web page needs, and why
  serve                  Start the web page where you paste an address and get the browsers it needs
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
| `--format <text\|json\|summary>` | `text` | `json` follows [the report schema](reading-the-report.md#the-json-report); `summary` is [one line](#one-line-summary) |
| `--output <file>` | stdout | Write the result to a file |
| `--browsers <ids>` | the 9 [default browsers](configuration.md#browser-ids) | Comma-separated browser ids, e.g. `chrome,safari,safari_ios` |
| `--kind <source\|output>` | `source` | `output` analyses [build output](build-output.md): source maps, package names, minified-code rule |
| `--config <file>` | [looked up](configuration.md#where-it-is-looked-up) | Configuration file |
| `--ignore <glob>` | | Skip matching files; repeat for several globs |
| `--include-polyfilled` | off | Count features covered by a recognized polyfill |
| `--no-inherit` | inherit on | Don't merge the [compatibility manifests](manifests.md) of your dependencies |
| `--inherit-dev-dependencies` | off | Also follow `devDependencies` when inheriting manifests |
| `--css <report\|count\|off>` | config `css`, then `report` | [Stylesheets](css.md): own minimums, counted like any feature, or not analysed |
| `--html <report\|count\|off>` | config `html`, then `report` | [HTML pages](html.md): own minimums, counted like any feature, or not analysed |
| `--usage <audience>` | config `usage`, then `global` | Who [coverage](reading-the-report.md#coverage) is computed for: `global`, a country code (`ES`), or a [browserslist statistics file](reading-the-report.md#coverage) |
| `--details` | off | Text only: next limiting features, polyfills, inherited packages and every finding |

Examples:

```bash
browser-requirements analyze                                     # current folder
browser-requirements analyze src lib                             # several folders
browser-requirements analyze src --browsers safari,safari_ios    # only Safari
browser-requirements analyze src --ignore "**/*.test.ts" --ignore "**/*.stories.tsx"
browser-requirements analyze src --details                       # everything
browser-requirements analyze src --format json --output report.json
browser-requirements analyze dist --kind output                  # what ships
browser-requirements analyze src --no-inherit                    # your code only, without dependencies' manifests
browser-requirements analyze dist --kind output --format summary # one line, for build logs
browser-requirements analyze src --usage browserslist-stats.json # coverage of your own users
```

### One-line summary

`--format summary` prints the minimums on one line, the same line the
[build tool integrations](integrations.md) print with `summary: 'line'`:

```text
$ browser-requirements analyze dist --kind output --format summary
✓ Runs on Chrome 110+ · Edge 110+ · Firefox 115+ · Safari 16+ · Samsung Internet 21.0+ … (Baseline 2023 · limited by Array.prototype.toSorted)
```

Warnings (targets not met, files without source maps, invalid manifests) follow on indented lines starting
with `⚠`, and the first character becomes `⚠`. `check` accepts it too; exit codes don't change.

### Inherited manifests

Unless you pass `--no-inherit`, the minimums include those published by your installed dependencies in
their `package.json` (`browserRequirements`). A row set by a dependency names it in the **Where** column,
and a summary follows the table:

```text
Safari    16       Array.prototype.toSorted  list-utils 2.0.0 (manifest, BCD 7.2.0)
...
Inherited: 2 manifests used, 1 dependency without a manifest
Invalid manifests: bad-lib 0.1.0 (unsupported schemaVersion 2.0.0)
```

See [Publishing and inheriting requirements](manifests.md) for which dependencies are read, bundled
dependencies, and the warnings.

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
- A row raised or lowered by a dependency's manifest names the package and its version change:
  `list-utils 1.4.0 → 2.0.0 (manifest): Array.prototype.toSorted`. If one report inherited manifests and
  the other didn't (for example the base was analysed without `node_modules`), only your code's own
  minimums are compared, and a note says so.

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
✗ Safari 15.4: needs 18
    Document.startViewTransition (Safari 18)
      src/app.ts:15:10  return document.startViewTransition(update);
      fix: no polyfill. Guard it with if ('startViewTransition' in document) { … }, require Safari 18, or tell old browsers with the runtime guard
    Array.prototype.toSorted (Safari 16)
      src/cart/sort.ts:5:10  return copy.toSorted((a, b) => a.price - b.price);
      fix (certain): import 'core-js/actual/array/to-sorted'; (install core-js)
      or rewrite: arr.toSorted(cmp) → [...arr].sort(cmp)
    After these polyfills: Safari 18 (Document.startViewTransition)
1 target not met
```

Under each blocking feature, `fix` says how to remove it ([fixes](reading-the-report.md#fixes)): the exact
polyfill import, whether the transpiler can lower the syntax (and, for a dependency, the option of your build
tool that includes it in transpilation), or that nothing can be added and how to guard it. `certain` means
the tool's data proves the fix covers the feature; `likely` that it depends on things the tool can't see.
`After these polyfills` is the minimum left with every certain polyfill added. The tool only suggests: it
never changes your code, dependencies or build.

When a dependency's manifest breaks a target, the package is named, with what you can do:
`list-utils 2.0.0 (manifest): Array.prototype.toSorted` and `fix: update or replace list-utils, or require Safari 16`.

With `--format json`, each `targetCheck.violations[]` entry has `afterFixes`: `{ minimum, limitedBy, met }`.
With `--format summary`, each exceeded target ends with what the certain polyfills would do
(`— 2 certain polyfills would pass`).

## `manifest`

Computes the [compatibility manifest](manifests.md) of your package, to publish in its `package.json`.
Inheritance is always off: a manifest describes the package's own code.

```bash
browser-requirements manifest [paths...] [options]
```

| Option | Default | Description |
| --- | --- | --- |
| `--write` | off | Set `browserRequirements` in the package's `package.json` (the nearest one at or above the analysed paths), keeping its indentation, key order and final newline |
| `--check` | off | Exit `1` when `browserRequirements` is missing or out of date, and print what differs |
| `--report <file>` | | Build the manifest from a JSON report instead of analysing; paths and analyse options are then not allowed |
| `--output <file>` | stdout | Write the manifest JSON to a file (not with `--write` or `--check`) |
| `--browsers`, `--kind`, `--config`, `--ignore`, `--include-polyfilled` | | As for `analyze` |

```bash
browser-requirements manifest dist --kind output            # print it
browser-requirements manifest dist --kind output --write    # when preparing a release
browser-requirements manifest dist --kind output --check    # in prepublishOnly or CI
```

- `--write` and `--check` can't be combined. Either one fails with exit code `2` when no `package.json` is
  found.
- `--check` ignores `generator.version` and key order: upgrading the tool alone never makes a manifest
  stale.
- Locations in `where` are relative to the package's folder, wherever you run the command from. With
  `--report`, they are taken from the report as they are, so make that report from the package folder.
- The output is deterministic: keys in schema order, browsers in report order.

## `guard`

Computes the data of the [runtime guard](runtime-guard.md): per-browser minimums, the features that set
them and how to test each one in a browser. Dependencies are inherited, as for `analyze`: the guard is about
everything your app ships.

```bash
browser-requirements guard [paths...] [options]
```

| Option | Default | Description |
| --- | --- | --- |
| `--write` | off | Write the data file, and the pre-app script when `--script` or config `guard.script` is set |
| `--check` | off | Exit `1` when the data file or the script is missing or out of date, and print what differs |
| `--data <file>` | config `guard.data`, then `browser-requirements.json` | Where the data file goes |
| `--script <file>` | config `guard.script` | Also write or check the [pre-app script](runtime-guard.md#3-before-the-app), e.g. `public/browser-guard.js` |
| `--browsers`, `--kind`, `--config`, `--ignore`, `--include-polyfilled`, `--no-inherit`, `--inherit-dev-dependencies` | | As for `analyze` |

```bash
browser-requirements guard dist --kind output                                        # print the data
browser-requirements guard dist --kind output --write --script public/browser-guard.js
browser-requirements guard dist --kind output --check --script public/browser-guard.js # in CI
```

- `--write` and `--check` can't be combined (exit code `2`).
- Messages of `--write` and `--check` go to standard error; without either, the data goes to standard output.
- `--check` ignores `generator.version` and key order. The script is compared as text, so upgrading the
  package (a new script) asks for a rewrite.
- The minimums always equal those of `analyze` with the same options, and the output is deterministic.
- The data file holds no paths of your project: it is safe to serve.

## `history`

Analyses each commit that touched the paths (read from git, nothing checked out) and lists the ones that
raised or lowered a minimum, with the feature and line. See [How the requirements moved](history.md).

```bash
browser-requirements history [paths...] [options]
```

| Option | Default | Description |
| --- | --- | --- |
| `--rev <revision>` | `HEAD` | The commit, branch or tag the history ends at |
| `--max <n>` | `20` | Analyse at most this many commits, the newest |
| `--since <date>` | | Only commits after this date (as `git log --since`) |
| `--format <text\|markdown\|json>` | `text` | `json` follows [the history schema](../schemas/history-1.json) |
| `--output <file>` | stdout | Write the result to a file |
| `--browsers`, `--config`, `--ignore`, `--include-polyfilled`, `--usage`, `--css`, `--html` | | As for `analyze`; `--config` applies one file to every commit |

- Outside a git repository, the command fails with exit code `2`.
- Manifests of dependencies are never inherited: past dependencies are not installed.

## `site`

Downloads a published page, its scripts (following module imports) and its stylesheets, and reports
what they need. See [Checking a published site](sites.md).

```bash
browser-requirements site <address> [options]
```

| Option | Default | Description |
| --- | --- | --- |
| `--format <text\|json\|summary>` | `text` | As for `analyze`; `json` adds `analyzed.url` |
| `--output <file>` | stdout | Write the result to a file |
| `--details` | | Text format: next limiting features and all findings |
| `--user-agent <ua>` | a current desktop Chrome | The User-Agent the site is fetched with |
| `--public-only` | | Refuse addresses on private networks, as the web server does |
| `--count-missing` | | Count features a current browser lacks, and partial support as none. By default the site is assumed to work in today's browsers ([why](sites.md#a-site-that-works-today)) |
| `--browsers`, `--include-polyfilled`, `--usage`, `--css`, `--html` | | As for `analyze` |

- A bare domain (`example.com`) means `https://example.com/`. Only `http` and `https`.
- An address that can't be fetched (not found, timeout, too large) exits with code `2`.

## `serve`

Starts the web page and its API. See [Checking a published site](sites.md#the-web-page).

| Option | Default | Description |
| --- | --- | --- |
| `--port <port>` | `PORT`, then `3000` | Port to listen on |
| `--host <host>` | `127.0.0.1` | Address to listen on; `0.0.0.0` to accept other machines |
| `--allow-private` | | Let visitors analyse private and local addresses. Only for a server nobody else can reach |

## Exit codes

| Code | Meaning |
| --- | --- |
| `0` | Success. For `check`: every target met |
| `1` | `check`: at least one target not met. `manifest --check`: the manifest is missing or out of date. `guard --check`: the data file or script is missing or out of date |
| `2` | Usage or configuration error: unknown option, a path that doesn't exist, invalid config, suppression without a reason, unreadable report, an address that can't be fetched |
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
