# browser-requirements documentation

New here? Start with **[Getting started](getting-started.md)**.

## Guides

1. [Getting started](getting-started.md): install, run your first analysis, understand the answer.
2. [Reading the report](reading-the-report.md): what each part of the text output means, the terms
   used (*probable*, *guarded*, *polyfilled*…), and the JSON report format.
3. [Analysing your build](build-output.md): run on what you ship, with source maps, dependency names and
   polyfill detection. Includes setup for Vite, webpack, esbuild, Rollup, Next.js and tsc.
4. [Build tool integrations](integrations.md): a plugin for Vite, Rollup, Rolldown, webpack, Rspack,
   esbuild and Next.js that reports the minimums after every build, fails it when targets are exceeded,
   and warns during development. Also Nuxt, SvelteKit, Astro, React Router and Angular.
5. [CI and pull requests](ci.md): comment on pull requests with the GitHub Action, fail builds when
   targets are exceeded, and use it on GitLab or any other CI.
6. [Configuration](configuration.md): `browser-requirements.config.json`, where targets come from, and
   how to ignore files or findings.
7. [Publishing and inheriting requirements](manifests.md): libraries publish their minimums in
   `package.json`, apps inherit them.
8. [Telling users their browser is too old](runtime-guard.md): show your own message instead of a blank
   page, inside the app or before it loads.
9. [Stylesheets](css.md): what your CSS needs (`:has()`, nesting, container queries), reported apart
   because unsupported styles degrade instead of breaking.
10. [HTML pages](html.md): what your pages need (`<dialog>`, `popover`, `inert`), with their inline
    scripts and styles.
11. [How the requirements moved](history.md): when and why each minimum changed, commit by commit.
12. [Checking a published site](sites.md): the browsers any site needs, from its address, on the
    command line or a web page you can host.

## Reference

- [CLI reference](cli.md): `analyze`, `compare`, `check`, `manifest`, `guard`, `history`, `site`, `serve`, every option, exit codes, environment variables.
- [Library API](api.md): `analyze()`, `analyzeOutput()`, `compare()`, `checkTargets()` and friends, with examples.
- JSON schemas: [report](../schemas/report-1.json), [comparison](../schemas/comparison-1.json),
  [configuration](../schemas/config-1.json), [manifest](../schemas/manifest-1.json),
  [runtime guard data](../schemas/guard-1.json), [history](../schemas/history-1.json).
- [Manifest specification](manifest-spec.md): the `browserRequirements` format, for any tool to produce
  or read.

## More

- [Recipes](recipes.md): short, copy-pasteable answers to common tasks.
- [How it works](how-it-works.md): detection, confidence levels, data sources, known limitations and FAQ.
- [Vision](VISION.md): where the project is heading.
