# Publishing and inheriting requirements

`engines.node` tells tools which Node.js versions a package needs. A **compatibility manifest** does the
same for browsers: a library publishes the oldest version of each browser its code runs on, and every app
that depends on it inherits those minimums, without re-analysing the library.

The manifest lives in the library's own `package.json`, under `browserRequirements`:

```json
{
  "name": "list-utils",
  "version": "2.0.0",
  "browserRequirements": {
    "schemaVersion": "1.0.0",
    "generator": { "name": "browser-requirements", "version": "0.3.0" },
    "analyzed": "output",
    "datasets": { "browser-compat-data": "8.1.12", "web-features": "3.49.0" },
    "browsers": {
      "chrome": { "minimum": "110", "limitedBy": ["javascript.builtins.Array.toSorted"] },
      "safari": { "minimum": "16", "limitedBy": ["javascript.builtins.Array.toSorted"] }
    },
    "where": { "javascript.builtins.Array.toSorted": "dist/index.js:1:33" },
    "baseline": { "status": "high", "year": 2023 },
    "suppressions": []
  }
}
```

Because it is a `package.json` field, the npm registry shows it with the package metadata:
`npm view list-utils browserRequirements` works without downloading anything. The format is an open
specification that any tool can produce or read: see the [manifest specification](manifest-spec.md) and
its [JSON schema](../schemas/manifest-1.json).

## For library authors: publish a manifest

Generate the manifest from what you publish, and write it into `package.json`:

```bash
npm run build
npx browser-requirements manifest dist --kind output --write
```

Commit the change with the release. To make sure the published manifest is never out of date, check it
before publishing:

```json
{
  "scripts": {
    "prepublishOnly": "npm run build && browser-requirements manifest dist --kind output --check"
  }
}
```

`--check` exits with code `1` when `browserRequirements` is missing or differs from what the code needs
now, and prints what changed:

```text
browserRequirements in package.json is out of date:
  safari: 15.4 → 16
```

A tool upgrade alone never makes a manifest stale: `generator.version` is ignored by the check. A new data
version can, when it changes a minimum.

Good to know:

- The manifest describes **your own code only**. Inheritance is always off when generating it: your
  dependencies publish their own manifests, and apps read them all, so nothing is counted twice.
- Analyse the build output (`--kind output`) rather than the source when you can: it is what users get.
- The manifest is a pure function of the report, so it always agrees with `analyze`. You can also build it
  from a saved report: `browser-requirements manifest --report report.json`.
- Suppressions you apply are listed in the manifest with their reason, so consumers can see what was
  excluded on purpose.

See all options in the [CLI reference](cli.md#manifest).

## For apps: inherit your dependencies' minimums

Nothing to do: `analyze`, `check` and the GitHub Action read the manifests of your installed dependencies
by default. Rows set by a dependency name the package instead of a line of your code:

```text
Browser   Minimum  Limited by                Where
Chrome    117      Object.groupBy            deep-dep 1.2.0 (manifest)
Safari    16       Array.prototype.toSorted  list-utils 2.0.0 (manifest, BCD 7.2.0)
...

Inherited: 2 manifests used, 1 dependency without a manifest, 1 not installed
Invalid manifests: bad-lib 0.1.0 (unsupported schemaVersion 2.0.0)
```

- `BCD 7.2.0` appears when the library computed its manifest with a different version of the browser data
  than yours. Its published minimums are used as they are.
- `--details` lists every inherited package with its minimums, limiting features and data versions, and
  the dependencies without a manifest.
- `check` names the package when it breaks a target:
  `list-utils 2.0.0 (manifest): Array.prototype.toSorted`.

### Which dependencies are read

1. The package of the analysed code: the nearest `package.json` at or above the analysed paths. In a
   monorepo, `analyze apps/web/dist` uses `apps/web/package.json`, wherever you run it from.
2. Its `dependencies` and `optionalDependencies`, and theirs, transitively. `devDependencies` only with
   `--inherit-dev-dependencies` (or `"inheritDevDependencies": true` in the config), for apps that keep
   bundled libraries there. `peerDependencies` are not followed: you install them yourself.
3. Packages are found like Node finds them (npm, Yarn and pnpm layouts). Only `package.json` files are
   read: no lockfile, no network, no code is executed.

Dependencies that are declared but not installed are listed as not installed. When none is installed (a
fresh checkout), the report says `Inherited: none (dependencies are declared but not installed)` instead of
pretending there are no requirements. A manifest that doesn't validate is reported and ignored, never
partly used.

Turn inheritance off with `--no-inherit` or `"inherit": false` in the
[config file](configuration.md#keys).

### Bundled dependencies

When you analyse your build output with source maps, the code of a dependency inside the bundle is
analysed directly, and its manifest is not used: what ships is the truth (tree-shaking may have removed
the parts that needed newer browsers). The manifest is still compared with what the analysis found:

```text
Inherited: 1 manifest used, 2 measured in the bundle, 0 dependencies without a manifest
  ⚠ lagging-lib 1.0.0: the bundled code needs Safari 15.4, its manifest says 15 (manifest ignored, analysis used)
```

A warning means the bundled code needs more than its manifest says: the manifest is stale or wrong, worth
telling the library's authors. The opposite case (the bundle needs less, usually thanks to tree-shaking) is
normal and only shown with `--details`. Dependencies that are not in the bundle (externals, scripts loaded
from a CDN) keep using their manifest.

### In pull requests

When a dependency upgrade raises a minimum, the comparison and the pull request comment name it:

```text
| Safari | 15.4 | ⬆️ **16** | `list-utils` 1.4.0 → 2.0.0 (manifest): `Array.prototype.toSorted` |
```

The base and the head need their dependencies installed for this to work. If one of them was analysed
without `node_modules`, the comparison falls back to your code's own minimums and adds a note, instead of
reporting every inherited minimum as a raise. See [CI and pull requests](ci.md#good-to-know).
