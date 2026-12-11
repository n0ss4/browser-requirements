# Research: HTML Features

## R1 Parser

- **Decision**: parse5 with `sourceCodeLocationInfo` (and `scriptingEnabled`).
- **Rationale**: implements the HTML spec's parsing algorithm, so the tree is the browser's; gives offsets
  for elements, each attribute, text and comments; no dependencies besides `entities`.
- **Alternatives**: htmlparser2 (faster, no per-attribute positions, not spec-compliant); a regex scan
  (fails on comments, text, `<template>` and raw-text elements).

## R2 Dataset mapping

- `html.elements.<tag>` → `<tag>`; `html.elements.<tag>.<attr>` → `<tag attr>` (lowercase identifiers
  only: BCD notes such as `aspect_ratio_computed_from_attributes` are left out); `type_<value>` keys of
  `input` → `<input type="value">`; `html.elements.<tag>.<attr>.<value>` → `<tag attr="value">`.
- `html.global_attributes.<attr>` → `attr attribute`; `.<value>` → `attr="value"`.
- An element's own attribute entry wins over the global one of the same name.
- 743 entries in BCD 8.1.12.

## R3 Embedded CSS and JavaScript

- **Decision**: analyse them in a copy of the page where everything else is blanked out with spaces
  (newlines kept), so offsets, lines and columns are the page's own and the detectors need no offset
  arithmetic. All `<style>` blocks and `style` attributes go into one CSS copy; `style="…"` becomes `*{…}`
  by writing `*{` over the two characters before the value and `}` over the closing quote. Each script is
  parsed alone (scripts don't share syntax), as a module for `type="module"`.
- **Alternatives**: shifting line/column of each finding (more code, wrong columns on the first line).

## R4 Counting and display

- Same split as CSS (spec 006 R4): `report` keeps HTML out of every requirement and adds `markup`.
- Every page has `<html>`; the text line would always say "needs Chrome 1". It is shown only when some
  browser's markup minimum is above the code minimum (or the code has none).

## R5 Remedies

- Unsupported markup is ignored, so the default fix is "accept it, or require version X" (`html-ignored`).
- Polyfills are suggested only for packages that apply themselves on import: `@oddbird/popover-polyfill`
  (popover) and `wicg-inert` (inert). dialog-polyfill needs a call per element, so an import alone would be
  a wrong fix; it is not suggested.

## R6 Build output and plugins

- HTML has no source map: in output analysis a page is analysed as written, origin `project`.
- Vite emits `index.html` during its own `generateBundle`. The chunks are still read in the plugin's
  normal-order `generateBundle`; a second plugin (`browser-requirements:pages`, `order: 'post'`) reads the
  pages and finishes the run. Reading everything in `post` fails: Astro moves the client chunks out of the
  bundle before that. Webpack/Rspack: HTML assets of html-webpack-plugin are
  in `processAssets` at the analyse stage.
