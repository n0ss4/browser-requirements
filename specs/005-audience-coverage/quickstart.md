# Quickstart: Audience Coverage

1. `pnpm build`; in `tests/fixtures/audience`, run `analyze src --usage stats.json`: the covered, left-out
   and unknown shares match the hand computation in the test.
2. `analyze src` (no option): `Covers …% of global usage (caniuse-lite …)`.
3. `analyze src --usage ES`: `usage in ES`. `--usage XX` and `--usage missing.json`: exit 2.
4. Remove the top recovery feature from a copy; re-run: coverage rises by its share.
5. `compare` a base and head report: `Estimated impact` line; with different `--usage`: a note instead.
