# Stylesheets

`analyze` and `check` also read `.css` files: the same question (which browser versions, and why) for
`:has()`, nesting, container queries, `color-mix()`, `100dvh` and the rest of CSS.

```text
Styles need Chrome 120 · Edge 120 · Firefox 121 · Safari 17.2 · … (limited by CSS nesting, :has)
  Browsers below ignore these styles: the page runs but looks different. --css count makes them requirements.
```

## Why styles have their own line

A browser that lacks a JavaScript feature throws, and the page can stop working. A browser that lacks a CSS
feature ignores the declaration, rule or query: the page runs, but looks or lays out differently. So by
default CSS findings don't change the "Runs on" minimums, targets, coverage, comparisons or the runtime
guard; they get their own minimums.

| `css` (config) / `--css` | What happens |
| --- | --- |
| `report` (default) | Stylesheets are analysed; their minimums are reported apart, under `styles` |
| `count` | CSS features count like any other: minimums, `check`, coverage, comparisons, runtime guard |
| `off` | `.css` files are not analysed |

Use `count` when a style is load-bearing (a layout that collapses without `subgrid`, a dialog that only
appears with `:popover-open`).

## What is detected

Support data comes from MDN browser-compat-data `css.*`, like the rest of the tool.

| In your CSS | Feature |
| --- | --- |
| `aspect-ratio: 1` | the property |
| `display: grid` | the keyword value of the property |
| `:has(…)`, `::backdrop` | pseudo-classes and pseudo-elements |
| `& .x`, or a rule inside a rule | CSS nesting |
| `@container`, `@layer`, `@property`… | at-rules |
| `@media (prefers-color-scheme: dark)` | media features (`min-`/`max-` included) |
| `@media (width >= 600px)` | the range syntax |
| `@supports selector(…)` | `selector()` in `@supports` |
| `clamp()`, `color-mix()`, `oklch()`… | functions |
| `100dvh`, `50cqi`, `1lh` | length units |

Not reported:

- Anything inside `@supports (…) { … }`: that is feature detection, as `if ('x' in y)` is in JavaScript.
  The condition itself is the test. `@supports not (…)` does not guard its contents.
- Vendor-prefixed names (`-webkit-backdrop-filter`): fallbacks or non-standard.
- Comments, strings (`content: ":has()"`) and custom property names (`--aspect-ratio`).

Not analysed: Sass, Less and Stylus sources, CSS written in JavaScript, and `<style>` blocks of components.
Analyse the [built CSS](build-output.md) instead. The bundler plugins analyse JavaScript chunks and HTML
pages, not CSS assets: run `analyze dist --kind output` for the stylesheets they emit. `<style>` blocks and
`style` attributes of [HTML pages](html.md) are analysed.

## Build output

`analyze dist --kind output` reads minified CSS and follows its source map
(`/*# sourceMappingURL=app.css.map */`), so findings point to the original stylesheet and line.

## Suppressing

The same comment as in JavaScript, in CSS comment syntax, on the line before:

```css
.overlay {
  /* browser-requirements-ignore css.properties.inset -- falls back to top and left */
  inset: 0;
}
```

Config suppressions accept `css.*` ids too. See [Ignoring findings](configuration.md#ignoring-findings).

## Fixes

With `css: "count"`, `check` suggests a fix for each CSS feature that exceeds a target:

```text
fix: older browsers ignore it. Give a fallback with @supports selector(:has(…)) { … }, or require Safari 15.4
fix (likely): transpilable; make the transpiler's targets include Safari 15 (Lightning CSS, postcss-nesting or the bundler's CSS targets lower it)
fix: cannot be detected with @supports. Accept that older browsers ignore it, or require Safari 17
```
