# Research: CSS Features

## R1. Parser

- **Decision**: PostCSS's parser, with postcss-selector-parser for selectors and postcss-value-parser for
  values and at-rule preludes.
- **Rationale**: a real parser (constitution) that reads nesting with and without `&`, keeps line and column
  of every node, exposes comments, and is tolerant like browsers. The three packages are small, pure
  JavaScript, and already in most front-end dependency trees.
- **Alternatives**: css-tree (one package, typed AST) fails on nesting without `&` (`.a { .b {} }` becomes
  raw text); Lightning CSS (complete, fast) is a native binary per platform and a transformer, more than this
  needs.

## R2. Mapping constructs to the dataset

Mapping code constructs to dataset entries is this project's job; versions come from the dataset.

| Construct | Dataset entry |
| --- | --- |
| `prop: …` | `css.properties.<prop>` |
| keyword `ident` in the value of `prop` | `css.properties.<prop>.<ident>` (keys that are CSS identifiers only, not notes such as `is_animatable`) |
| `:name`, `::name` | `css.selectors.<name>` |
| `&`, or a rule inside a rule | `css.selectors.nesting` |
| `@name` | `css.at-rules.<name>` |
| media feature `(name…)`, `min-`/`max-` removed | `css.at-rules.media.<name>` |
| `<`, `>`, `=` in a media query | `css.at-rules.media.range_syntax` |
| `selector()` in `@supports` | `css.at-rules.supports.selector` |
| function `name(` | the `css.types` entry named `name` whose MDN page is that function's (`css.types.color.color-mix`) |
| unit | `css.types.length.<unit>`; grouped entries for `dv*`, `lv*`, `sv*` and `cq*` units |

Only these entries are generated into the feature data, so the data grows only by what can be detected.

## R3. Report or count

- **Decision**: option `css`, default `report`: the counting rule (`counts`) excludes features with a `css.`
  id unless the option is `count`. Everything built on it (minimums, Baseline, targets, coverage, remedies,
  comparisons, runtime guard) follows. The report adds `styles.browsers`, the minimums of the CSS findings
  alone, computed by the same function.
- **Rationale**: an unsupported style is ignored, not fatal; and counting by default would fail the gates of
  every team that ships a stylesheet the day they upgrade.

## R4. Guards and prefixes

- Contents of `@supports <condition>` are guarded unless the condition starts with `not`. The condition is not
  analysed. This mirrors feature detection in JavaScript.
- Vendor-prefixed names (`-webkit-…`) are fallbacks or non-standard: not reported.

## R5. Source maps

The URL comment of CSS is `/*# sourceMappingURL=… */`; the source map loader accepts both comment forms.

## R6. Runtime guard and remedies in count mode

- The guard's data gets `kind: "css"` for CSS features, without a probe: the browser version decides
  (guard schema minor bump).
- Remedy for a CSS feature: nesting is transpilable (Lightning CSS, postcss-nesting, the bundler's CSS
  targets); properties, keyword values, selectors and functions can be detected with `@supports`; at-rules,
  media features and units cannot be detected reliably, so the fix is raising the target or accepting the
  degradation.
