# HTML pages

`analyze` and `check` also read `.html` and `.htm` files: which browser versions support the elements and
attributes a page uses (`<dialog>`, `popover`, `inert`, `<input type="date">`, `<search>`…), and where.
The page's `<style>` blocks and `style` attributes are analysed as [CSS](css.md), and its inline scripts
as JavaScript.

```text
Markup needs Chrome 114 · Edge 114 · Firefox 125 · Safari 17 · … (limited by popover attribute, <search>)
  Browsers below ignore these elements and attributes: the page loads without what they add. --html count makes them requirements.
```

## Why markup has its own line

A browser that doesn't know an element or attribute ignores it: `<dialog>` shows its content inline,
`popover` content is always visible, `loading="lazy"` loads at once. The page still loads. So, as with
[stylesheets](css.md), HTML findings don't change the "Runs on" minimums, targets, coverage, comparisons or
the runtime guard by default; they get their own minimums.

| `html` (config) / `--html` | What happens |
| --- | --- |
| `report` (default) | HTML pages are analysed; their minimums are reported apart, under `markup` |
| `count` | HTML features count like any other: minimums, `check`, coverage, comparisons, runtime guard |
| `off` | `.html` files are not analysed, inline scripts and styles included |

The line is printed only when the markup needs more than the code for some browser: every page has
`<html>` and `<body>`, and saying so adds nothing. The JSON report always has `markup`.

Inline scripts are code, not markup: what they use counts toward the minimums like any JavaScript file.
Inline CSS follows the [`css`](css.md) option.

## What is detected

Support data comes from MDN browser-compat-data `html.*`, like the rest of the tool.

| In your HTML | Feature |
| --- | --- |
| `<dialog>`, `<search>` | the element |
| `<dialog closedby="any">`, `<img loading="lazy">` | the element's attribute |
| `<input type="date">` | the input type |
| `<script type="importmap">`, `<link rel="preload">` | the attribute's value (each token of `rel`) |
| `popover`, `inert`, `enterkeyhint` | global attributes, on any element |
| `popover="hint"` | a value of a global attribute |
| `<style>`, `style="…"` | [CSS](css.md), at its line and column in the page |
| `<script>`, `<script type="module">` | JavaScript, at its line and column in the page |

Not reported: comments, text (`&lt;dialog&gt;`), SVG and MathML elements, and scripts that are not
JavaScript (`type="importmap"`, `application/json`, templates). `<template>` contents are analysed.

Not analysed: templates of frameworks (JSX, Vue, Svelte, Angular) and server templates (Jinja, ERB, PHP).
Analyse the HTML they [build](build-output.md) instead.

## Build output

`analyze dist --kind output` reads the built pages as written: HTML has no source map. The Vite, Rollup,
webpack and Rspack plugins analyse the pages the build emits (Vite's `index.html`, html-webpack-plugin's
pages) with the JavaScript chunks.

## Suppressing

The same comment as in JavaScript, in HTML comment syntax, on the line before:

```html
<!-- browser-requirements-ignore html.global_attributes.inert -- the panel is decorative -->
<section inert>…</section>
```

Config suppressions accept `html.*` ids too. See [Ignoring findings](configuration.md#ignoring-findings).

## Fixes

With `html: "count"`, `check` suggests a fix for each HTML feature that exceeds a target:

```text
fix (likely): import '@oddbird/popover-polyfill';
fix: older browsers ignore it; the page still loads, without what it adds. Accept that, or require Safari 15.4
```

Polyfills are suggested only where importing the package is enough (`popover`, `inert`).
