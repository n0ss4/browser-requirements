# How it works

This page explains how the tool reaches its answers, where the data comes from, and what it can't see.
You don't need any of this to use the tool. It helps when you want to know why a result is what it is.

## The pipeline

```text
files ──► parse ──► detect features ──► look up support ──► minimum per browser ──► report
          (oxc)     (scope-aware)        (MDN BCD)           (newest certain,
                                                              counting finding)
```

1. **Find files.** JavaScript and TypeScript files under the paths you give, plus `.css` and `.html`
   files ([Stylesheets](css.md), [HTML pages](html.md)), minus ignored ones.
   `node_modules` is skipped when analysing source.
2. **Parse** each file with [oxc](https://oxc.rs), a fast JavaScript/TypeScript parser. Files that don't
   parse are listed as skipped; the rest of the analysis goes on.
3. **Detect features.** The tool walks the syntax tree with scope analysis, so it knows whether a name
   refers to the browser's global or to something you declared yourself. A local variable called `fetch`
   is not the Fetch API.
4. **Look up support** for each feature in MDN browser-compat-data.
5. **Compute the minimums.** For each browser, the minimum is the highest "supported since" version among
   the findings that count: certain, not guarded, not suppressed and not polyfilled.
6. **Report** the minimums, the features that set them, their locations, and everything that didn't count.

The analysis never runs your code, never downloads anything, and gives the same output for the same input.

## What it detects

About 2,700 JavaScript features, in three groups, plus about 3,700 CSS and 740 HTML features
([Stylesheets](css.md), [HTML pages](html.md)):

| Group | Examples |
| --- | --- |
| **JavaScript built-ins**: global objects, static methods, prototype methods | `Object.groupBy`, `Promise.withResolvers`, `[].toSorted()`, `"".replaceAll()`, `new WeakRef()`, `Intl.Segmenter` |
| **Web APIs**: global functions, interfaces and members of browser objects | `structuredClone`, `fetch`, `new ResizeObserver()`, `navigator.share`, `URL.canParse`, `document.startViewTransition` |
| **Syntax** | optional chaining `?.`, nullish coalescing `??`, `??=`/`||=`/`&&=`, class fields and private members `#x`, static blocks, top-level `await`, `import.meta`, numeric separators, regex flags `s`/`d`/`v`, `using`, import attributes, BigInt literals, async functions and generators, optional catch binding, hashbang comments |

TypeScript-only syntax (types, interfaces, enums' type side) never reaches the browser, so it isn't
counted. When you analyse source, syntax is reported *as written*; your transpiler may rewrite some of it
for older browsers. Analyse the [build output](build-output.md) to see what really ships.

## Confidence

JavaScript doesn't say what type a value has, so each finding gets a confidence level.

**Certain** when the tool knows what the code refers to:

- a global name that isn't shadowed: `structuredClone(x)`, `new ResizeObserver(cb)`;
- a member of a known global object: `Object.groupBy(…)`, `navigator.share`, `URL.canParse(…)`;
- a method called on a value whose type is known locally: a literal (`[1, 2].at(-1)`, `"a".at(0)`,
  `/x/v`), a `new` expression (`new Map().getOrInsert()`), or a `const` holding one of those;
- syntax, which is always certain.

**Probable** when it looks like a built-in method but the value could be anything:

```js
function last(list) {
  return list.at(-1); // list could be an Array, a String, a TypedArray or your own class
}
```

Only certain findings set minimums. Probable ones never disappear: they're in `--details` and the JSON
report, and the text report warns with "Could rise to …" when they would raise a minimum.

**In build output** (`--kind output`) one more rule applies, because minifiers erase almost every hint: a
method call is also certain when its name is compound camelCase (`toSorted`, `findLast`, `replaceAll`,
`padStart`) and belongs to a single built-in. Arrays and typed arrays count as one built-in for this rule.
Names shared by several built-ins (`at`, `includes`) and single words (`with`, `push`, `dispose`) stay
probable. This rule was tuned on the minified TypeScript compiler (3.4 MB): without it, generic method names
pushed Safari's minimum from 13.1 to 27.3; with it, both source and minified analyses agree on 13.1.

## Feature checks (guards)

Uses inside a check for the same feature are *guarded* and don't count, because the code already handles
browsers without it. The tool recognizes:

```js
if (navigator.share) { navigator.share(data) }                // truthiness
if ('share' in navigator) { … }                               // the in operator
if (typeof structuredClone === 'function') { … }              // typeof
typeof structuredClone !== 'undefined' && structuredClone(x)  // logical and
navigator.share?.(data)                                       // optional call
const copy = 'structuredClone' in globalThis ? structuredClone(x) : clone(x); // conditional
```

The use has to be *inside* the checked branch. Not followed (yet): early exits
(`if (!window.ResizeObserver) return;` followed by the use), checks in another function, and checks stored
in a variable for later. Use one of the forms above, or [suppress](configuration.md#ignoring-findings)
the finding with the reason.

## Support data

- **Versions** come from [MDN browser-compat-data](https://github.com/mdn/browser-compat-data) (BCD), the
  data behind MDN's compatibility tables.
- **Only full support counts.** Support behind a flag, with a vendor prefix, under another name, or marked
  as a partial implementation doesn't. When partial support exists earlier, the report shows it as
  `16 (partial 15.4)`.
- **Missing data is never "supported".** A browser without an entry is reported as `unknown`; a feature
  that never shipped is `not supported`.
- **Baseline** labels come from [web-features](https://github.com/web-platform-dx/web-features), the
  data behind [Baseline](https://web.dev/baseline).
- **Polyfill coverage** for core-js comes from
  [core-js-compat](https://github.com/zloirock/core-js/tree/master/packages/core-js-compat).

The data is compiled into the package at release time, so every version of the tool gives the same
answers forever, and each report records the dataset versions it used. Upgrading the tool updates the
data; if a minimum changes after an upgrade, the [comparison](cli.md#compare) notes that the data changed.

## Limitations

Things the tool doesn't see, or can't be sure about:

- **CSS preprocessors and templates** aren't analysed: Sass, Less, CSS in JavaScript, and framework or
  server templates (JSX markup, Vue, Svelte, Jinja). Analyse the CSS and HTML they build instead.
- **Dynamic access** isn't followed: `window[name]()`, `obj[method]()`, `eval`, `new Function`.
- **Types across functions** aren't inferred. `items.toSorted()` is probable unless `items` is known
  locally, even if TypeScript knows it's an array.
- **Runtime behaviour changes** without a new API (a bug fix, a changed default) aren't features in BCD,
  so they can't be detected.
- **Code loaded at runtime**, like scripts from a CDN, isn't part of the files you analyse.
- **Polyfill loading** isn't verified: a recognized polyfill covers its feature everywhere in the
  analysis. Make sure it's actually loaded before the code that needs it.
- **Remote source maps** aren't downloaded.

If a result looks wrong, `--details` shows every finding and why it counted. Please
[open an issue](https://github.com/n0ss4/browser-requirements/issues) with a small example.

## FAQ

**How is this different from eslint-plugin-compat or es-check?**
Those check your code against browsers you've already chosen and tell you what breaks. This tool tells you
the minimum each browser needs and the line responsible, and tracks changes per pull request. You can use
both: this one to choose and watch your targets, a linter to enforce them in the editor.

**Why does it say Safari 16 when my app works on Safari 15?**
Probably because the code that needs Safari 16 isn't reached on the pages you tried, or a polyfill the tool
doesn't recognize covers it. Check the "Where" column. If it's a polyfill, [suppress the
finding](configuration.md#ignoring-findings) with the reason.

**Why does my source say one thing and my build another?**
Your transpiler lowers some syntax (so the build needs less), and your bundle includes dependencies and
polyfills (so the build may need more, or less). The build is what users run; see
[Analysing your build](build-output.md).

**Does it send my code anywhere?**
No. It runs locally, offline, and never downloads anything, not even remote source maps.

**Why is a finding "probable" when TypeScript knows the type?**
The tool doesn't run the TypeScript type checker, which would make it much slower and require your full
project setup. It uses local, certain facts only, and keeps the rest visible as probable.

**How fast is it?**
Around one second for the 8.7 MB TypeScript compiler, on a laptop. Most projects take a fraction of that.
