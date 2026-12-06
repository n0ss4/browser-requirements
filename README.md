# browser-requirements

**The minimum browser requirements of your web app, like the system requirements of a video game. And why.**

```text
$ npx browser-requirements analyze src

Minimum browser requirements (source, 2 files, BCD 8.1.12)

Browser              Minimum  Limited by                Where
Chrome               110      Array.prototype.toSorted  src/list/sort.ts:3:10
Edge                 110      Array.prototype.toSorted  src/list/sort.ts:3:10
Firefox              115      Array.prototype.toSorted  src/list/sort.ts:3:10
Safari               16       Array.prototype.toSorted  src/list/sort.ts:3:10
Safari on iOS        16       Array.prototype.toSorted  src/list/sort.ts:3:10
Samsung Internet     21.0     Array.prototype.toSorted  src/list/sort.ts:3:10
...

Baseline 2023 (widely available)
Guarded: 2 · Suppressed: 0 · Skipped files: 0
```

> **Status: 0.1, milestones 1 and 2.** JavaScript and TypeScript sources and unmapped build output.
> Source maps, dependency attribution, the manifest and coverage figures come next (see [Roadmap](#roadmap)).

## Why this exists

Every web app has minimum browser requirements, but almost nobody knows what theirs are. One
recent method, such as `array.toSorted()`, is enough to break an app on Safari 15 while it works
fine on every developer machine.

Existing tools check your code against browsers you have already declared. If that is what you
need, use them:

| You want to… | Use |
| --- | --- |
| Lint source against the browsers you declared | [eslint-plugin-compat](https://github.com/amilajack/eslint-plugin-compat), [eslint-plugin-baseline-js](https://github.com/3ru/eslint-plugin-baseline-js), [eslint-plugin-es-x](https://github.com/eslint-community/eslint-plugin-es-x) |
| Check a bundle against the browsers you declared | [es-compat](https://github.com/robatwilliams/es-compat), [es-check](https://github.com/yowainwright/es-check) |
| Know which Baseline year your project meets | web-features-based CLIs such as `baseline-check` or `baseline-guard` |
| Know which ECMAScript version your code needs | [fast-brake](https://www.npmjs.com/package/fast-brake) |
| Polyfill what your targets lack | Babel `preset-env` + core-js (`useBuiltIns: "usage"`) |

What none of them gives you is the reverse view, explained and kept up to date:

- **"What is the oldest version of each browser that can run this, and why?"** Not yes/no against
  targets you had to guess, and not a single coarse label, but a version per browser with the feature
  that sets it and the line where it is used.
- **For what ships**, dependencies included, mapped back to source and blamed on the right package.
- **As a diff on every pull request**: *"This PR raises minimum Safari from 15.4 to 16
  (`toSorted` in `src/list/sort.ts:42`)."*
- **As a fact libraries can publish**, so apps inherit their requirements: `engines.node`, but for browsers.

This tool is complementary to linters: it tells you what targets to declare, and they enforce them.
Detection is reused from existing open-source work wherever possible; the new parts are computing,
explaining, diffing, and publishing the minimums.

## Usage

Requires Node.js 22.12 or later.

### Find your minimum browsers

```bash
npx browser-requirements analyze src             # text table
npx browser-requirements analyze src --details   # also the next limiting features and every finding
npx browser-requirements analyze dist --kind output --format json --output report.json
```

For each browser the report gives the oldest version that **fully** supports every feature used (data
from MDN browser-compat-data), the feature that sets it, and every place it is used.

- Calls whose receiver type cannot be known locally (`list.toSorted()` on a parameter) are *probable*:
  they don't move the headline minimums but are shown as "could rise to Safari 16".
- Feature checks are recognised and never raise minimums: `'groupBy' in Object`, `typeof x !== 'undefined'`,
  `if (navigator.share)`, `x && x()`, `x?.()`.
- Strings, comments, local functions with Web API names and TypeScript types never count.
- Files that fail to parse are listed as skipped, never silently dropped.

Browsers: Chrome, Edge, Firefox, Safari, Safari on iOS, Samsung Internet, Opera, Chrome and Firefox for
Android. Change them with `--browsers chrome,safari` (BCD ids).

### See what a change does

```bash
npx browser-requirements analyze src --format json --output base.json   # on the base branch
npx browser-requirements analyze src --format json --output head.json   # on your branch
npx browser-requirements compare base.json head.json --format markdown
```

```markdown
| Browser | Before | After | Cause |
| --- | --- | --- | --- |
| Safari | 15.4 | ⬆️ **16** | `Array.prototype.toSorted` at `src/list/sort.ts:3` |
```

When no minimum changes, the output is empty, so it is safe to post as a comment only when there is
something to say.

### Fail when you exceed your targets

```bash
npx browser-requirements check src --targets "safari >= 15.4"
```

```text
Targets: safari >= 15.4 (from --targets)
✗ Safari 15.4: needs 16
    Array.prototype.toSorted (Safari 16)
      src/list/sort.ts:3:10  return copy.toSorted((a, b) => a.price - b.price);
1 target not met
```

Targets come from `--targets`, then `targets` in the config file, then your project's browserslist
config, then the browserslist `defaults` query (announced in the output). Exit codes: `0` met,
`1` not met, `2` usage or configuration error, `3` internal error.

### Configuration and suppressions

`browser-requirements.config.json` in the analysed directory or the current directory:

```json
{
  "$schema": "./node_modules/browser-requirements/schemas/config-1.json",
  "browsers": ["chrome", "safari", "safari_ios", "firefox"],
  "targets": "> 0.5%, not dead",
  "ignore": ["**/*.test.ts"],
  "suppressions": [
    { "feature": "api.structuredClone", "files": ["src/legacy/**"], "reason": "polyfilled with core-js" }
  ]
}
```

Or inline, for the next line:

```js
// browser-requirements-ignore javascript.builtins.Array.toSorted -- polyfilled in src/polyfills.ts
const sorted = items.toSorted();
```

A reason is required. Suppressed findings stay in the report with their reason and never count toward
minimums. Feature ids are MDN browser-compat-data keys, shown in `--format json` output.

### GitHub Action

Comments on a pull request when it raises or lowers a minimum, updates the comment on new pushes, and
deletes it when the change is reverted:

```yaml
on: pull_request
permissions:
  contents: read
  pull-requests: write
jobs:
  browser-requirements:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v5
        with: { fetch-depth: 0 }
      - uses: n0ss4/browser-requirements@v0
        with:
          paths: src
          targets: "> 0.5%, not dead"   # optional: also fail the job when targets are exceeded
```

Inputs: `paths`, `kind`, `build-command`, `targets`, `comment`, `github-token`. Outputs: `changed`,
`report`, `comparison`. The CLI itself never touches git or tokens; other CI systems can run
`analyze` twice and post `compare --format markdown` themselves.

### Library

```ts
import { analyze, compare, checkTargets, formatReport } from 'browser-requirements';

const report = await analyze({ paths: ['src'] });
console.log(formatReport(report, 'text'));
```

Reports follow [`schemas/report-1.json`](schemas/report-1.json); comparisons
[`schemas/comparison-1.json`](schemas/comparison-1.json). Output is deterministic and records the
dataset versions used.

## Data sources

- [MDN browser-compat-data](https://github.com/mdn/browser-compat-data): per-browser, per-version
  support for every JavaScript built-in and Web API.
- [web-features](https://github.com/web-platform-dx/web-features): Baseline status ("Baseline
  2023", "Widely available").
- [browserslist](https://github.com/browserslist/browserslist) + caniuse-lite: target queries and
  global usage statistics.

Every report records the dataset versions it used, so results are reproducible.

## Roadmap

| Milestone | Scope | Status |
| --- | --- | --- |
| **M1: Minimum browsers** | Per-browser minimums with reasons on JS/TS; JSON report | ✅ 0.1 |
| **M2: PR diff** | Compare revisions, PR comment when minimums change, target gate, suppressions | ✅ 0.1 |
| **M3: Ship-aware** | Source maps, dependency attribution, polyfill detection | next |
| **M4: Manifest** | Standalone manifest spec; generate in libraries, merge in apps | planned |
| **M5: Impact & exports** | Coverage %, custom usage stats, what-if; browserslist, Baseline label, badge | planned |
| Later | CSS and HTML features, bundler plugins, runtime guard | to be specified |

The full specification is in [`specs/001-browser-requirements-report`](specs/001-browser-requirements-report/spec.md);
see [docs/VISION.md](docs/VISION.md) for the manifest as a standard, framework and bundler integrations,
and a runtime "your browser is too old" guard.

## Development

This project uses **Spec-Driven Development** with [GitHub Spec Kit](https://github.com/github/spec-kit).
Specs are the source of truth; code follows them.

```text
.specify/memory/constitution.md   Project principles (read this first)
specs/NNN-feature/spec.md         What and why: user stories, requirements, success criteria
specs/NNN-feature/plan.md         How: architecture and technical decisions (generated by /speckit-plan)
specs/NNN-feature/tasks.md        Ordered, testable tasks (generated by /speckit-tasks)
```

With Claude Code (or another supported agent), the workflow is:

```text
/speckit-clarify     Resolve open questions in the current spec
/speckit-plan        Produce the technical plan
/speckit-tasks       Break the plan into tasks
/speckit-implement   Build it, task by task
```

Setup:

```bash
pnpm install
pnpm test
pnpm build
pnpm dev analyze src            # run the CLI from source
pnpm generate:data             # regenerate src/data/generated/features.json from BCD + web-features
pnpm bench                     # SC-004 benchmark (downloads typescript@5.9)
```

Releases: bump `version` in `package.json`, merge, then publish a GitHub release tagged `vX.Y.Z`. The
[release workflow](.github/workflows/release.yml) runs the checks, stages the version on npm with
provenance (trusted publishing, no stored token) and moves the `v0` tag used by the GitHub Action. A
maintainer then approves the staged version with 2FA on npmjs.com, which makes it public.

Requires Node.js 22.12+ and pnpm. Type checking and builds use TypeScript 7 (the native Go compiler); tests run on Vitest. To refresh Spec Kit templates, install the
[`specify` CLI](https://github.com/github/spec-kit) and run `specify init --here --integration claude`.

## License

ISC
