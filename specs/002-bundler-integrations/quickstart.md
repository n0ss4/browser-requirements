# Quickstart: validating the build tool integrations

Runnable checks that prove each user story end to end. Contracts: [integrations.md](contracts/integrations.md).
Data: [data-model.md](data-model.md).

## Prerequisites

- `pnpm install` at the repository root (bundlers are devDependencies), then `pnpm build`.
- Fixture app: `tests/fixtures/integrations/app`. Its newest feature is `Array.prototype.toSorted` in
  `src/list/sort.ts`; it imports a dependency using `Array.prototype.findLast` and a core-js polyfill.

## US1: summary at the end of a production build

```bash
pnpm vitest run tests/integration/integrations
```

Expected, for each host (Vite, Rollup, Rolldown, webpack, Rspack, esbuild):

- the captured build output ends with Chrome 110, Firefox 115, Safari 16, limited by
  `Array.prototype.toSorted` at `src/list/sort.ts` (original line), and the dataset version;
- with the build's own maps off, no `.map` file exists in the output and findings are still mapped;
- the report written with `report.json` equals `browser-requirements analyze dist --kind output --format json`
  on the same build with maps written, ignoring `analyzed.build` (SC-002).

Manual check with Vite:

```bash
cd tests/fixtures/integrations/app
pnpm vite build        # vite.config.ts uses browser-requirements/vite
ls dist/assets/*.map   # → no such file
```

## US2: the gate

```bash
BR_TARGETS="safari >= 15.4" pnpm vite build ; echo "exit $?"
```

The fixture's `vite.config.ts` passes `BR_TARGETS` as `check`. Expected: build fails (`exit 1`), message names `Array.prototype.toSorted`, `safari 15.4 → 16` and the
location. Add a suppression with a reason to `browser-requirements.config.json` and rebuild: exit 0, summary
shows `Suppressed: 1`.

## US3: frameworks

```bash
pnpm --dir tests/frameworks/<name> install && pnpm --dir tests/frameworks/<name> build
```

for `<name>` in `next`, `nuxt`, `sveltekit`, `astro`, `angular`, `react-router` (CI job `frameworks`).
Expected: the build output contains the one-line summary with Safari 16 limited by `toSorted`; the
server-only feature in each app (`Iterator.prototype.toArray` used in a server route) does not appear;
`analyzed.build.excluded` lists the server outputs (SC-004). For Angular, the build script is
`ng build && browser-requirements analyze dist/app/browser --kind output --format summary`.

## US4: development warnings

```bash
pnpm vitest run tests/integration/integrations/dev
```

Expected (Vite dev server and webpack-dev-server, targets `safari >= 15.4`):

- requesting `src/list/sort.ts` logs exactly one terminal warning naming `toSorted`, Safari 16 (target 15.4)
  and `src/list/sort.ts:<line>`; the served module ends with one `console.warn(...)`;
- requesting it again, or another module using `toSorted`, logs nothing new;
- a guarded or suppressed use produces no warning; the page still renders (SC-005).

## Performance

```bash
pnpm bench --integrations
```

Expected: build time with the integration ≤ 110% of without, or + 3 s at most, for the fixture app and the
5 MB real-world build used by the benchmark (SC-003).
