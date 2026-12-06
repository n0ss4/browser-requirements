# Recipes

Short answers to common tasks. Commands use `npx browser-requirements`. If it's installed in your project,
`npx` picks the local version.

## Find out why the app breaks on an old browser

A user on Safari 15 reports a blank page. Ask the tool which code needs more than Safari 15:

```bash
npx browser-requirements check src --targets "safari >= 15"
```

```text
✗ Safari 15: needs 16
    Array.prototype.toSorted (Safari 16)
      src/cart/sort.ts:5:10  return copy.toSorted((a, b) => a.price - b.price);
```

Every feature above the target is listed with every place it's used. Run it on your build
(`check dist --kind output --targets …`) to include dependencies.

## Lower your minimum browsers

```bash
npx browser-requirements analyze src --browsers safari --details
```

The `next:` lines show what the minimum becomes if you remove the top feature, then the one after:

```text
Safari:
  next: structuredClone 15.4
  next: Navigator.clipboard 13.1
```

Replace, guard (`if (…) … else …`) or polyfill the features from the top down, and re-run.

## Turn your minimums into browserslist targets

Once you've accepted the minimums, write them down so Babel, Autoprefixer and `check` all use them:

```bash
npx browser-requirements analyze src --format json \
  | jq -r '[.browsers[] | select(.minimum != null) | "\(.browser) >= \(.minimum)"] | join(", ")'
# chrome >= 110, edge >= 110, firefox >= 115, safari >= 16, safari_ios >= 16, …
```

browserslist uses different names for some browsers. Map them before writing `.browserslistrc`:
`safari_ios` → `ios_saf`, `chrome_android` → `and_chr`, `firefox_android` → `and_ff`,
`samsunginternet_android` → `samsung`.

```text
# .browserslistrc
chrome >= 110
edge >= 110
firefox >= 115
safari >= 16
ios_saf >= 16
samsung >= 21
```

From then on, `npx browser-requirements check src` uses this file automatically.

## Find the feature id of a finding

Suppressions need the feature id (an MDN browser-compat-data key):

```bash
npx browser-requirements analyze src --format json \
  | jq -r '.findings[] | "\(.feature)\t\(.location.file):\(.location.line)"'
```

```text
javascript.builtins.Array.toSorted	src/cart/sort.ts:5
api.structuredClone	src/ui/share.ts:9
```

## Ignore tests, stories and generated code

```json
{
  "ignore": ["**/*.test.*", "**/*.spec.*", "**/*.stories.*", "**/__mocks__/**", "src/generated/**"]
}
```

Or once, on the command line: `--ignore "**/*.test.*" --ignore "**/*.stories.*"`.

## Accept a feature you polyfill yourself

If your polyfill isn't one the tool recognizes:

```json
{
  "suppressions": [
    { "feature": "api.ResizeObserver", "reason": "polyfilled by @juggle/resize-observer in src/polyfills.ts" }
  ]
}
```

## Check that a polyfill is recognized

```bash
npx browser-requirements analyze dist --kind output --details | grep '^polyfilled'
```

```text
polyfilled Array.prototype.at by an install pattern at src/polyfills.ts:2:6
polyfilled Array.prototype.toSorted by core-js (node_modules/core-js/modules/es.array.to-sorted.js:1:1)
```

If your polyfill doesn't appear, see [polyfills](build-output.md#polyfills) for the recognized shapes.

## Find which dependency raises your minimum

```bash
npm run build
npx browser-requirements analyze dist --kind output --format json \
  | jq -r '.findings[] | select(.origin.type == "dependency" and .confidence == "certain") | "\(.origin.package) \(.origin.version // "")\t\(.name)"' \
  | sort -u
```

Then check the table: a `Where` column pointing into `node_modules/<package>` means that package sets the
minimum.

## Publish your library's browser requirements

Write the [compatibility manifest](manifests.md) when preparing a release, and check it before publishing:

```bash
npm run build && npx browser-requirements manifest dist --kind output --write
git commit -am "chore: update browserRequirements"
```

```json
{
  "scripts": {
    "prepublishOnly": "npm run build && browser-requirements manifest dist --kind output --check"
  }
}
```

## See which dependencies' manifests raise your minimum

```bash
npx browser-requirements analyze src --format json \
  | jq -r '.browsers[] | select(.limitedByPackages | length > 0) | "\(.browser) \(.minimum): \([.limitedByPackages[] | "\(.package) \(.version // "")"] | join(", "))"'
```

Or run `analyze src --no-inherit` to see your own code's minimums alone.

## Compare your branch with main, locally

```bash
git worktree add --detach /tmp/main-copy origin/main
(cd /tmp/main-copy && npm ci && npx browser-requirements analyze src --format json --output "$OLDPWD/base.json")
git worktree remove --force /tmp/main-copy

npx browser-requirements analyze src --format json --output head.json
npx browser-requirements compare base.json head.json
```

No output means no minimum changed. Install dependencies in the copy (`npm ci`) so both reports inherit
the same dependencies' manifests.

## Check only the browsers you care about

```bash
npx browser-requirements analyze src --browsers safari,safari_ios,samsunginternet_android
```

Or set `"browsers"` in the config file so everyone sees the same table.

## Add it to package.json scripts

```json
{
  "scripts": {
    "browsers": "browser-requirements analyze src",
    "browsers:check": "browser-requirements check src",
    "browsers:build": "npm run build && browser-requirements analyze dist --kind output"
  }
}
```

## Monorepos

Run it per package, from each package's folder, so paths and config files stay local:

```bash
for pkg in packages/*/; do
  echo "== $pkg"
  (cd "$pkg" && npx browser-requirements analyze src --browsers safari,firefox)
done
```

Each package can have its own `browser-requirements.config.json`.

## Analyse a single file or a snippet

```bash
npx browser-requirements analyze src/cart/sort.ts
```

## Keep reports as CI artifacts

```yaml
      - run: npx browser-requirements analyze src --format json --output browser-requirements.json
      - uses: actions/upload-artifact@v4
        with:
          name: browser-requirements
          path: browser-requirements.json
```

Reports are deterministic, so you can diff them over time or feed them to dashboards.
