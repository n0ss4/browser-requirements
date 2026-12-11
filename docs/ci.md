# CI and pull requests

Two things are worth automating:

1. **Notice changes**: a comment on the pull request whenever it raises (or lowers) a minimum browser
   version, with the feature and the line responsible.
2. **Enforce a promise**: fail the build when the code needs more than the browsers you support.

## GitHub Action

The official action does both. It analyses the pull request and its base, compares them, and manages a
single comment:

- **posts** it when a minimum changes,
- **updates** it on later pushes,
- **deletes** it if the change is reverted,
- and says nothing when no minimum changed.

```markdown
### ⬆️ This change raises the minimum browser versions

| Browser | Before | After | Cause |
| --- | --- | --- | --- |
| Safari | 15.4 | ⬆️ **16** | `Array.prototype.toSorted` at `src/cart/sort.ts:5` |
| Firefox | 94 | ⬆️ **115** | `Array.prototype.toSorted` at `src/cart/sort.ts:5` |
```

Under the table, **Estimated impact** gives the change in the share of users covered
(`−0.80% of global usage (94.96% → 94.16%)`); set `usage` in the config file to measure your own audience.
When the change adds a feature, a **How to fix** list follows, with the same suggestions as
[`check`](cli.md#check): the polyfill to import, the transpiler option, or how to guard it.

The same table is added to the job summary.

### Minimal setup

```yaml
# .github/workflows/browser-requirements.yml
name: Browser requirements
on: pull_request

permissions:
  contents: read
  pull-requests: write   # to post the comment

jobs:
  browser-requirements:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v5
        with:
          fetch-depth: 0
      - uses: n0ss4/browser-requirements@v0
        with:
          paths: src
```

### Inputs

| Input | Default | Description |
| --- | --- | --- |
| `paths` | `.` | Files or folders to analyse, separated by spaces |
| `kind` | `source` | `source`, or `output` for [build output](build-output.md) |
| `build-command` | | Shell command run before analysing, in both the pull request and its base. Needed for `kind: output` |
| `targets` | | A browserslist query. If set, the job also fails when the pull request's code needs more than these browsers |
| `comment` | `true` | Set to `false` to skip the comment (the job summary is still written) |
| `github-token` | `github.token` | Token used only to manage the comment |

### Outputs

| Output | Description |
| --- | --- |
| `changed` | `true` if any minimum changed |
| `report` | Path to the pull request's JSON report |
| `comparison` | Path to the JSON comparison |

### Example: also fail when targets are exceeded

```yaml
      - uses: n0ss4/browser-requirements@v0
        with:
          paths: src
          targets: "> 0.5%, last 2 versions, not dead"
```

The comment is still posted; the job fails afterwards if a target isn't met, with the feature, the target
and every location in the log.

### Example: analyse the build output

```yaml
      - uses: n0ss4/browser-requirements@v0
        with:
          kind: output
          build-command: npm ci && npm run build
          paths: dist
```

The base revision is checked out in a separate folder with no `node_modules`, so **the build command must
install dependencies too** (`npm ci && …`). Make sure your build writes source maps; see
[Analysing your build](build-output.md#enabling-source-maps-in-your-bundler). The action sets up Node.js 24,
which is what the build command runs with.

### Example: use the result in later steps

```yaml
      - id: requirements
        uses: n0ss4/browser-requirements@v0
        with:
          paths: src
          comment: false
      - if: steps.requirements.outputs.changed == 'true'
        run: |
          echo "Minimums changed:"
          jq -r '.browsers[] | select(.direction != "unchanged") | "\(.browser): \(.base) → \(.head)"' \
            "${{ steps.requirements.outputs.comparison }}"
```

### Good to know

- **Events**: on `pull_request` (and `pull_request_target`) it compares with the base. On other events,
  such as `push` to `main`, it analyses the current code, prints the report, and runs the target check if
  `targets` is set.
- **Forks**: pull requests from forks get a read-only token, so the comment can't be posted. The job logs
  a warning instead of failing.
- **Base that can't be analysed**: if the base revision fails to build or analyse, the action posts a
  comment saying the comparison could not run and fails. It never pretends nothing changed.
- **Configuration**: a `browser-requirements.config.json` in the repository is used for both revisions.
  See [Configuration](configuration.md).
- **Dependencies' manifests**: minimums published by your dependencies are only inherited when they are
  installed, so make `build-command` install them in both revisions (for example
  `npm ci && npm run build`). If the base was analysed without `node_modules`, the comment compares your
  code's own minimums and adds a note instead of reporting every inherited minimum as a raise. See
  [Publishing and inheriting requirements](manifests.md#in-pull-requests).

## A target gate without the action

`check` exits with `1` when targets aren't met, so any CI can use it:

```yaml
# GitHub Actions, without the comment
      - uses: actions/setup-node@v5
        with: { node-version: 24 }
      - run: npx browser-requirements@0.2 check src --targets "safari >= 15.4, firefox >= 115"
```

With no `--targets`, `check` uses your project's browserslist config (`.browserslistrc` or
`"browserslist"` in `package.json`), so the browsers your transpiler targets and the browsers you check
stay the same. See [where targets come from](configuration.md#where-targets-come-from).

## Other CI systems

The command-line tool never touches git or tokens, so the recipe is the same everywhere:

1. analyse the base revision to `base.json`,
2. analyse the pull request to `head.json`,
3. run `compare base.json head.json --format markdown`; the output is empty when nothing changed,
4. post the Markdown with your platform's API if it isn't empty.

The Markdown starts with the hidden marker `<!-- browser-requirements:comparison -->`, so you can find
and update your previous comment instead of adding a new one each time.

### GitLab CI

```yaml
browser-requirements:
  image: node:24
  rules:
    - if: $CI_PIPELINE_SOURCE == "merge_request_event"
  script:
    - npx --yes browser-requirements@0.2 analyze src --format json --output head.json
    - git fetch origin "$CI_MERGE_REQUEST_DIFF_BASE_SHA"
    - git worktree add /tmp/base "$CI_MERGE_REQUEST_DIFF_BASE_SHA"
    - (cd /tmp/base && npx --yes browser-requirements@0.2 analyze src --format json --output "$CI_PROJECT_DIR/base.json")
    - npx --yes browser-requirements@0.2 compare base.json head.json --format markdown --output comment.md
    - |
      if [ -s comment.md ]; then
        # GITLAB_TOKEN: a project access token with the "api" scope, stored as a masked CI variable
        curl --fail --request POST \
          --header "PRIVATE-TOKEN: $GITLAB_TOKEN" \
          --form-string "body=$(cat comment.md)" \
          "$CI_API_V4_URL/projects/$CI_PROJECT_ID/merge_requests/$CI_MERGE_REQUEST_IID/notes"
      fi
  artifacts:
    paths: [head.json, base.json, comment.md]
```

### Any shell

```bash
#!/usr/bin/env bash
set -euo pipefail
BASE=${1:-origin/main}

npx browser-requirements analyze src --format json --output head.json
git worktree add --detach /tmp/br-base "$BASE"
(cd /tmp/br-base && npx browser-requirements analyze src --format json --output "$OLDPWD/base.json")
git worktree remove --force /tmp/br-base

npx browser-requirements compare base.json head.json      # empty output: nothing changed
```

## Tips

- **Pin the version** (`browser-requirements@0.2`, or a devDependency). Each release ships a fixed
  snapshot of the browser data, so a pinned version gives stable results. Upgrading can change minimums
  because the data changed, not your code. The comparison warns when the two reports used different data.
- **Use the same options on both sides.** Compare reports made with the same `--browsers`, `--kind` and
  `--include-polyfilled`, or browsers missing on one side will look like changes.
