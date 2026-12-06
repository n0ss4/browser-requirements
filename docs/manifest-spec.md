# Browser Requirements Manifest, version 1.0 (draft)

**Status**: draft, published with browser-requirements 0.3.0 | **Schema**:
[`manifest-1.json`](../schemas/manifest-1.json) | **Editors**: browser-requirements maintainers

This document is written to stand on its own: any tool, registry or framework can produce or read a
manifest without using browser-requirements. It is copied to `docs/manifest-spec.md` on release. The key
words MUST, MUST NOT, SHOULD and MAY are to be read as in RFC 2119.

## 1. Purpose

`engines.node` tells tools which Node.js versions a package needs. A **browser requirements manifest**
tells them the oldest version of each browser that can run a package's published code, which features set
that version, and which compatibility data it was computed with, so applications can inherit their
dependencies' requirements without re-analysing them.

## 2. Location

A manifest is the value of the `browserRequirements` key of a package's `package.json`. A package has at
most one manifest. Tools MUST NOT look for it elsewhere.

## 3. Vocabulary

- **Browser id**: a browser identifier of [MDN browser-compat-data] (BCD), e.g. `chrome`, `safari_ios`.
- **Feature id**: a BCD feature key, e.g. `javascript.builtins.Array.toSorted`, `api.structuredClone`.
  Version 1 producers emit `javascript.*` and `api.*` keys; consumers MUST accept any BCD key (`css.*`,
  `html.*`) so later producers can add them without a new major version.
- **Version**: a dotted numeric string (`"16"`, `"15.4"`), compared numerically segment by segment, missing
  segments being `0`.
- **Support**: a Version, `"not-supported"` (some feature has never shipped fully in that browser) or
  `"unknown"` (the dataset has no data). Ordering, from lowest to highest: `null` (no requirement) < any
  Version (numeric order) < `"unknown"` < `"not-supported"`.
- **Full support**: support without flags, vendor prefixes, alternative names or partial implementation.
  Minimums in a manifest MUST be based on full support only.

## 4. Fields

| Field | Required | Meaning |
| --- | --- | --- |
| `schemaVersion` | yes | `"1.<minor>.<patch>"` of this specification |
| `generator` | yes | `{ name, version }` of the tool that computed the manifest |
| `analyzed` | yes | `"output"` when the published build output was analysed, `"source"` when source files were |
| `datasets` | yes | versions of the datasets used; MUST include `browser-compat-data`; SHOULD include `web-features` when a Baseline status is given |
| `browsers` | yes | map browser id → `{ minimum, limitedBy, partialSince?, couldRiseTo? }` |
| `browsers.*.minimum` | yes | the highest full-support Support among the package's required features, or `null` |
| `browsers.*.limitedBy` | yes | feature ids whose support equals `minimum` (empty when `minimum` is `null`) |
| `browsers.*.partialSince` | no | version from which a limiting feature has partial support |
| `browsers.*.couldRiseTo` | no | `{ version, feature }`: the minimum could be this high if uncertain uses were confirmed |
| `where` | no | map feature id → `"path:line:column"`: one place where a limiting feature is used, relative to the package root, in a published file when possible |
| `baseline` | no | `{ status: "high" \| "low" \| false, year? }` per [web-features] Baseline |
| `suppressions` | no | `{ feature, reason }[]`: features the author deliberately excluded, with the reason |

Example:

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
      "firefox": { "minimum": "115", "limitedBy": ["javascript.builtins.Array.toSorted"] },
      "safari": { "minimum": "16", "limitedBy": ["javascript.builtins.Array.toSorted"] }
    },
    "where": { "javascript.builtins.Array.toSorted": "dist/index.js:1:214" },
    "baseline": { "status": "low", "year": 2023 },
    "suppressions": []
  }
}
```

## 5. Producing a manifest

A producer:

1. MUST compute the manifest from the package's own published code, not from its dependencies' code
   unless that code is bundled into the published files. Dependencies publish their own manifests.
2. MUST NOT write minimums by hand or from a version table maintained outside a compatibility dataset.
3. MUST record the dataset versions used.
4. SHOULD analyse the published build output (`analyzed: "output"`) rather than the source.
5. SHOULD list every browser it computed, including those with `minimum: null`.
6. MUST NOT count features used only behind a feature-detection check, or covered by a polyfill the
   package itself installs, toward `minimum`.
7. SHOULD regenerate the manifest for every release and fail the release when it is out of date.

## 6. Consuming manifests

A consumer computing an application's requirements:

1. Reads the manifests of the application's runtime dependencies, transitively (`dependencies` and
   `optionalDependencies`; `devDependencies` only when the application bundles them). It MUST read only
   installed `package.json` files and MUST NOT execute package code.
2. MUST validate each manifest. A manifest with an unsupported major `schemaVersion`, or that does not
   validate, MUST be reported and ignored, never partially used.
3. MUST ignore unknown properties.
4. For each browser, takes the maximum (Section 3 ordering) of its own minimum and every used manifest's
   `minimum`. A browser absent from a manifest contributes nothing for that package.
5. MUST attribute an inherited minimum to the package (name and installed version) and SHOULD show the
   manifest's `limitedBy` and `datasets`.
6. When it also analyses the package's code (for example inside a bundle), SHOULD prefer that analysis,
   and SHOULD report where the analysis and the manifest disagree.

## 7. Versioning and extensibility

- Adding optional fields or accepting new feature-id prefixes is a minor version; consumers of `1.0`
  read `1.x` manifests by ignoring what they do not know.
- Removing or redefining a field, or changing the Support ordering, is a new major version.

[MDN browser-compat-data]: https://github.com/mdn/browser-compat-data
[web-features]: https://github.com/web-platform-dx/web-features
