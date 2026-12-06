# GitHub Action Contract (FR-008a)

Composite action defined in `action.yml` at the repository root, used as
`uses: n0ss4/browser-requirements@v1`.

## Inputs

| Input | Default | Description |
| --- | --- | --- |
| `paths` | `.` | Paths to analyse (space-separated) |
| `kind` | `source` | `source` or `output` |
| `build-command` | — | Command to run before analysing (needed for `kind: output`), run in both base and head |
| `targets` | — | If set, also run `check` on head and fail the job when targets are not met |
| `comment` | `true` | Post/update/delete the PR comment |
| `github-token` | `${{ github.token }}` | Token used only by the action to manage the comment |

## Outputs

| Output | Description |
| --- | --- |
| `changed` | `true` if any browser minimum changed |
| `report` | Path to the head report (JSON) |
| `comparison` | Path to the comparison (JSON) |

## Behaviour

1. Requires `pull_request` (or `pull_request_target`) events; on other events it analyses head only and
   sets `changed=false`.
2. Checks out the PR base commit in a separate git worktree, runs `build-command` (if any) and
   `browser-requirements analyze --format json` on base and head with the same tool version.
3. Runs `browser-requirements compare base.json head.json --format markdown`.
4. Comment management, identified by the marker `<!-- browser-requirements:comparison -->`:
   - output non-empty → create the comment, or update the existing one;
   - output empty and a previous comment exists → delete it (the change was reverted);
   - output empty and no comment → do nothing.
5. If the base cannot be analysed, posts a comment saying the comparison could not run and why, and
   the step fails (never reports "no change").
6. Required permissions: `contents: read`, `pull-requests: write`.
7. With `kind: output` (Milestone 3) no extra input is needed: source maps are found and used
   automatically, dependency findings name their package in the comment, and polyfilled features do not
   raise the minimums. Files without a usable map never fail the action; they are analysed at their build
   locations.
8. Inherited manifests (Milestone 4) need no input either. They apply to a revision only when its
   dependencies are installed, so `build-command` should install them in both trees (for example
   `npm ci && npm run build`); the base worktree has no `node_modules` otherwise. When base and head were
   analysed with different inheritance, the comparison compares code-only minimums and the comment shows
   a warning instead of reporting every inherited minimum as a raise (research R28).

Example workflow:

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
      - uses: n0ss4/browser-requirements@v1
        with:
          paths: src
          targets: "> 0.5%, not dead"
```
