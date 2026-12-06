# Contributing

## Setup

Requires Node.js 22.12+ and pnpm.

```bash
pnpm install
pnpm test
pnpm build
pnpm dev analyze src     # run the CLI from source
pnpm typecheck
pnpm generate:data       # regenerate src/data/generated/features.json from BCD + web-features
pnpm bench               # SC-004 benchmark (downloads typescript@5.9)
```

Type checking and builds use TypeScript 7 (the native Go compiler); tests run on Vitest.

## Where the data comes from

- [MDN browser-compat-data](https://github.com/mdn/browser-compat-data): per-browser, per-version
  support for every JavaScript built-in and Web API.
- [web-features](https://github.com/web-platform-dx/web-features): Baseline status.
- [browserslist](https://github.com/browserslist/browserslist) + caniuse-lite: target queries and
  global usage statistics.

## Spec-Driven Development

This project uses [GitHub Spec Kit](https://github.com/github/spec-kit). Specs are the source of
truth; code follows them.

```text
.specify/memory/constitution.md   Project principles (read this first)
specs/NNN-feature/spec.md         What and why: user stories, requirements, success criteria
specs/NNN-feature/plan.md         How: architecture and technical decisions
specs/NNN-feature/tasks.md        Ordered, testable tasks
```

With Claude Code (or another supported agent):

```text
/speckit-specify     Write the spec for a new feature
/speckit-clarify     Resolve open questions in the current spec
/speckit-plan        Produce the technical plan
/speckit-tasks       Break the plan into tasks
/speckit-implement   Build it, task by task
```

To refresh the Spec Kit templates, install the [`specify` CLI](https://github.com/github/spec-kit) and
run `specify init --here --integration claude`.

## Branches, pull requests and versions

- Branch from `develop` and open pull requests into `develop`. Only `develop` and the release pull
  request go into `main`; the [conventions workflow](.github/workflows/conventions.yml) checks this.
- Name branches `<type>/<short-description>`: `feat/…`, `fix/…`, `docs/…`, `chore/…`, `refactor/…`,
  `test/…`.
- Write pull request titles as [Conventional Commits](https://www.conventionalcommits.org): the title
  becomes the squash commit, and the version comes from it. `feat` is a minor release, `fix` and `perf`
  a patch, the other types none (while the version is `0.x`, a breaking change is a minor release too).
- Squash pull requests into `develop`. Merge `develop` into `main` with a merge commit.
- Do not edit `CHANGELOG.md` or the version in `package.json` by hand: the release pull request writes
  both.
- A pull request that touches only `.claude/`, `docs/` or `specs/` makes no release. One that also
  touches a file outside them (the README, a script) counts: title it `docs:` or `chore:` unless it
  changes the tool itself. To recount a merged one, put `BEGIN_COMMIT_OVERRIDE`, the new title and
  `END_COMMIT_OVERRIDE` in its description.

## Releasing

1. Merge `develop` into `main`. [release-please](.github/workflows/release-please.yml) opens (or
   updates) a pull request `chore: release X.Y.Z` that sets the version and writes `CHANGELOG.md`.
2. Review the release pull request (the changelog is what the release will say) and merge it.
   release-please creates the tag `vX.Y.Z` and a draft GitHub release with the changelog, and merges
   `main` back into `develop`.
3. The tag starts the [release workflow](.github/workflows/release.yml): it runs the checks, stages the
   version on npm with provenance (trusted publishing, no stored token), publishes the draft release
   and moves the `v0` tag used by the GitHub Action.
4. Approve the staged version with 2FA on npmjs.com, which makes it public.

To run the release workflow again for a tag that already exists, start it by hand with that tag
(`gh workflow run release.yml -f tag=vX.Y.Z`).
