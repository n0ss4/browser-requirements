# Quickstart: validating the build tool integrations

Runnable checks that prove each user story end to end. Contracts: [integrations.md](contracts/integrations.md).
Data: [data-model.md](data-model.md).

## Prerequisites

- `pnpm install` at the repository root (bundlers are devDependencies), then `pnpm build`.
- Fixture app: `tests/fixtures/integrations/app`, plain JavaScript. Its newest feature is
  `Array.prototype.toSorted` in `src/list/sort.js`; it imports a dependency (`late-dep`) using
  `Array.prototype.findLast` and a hand-written polyfill (`src/polyfills.js`). Its `vite.config.js`, used
  only by the manual checks below, loads the plugin from `dist/` and passes `BR_TARGETS` as `check`.

## US1: summary at the end of a production build

```bash
pnpm vitest run tests/integration/integrations
```

Expected, for each host (Vite, Rollup, Rolldown, webpack, Rspack, esbuild):

- with the build's own maps on, the captured build output ends with Chrome 110, Firefox 115, Safari 16,
  limited by `Array.prototype.toSorted` at `src/list/sort.js:2` (original line), and the dataset version,
  and the maps are left exactly as the build wrote them;
- with the build's maps off, the same minimums at build locations, a hint saying what is lost, and still no
  `.map` file in the output (the integration never turns maps on, FR-002a);
- the report written with `report.json` equals `browser-requirements analyze dist --kind output --format json`
  on the same build, with and without maps, ignoring `analyzed.build` (SC-002);
- no plugin has a hook that can change the build's options (`config`, `options`, `outputOptions`, …).

Manual check with Vite, from the repository root:

```bash
pnpm exec vite build tests/fixtures/integrations/app
ls tests/fixtures/integrations/app/dist/assets/*.map   # → no such file
```

## US2: the gate

```bash
BR_TARGETS="safari >= 15.4" pnpm exec vite build tests/fixtures/integrations/app ; echo "exit $?"
```

Expected: the build fails (`exit 1`) with `Targets: safari >= 15.4 (from the check option)`,
`✗ Safari 15.4: needs 16`, `Array.prototype.toSorted` and `src/list/sort.js:2:31`. Add a suppression with a
reason to `tests/fixtures/integrations/app/browser-requirements.config.json` and rebuild: exit 0, the
summary shows `Suppressed: 1` and `✓ All targets met`. Delete the file and `dist/` afterwards. The same
checks run for every host in `tests/integration/integrations/gate.test.ts`.

## US3: frameworks

```bash
pnpm build
cd tests/frameworks/<name> && npm install && node check.mjs              # next, angular
cd tests/frameworks/<name> && npm install && node ../check-vite-framework.mjs   # nuxt, sveltekit, astro, react-router
```

as the CI job `frameworks` does (.github/workflows/frameworks.yml). Each fixture depends on the repository
through `file:../../..`.
Expected: the build output contains the one-line summary with Safari 16 limited by `toSorted`; the
server-only feature in each app (`Iterator.prototype.toArray` used in a server route) does not appear;
`analyzed.build.excluded` lists the server outputs (SC-004). For Angular, the build script is
`ng build && browser-requirements analyze dist/app/browser --kind output --format summary`.

## US4: development warnings

```bash
pnpm vitest run tests/integration/integrations/dev
```

Expected (Vite dev server; webpack and Rspack in `development` mode with `watch`; targets `safari >= 15.4`):

- requesting `src/list/sort.js` logs exactly one terminal warning naming `toSorted`, Safari 16 (target 15.4)
  and `src/list/sort.js:2:<column>`; the served module is unchanged;
- requesting it again, or another module using `toSorted`, logs nothing new; with webpack and Rspack,
  editing both modules and rebuilding adds nothing either, and `compilation.warnings` stays empty;
- a guarded use produces no warning, a module with a syntax error is reported by the bundler, never by the
  integration, and without declared targets there are no hints at all (unit tests in
  `tests/unit/integrations/dev.test.ts`, also for suppressed and polyfilled uses) (SC-005).

## Performance

```bash
pnpm bench --integrations
```

Expected: build time with the integration ≤ 110% of without, or + 3 s at most, for the fixture app and the
app the benchmark generates (400 modules, a ~5 MB build), with Vite and webpack (SC-003). Last results:
research.md R13.
