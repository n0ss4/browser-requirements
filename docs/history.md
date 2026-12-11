# How the requirements moved

`history` answers *when* and *why* your minimums changed: it analyses each commit that touched your code
and lists the ones that raised or lowered a browser's minimum, with the feature and the line that did it.

```text
$ npx browser-requirements history src

Requirements history of src (12 commits, 2026-01-05 → 2026-04-02)

2026-01-05  5a2b996  feat: first version
  Chrome 80 · Edge 80 · Firefox 74 · Safari 13.1 · …
2026-02-01  5ba8888  feat: sort the cart
  ↑ Chrome 80 → 110 · Edge 80 → 110 · Firefox 74 → 115 · Safari 13.1 → 16 · …  Array.prototype.toSorted (src/cart/sort.ts:5:10)
2026-04-01  8461b5e  refactor: drop toSorted
  ↓ Chrome 110 → 80 · … · Safari 16 → 13.1 · …  no longer Array.prototype.toSorted (src/cart/sort.ts:5:10)

Now (8879029): Chrome 80 · Edge 80 · Firefox 74 · Safari 13.1 · … · 96.4% of global usage
9 commits changed no minimum and are not listed.
Each commit is analysed with today's data and without inherited manifests (past dependencies are not installed).
```

Run it from your project, inside its git repository. It reads each commit straight from git: nothing is
checked out, and your working tree, index, branches and stashes are never touched. Uncommitted changes
are not part of the history; `analyze` shows them.

## Which commits

The commits on the first-parent line of `--rev` (default `HEAD`) that changed the paths you give or the
`browser-requirements.config.json` next to them, newest first, up to `--max` (default 20) and after
`--since`. The output lists them oldest first. A merged pull request counts as one commit: its merge.

When older commits were left out, the output says so; raise `--max` or set `--since` to go further back:

```bash
npx browser-requirements history src --max 100
npx browser-requirements history src --since 2026-01-01
npx browser-requirements history src --rev v1.0.0        # up to a tag
```

## What each commit is analysed with

- **Its own code and its own config file** (`--config` uses one file for every commit instead).
- **Today's browser data**, so the history shows what your code needed, as browsers are known today. A line
  that moved only because the data changed never shows up.
- **No inherited manifests**: the dependencies of past commits are not installed, so only your own code's
  minimums are compared. `analyze` shows the inherited ones today.
- **Your usage data today** for the coverage of the last commit (`--usage`, as for `analyze`).

A commit that can't be analysed (an invalid config at the time, for example) is listed with the reason, and
the history goes on.

## Options

| Option | Default | Description |
| --- | --- | --- |
| `[paths...]` | `.` | What to analyse at each commit, as for `analyze` |
| `--rev <revision>` | `HEAD` | The commit, branch or tag the history ends at |
| `--max <n>` | `20` | Analyse at most this many commits, the newest |
| `--since <date>` | | Only commits after this date (anything `git log --since` accepts) |
| `--format <text\|markdown\|json>` | `text` | `markdown` is a table for a pull request, an issue or a wiki; `json` follows [the history schema](../schemas/history-1.json) |
| `--output <file>` | stdout | Write the result to a file |
| `--browsers`, `--config`, `--ignore`, `--include-polyfilled`, `--usage`, `--css`, `--html` | | As for `analyze` |

## In a pull request or a wiki

```bash
npx browser-requirements history src --format markdown --output history.md
```

```markdown
| Date | Commit | Change | Why |
| --- | --- | --- | --- |
| 2026-02-01 | `5ba8888` feat: sort the cart | ↑ Safari 13.1 → 16 | `Array.prototype.toSorted` (src/cart/sort.ts:5:10) |
```

In CI, fetch the history first (`actions/checkout` with `fetch-depth: 0`): a shallow clone has one commit.

## From code

```ts
import { history, formatHistory } from 'browser-requirements';

const result = await history({ paths: ['src'], max: 50 });
for (const entry of result.entries) {
  for (const change of entry.changes) console.log(entry.date, change.direction, change.features.map((f) => f.name));
}
```
