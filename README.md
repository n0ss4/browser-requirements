# browser-requirements

**Find out which browsers your web app actually works in, and which line of code decides it.**

Video games list *minimum system requirements*. Web apps have them too, but almost nobody knows theirs.
`browser-requirements` reads your JavaScript or TypeScript (source or build output), and your CSS and
HTML, and tells you the **oldest version of each browser** that can run it, together with **the feature
and the line** that set that limit.

```text
$ npx browser-requirements analyze src

Browser              Minimum  Limited by                Where
Chrome               110      Array.prototype.toSorted  src/cart/sort.ts:5:10
Firefox              115      Array.prototype.toSorted  src/cart/sort.ts:5:10
Safari               16       Array.prototype.toSorted  src/cart/sort.ts:5:10
Safari on iOS        16       Array.prototype.toSorted  src/cart/sort.ts:5:10
...
```

Your app needs Safari 16 because of one `toSorted()` call in `src/cart/sort.ts`, line 5. Remove it or
polyfill it, and the minimum drops to whatever the next feature needs.

## Why

One recent method is enough to break a page for everyone on an older phone, and it works fine on every
developer machine, so nobody notices until users complain. Linters can check your code against browsers
you have *already chosen*. This tool answers the question that comes first: **which browsers does my
code need?** Then it keeps that answer up to date on every pull request.

## What it does

- **Minimum version per browser, with the reason.** For Chrome, Edge, Firefox, Safari, Safari on iOS,
  Samsung Internet, Opera, and Chrome and Firefox for Android.
- **How to fix it**: for each feature that exceeds your targets, the polyfill to import, whether your
  transpiler can lower it, or how to guard it.
- **Who you leave out**: the share of users (global, a country, or your own analytics) your minimums
  cover, and the features whose removal recovers the most of them.
- **CSS and HTML too**: `:has()`, nesting, container queries, `<dialog>`, `popover`, with their own
  minimums, because unsupported styles and markup degrade instead of breaking (or count them like code).
- **Pull request comments** when a change raises or lowers a minimum, through a GitHub Action, and the
  **history** of when and why each minimum moved, commit by commit.
- **Any published site**: `browser-requirements site example.com`, or a web page where you paste the
  address (`browser-requirements serve`).
- **A CI gate**: fail the build when the code needs more than the browsers you support.
- **Build tool integrations**: plugins for Vite, Rollup, Rolldown, webpack, Rspack and esbuild, and an
  adapter for Next.js, so every production build ends with your minimums (and fails when they exceed your
  targets). Works with Nuxt, SvelteKit, Astro and React Router too, and warns during development.
- **A polite failure for old browsers**: a tiny check (in the app, or before it loads) lets you show your
  own "please update your browser" message instead of a blank page, from the same minimums.
- **Analysis of what ships**: build output with source maps, findings blamed on the right npm package,
  and polyfills recognized so they don't count.
- **Requirements that travel with packages**: libraries publish their minimums in `package.json`
  (`browserRequirements`, like `engines.node`), and apps inherit them from their dependencies.
- **Honest results**: feature checks (`if (navigator.share)`) never raise a minimum, uncertain findings
  are labelled *probable*, and nothing is dropped silently.
- **Offline and reproducible**: data from MDN browser-compat-data and web-features ships with the
  package, and every report records the dataset versions it used.

## Quick start

Requires Node.js 22.12 or later. No installation needed:

```bash
npx browser-requirements analyze src                           # your minimum browsers, and why
npx browser-requirements check src --targets "safari >= 15.4"  # fail if the code needs more
npx browser-requirements analyze dist --kind output            # what your build actually ships
```

Or add it to a project:

```bash
npm install --save-dev browser-requirements
```

and to your build, so every production build tells you its minimums:

```ts
// vite.config.ts
import { defineConfig } from 'vite';
import browserRequirements from 'browser-requirements/vite';

export default defineConfig({
  plugins: [browserRequirements({ check: 'safari >= 15.4' })], // fail the build when it needs more
});
```

webpack, Rspack, Rollup, Rolldown, esbuild, Next.js and other frameworks:
[Build tool integrations](docs/integrations.md).

## Documentation

| Guide | What you'll find |
| --- | --- |
| [Getting started](docs/getting-started.md) | Your first analysis in five minutes |
| [Reading the report](docs/reading-the-report.md) | Every line of the output explained, plus the JSON format |
| [Build tool integrations](docs/integrations.md) | Plugins for Vite, webpack, Rspack, Rollup, esbuild, Next.js and other frameworks |
| [Analysing your build](docs/build-output.md) | Source maps, dependencies, polyfills, bundler setup |
| [CI and pull requests](docs/ci.md) | GitHub Action, target gates, other CI systems |
| [Configuration](docs/configuration.md) | Config file, targets, ignoring findings |
| [Publishing and inheriting requirements](docs/manifests.md) | The compatibility manifest, for libraries and apps ([specification](docs/manifest-spec.md)) |
| [Telling users their browser is too old](docs/runtime-guard.md) | The runtime guard: your own message instead of a blank page |
| [Stylesheets](docs/css.md) | What your CSS needs, reported apart or counted |
| [HTML pages](docs/html.md) | What your pages need, with their inline scripts and styles |
| [How the requirements moved](docs/history.md) | When and why each minimum changed, commit by commit |
| [Checking a published site](docs/sites.md) | The browsers any site needs, from its address, and the web page |
| [CLI reference](docs/cli.md) | All commands, options and exit codes |
| [Library API](docs/api.md) | Using it from JavaScript or TypeScript |
| [Recipes](docs/recipes.md) | Short answers to common tasks |
| [How it works](docs/how-it-works.md) | Detection, confidence, data sources, limitations, FAQ |

## How it compares

| If you want to… | Use |
| --- | --- |
| Lint source against browsers you already chose | [eslint-plugin-compat](https://github.com/amilajack/eslint-plugin-compat), [eslint-plugin-baseline-js](https://github.com/3ru/eslint-plugin-baseline-js) |
| Check a bundle against browsers you already chose | [es-check](https://github.com/yowainwright/es-check), [es-compat](https://github.com/robatwilliams/es-compat) |
| Add polyfills for what your browsers lack | Babel `preset-env` + core-js |
| **Know the minimum version of each browser, the line that sets it, and when a PR changes it** | **browser-requirements** |

They work well together: use this tool to choose your targets, and a linter to enforce them while you type.

## Status

Analysed: JavaScript and TypeScript (including JSX/TSX), CSS and HTML, in source and build output. Also
compatibility manifests published by libraries and inherited by apps, build tool integrations, the runtime
guard, fix suggestions and audience coverage. See
[docs/VISION.md](docs/VISION.md) for what comes next.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md).

## License

ISC
