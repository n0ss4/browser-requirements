# Getting started

This guide takes you from nothing to knowing your app's minimum browsers, and keeping them in check.

## 1. Requirements

- Node.js 22.12 or later.
- A project with JavaScript or TypeScript files (`.js`, `.mjs`, `.cjs`, `.jsx`, `.ts`, `.mts`, `.cts`,
  `.tsx`). Type declaration files (`.d.ts`) are ignored.

You can run the tool without installing it:

```bash
npx browser-requirements --version
```

Or install it in your project, which pins the version (and therefore the browser data) for your team and CI:

```bash
npm install --save-dev browser-requirements
# or: pnpm add -D browser-requirements / yarn add -D browser-requirements
```

## 2. Your first analysis

Point it at your source folder:

```bash
npx browser-requirements analyze src
```

```text
Minimum browser requirements (source, 3 files, BCD 8.1.12)

Browser              Minimum  Limited by                Where
Chrome               110      Array.prototype.toSorted  src/cart/sort.ts:5:10
Edge                 110      Array.prototype.toSorted  src/cart/sort.ts:5:10
Firefox              115      Array.prototype.toSorted  src/cart/sort.ts:5:10
Safari               16       Array.prototype.toSorted  src/cart/sort.ts:5:10
Safari on iOS        16       Array.prototype.toSorted  src/cart/sort.ts:5:10
Samsung Internet     21.0     Array.prototype.toSorted  src/cart/sort.ts:5:10
Opera                96       Array.prototype.toSorted  src/cart/sort.ts:5:10
Chrome for Android   110      Array.prototype.toSorted  src/cart/sort.ts:5:10
Firefox for Android  115      Array.prototype.toSorted  src/cart/sort.ts:5:10

Baseline 2023 (widely available)
Guarded: 2 · Suppressed: 0 · Skipped files: 0
```

## 3. Understand the answer

Read each row as: *"to run this code, a user needs at least **Safari 16**, because of
**`Array.prototype.toSorted`**, used in **`src/cart/sort.ts` at line 5, column 10**."*

- **Minimum** is the oldest version that *fully* supports every feature your code uses.
- **Limited by** is the feature that sets that minimum: the newest one you use.
- **Where** is the first place it is used. If there are more, you'll see `(+2 more)`.
- **Baseline 2023** is the [web-features](https://web.dev/baseline) label for your code as a whole.
- **Guarded: 2** means two uses sit behind a feature check (like `if (navigator.share)`), so they don't
  raise anything: your code already handles browsers without them.

The full explanation of every line is in [Reading the report](reading-the-report.md).

## 4. See what comes next

The headline only shows the top feature. To see what would set the minimum if you removed it, and every
finding, add `--details`:

```bash
npx browser-requirements analyze src --browsers safari,firefox --details
```

```text
Safari:
  next: structuredClone 15.4
  next: Navigator.clipboard 13.1
Firefox:
  next: structuredClone 94
  next: Navigator.clipboard 63

Findings
Where                  Feature                   Confidence  Notes
src/cart/sort.ts:5:10  Array.prototype.toSorted  certain
src/cart/sort.ts:8:44  Array.prototype.at        probable
src/ui/share.ts:2:7    Navigator.share           certain     guarded
src/ui/share.ts:3:5    Navigator.share           certain     guarded
src/ui/share.ts:5:5    Navigator.clipboard       certain
src/ui/share.ts:9:45   structuredClone           certain
```

So if you replaced `toSorted` with `[...items].sort(...)`, Safari's minimum would drop to **15.4**
(`structuredClone`).

`Array.prototype.at` is *probable*: the tool can't be sure `byPrice(items)` returns an array, so it
doesn't count toward the minimum. See [confidence](reading-the-report.md#certain-and-probable).

## 5. Decide what you support, and enforce it

Once you know your minimums, decide which browsers you promise to support and let the tool fail when the
code needs more. Targets use [browserslist](https://browsersl.ist) queries:

```bash
npx browser-requirements check src --targets "safari >= 15.4, firefox >= 115"
```

```text
Targets: safari >= 15.4, firefox >= 115 (from --targets)
✗ Safari 15.4: needs 16
    Array.prototype.toSorted (Safari 16)
      src/cart/sort.ts:5:10  return copy.toSorted((a, b) => a.price - b.price);
1 target not met
```

The command exits with code `1`, so it works as a CI step. If your project already has a browserslist
config (`.browserslistrc` or `"browserslist"` in `package.json`), `check` uses it when you don't pass
`--targets`.

## 6. Where to go next

- **Run it on what you ship:** your build includes dependencies and polyfills that your source doesn't
  show. → [Analysing your build](build-output.md)
- **Get a comment on every pull request** that changes a minimum. → [CI and pull requests](ci.md)
- **Ignore tests, or accept a finding** you've polyfilled. → [Configuration](configuration.md)
