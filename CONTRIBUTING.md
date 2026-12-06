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

## Releasing

1. Bump `version` in `package.json` and merge.
2. Publish a GitHub release tagged `vX.Y.Z`.
3. The [release workflow](.github/workflows/release.yml) runs the checks, stages the version on npm
   with provenance (trusted publishing, no stored token) and moves the `v0` tag used by the GitHub
   Action.
4. A maintainer approves the staged version with 2FA on npmjs.com, which makes it public.
