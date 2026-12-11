# Research: Runtime Guard

Decisions taken while planning [spec.md](spec.md). Each has the decision, why, and what was rejected.

## R1. One decision core, two deliveries

**Decision**: the decision logic (identify the browser, compare with the minimums, probe features) is
written once, in `src/browser/core.ts`, using only ES5 syntax and ES5 built-ins. It is delivered twice:

- as the library entry `browser-requirements/browser` (ESM, typed), for the in-app check (US1);
- bundled at our build time into an IIFE template (`dist/browser/guard-script.template.js`) with esbuild
  `target: 'es5'`, from which `guard --write --script` produces the pre-app script (US3).

**Why**: both cases must reach the same verdict for the same browser and data. esbuild (already a
devDependency) refuses syntax it cannot lower to ES5, so a later ES2015 construct in `core.ts` fails our
build instead of shipping. TypeScript 7 no longer emits ES5, so the compiler cannot be the guard.

**Rejected**: two implementations (an ES5 script and a modern library) — they would drift; hand-written
ES5 JavaScript with a separate `.d.ts` — loses type checking of the core.

## R2. How the pre-app script gets its data (FR-010)

**Decision**: `guard --write --script <file>` writes one self-contained ES5 file: the template from R1
with the data embedded — only what the check reads (`schemaVersion`, each browser's `minimum`, each
feature's `probe`), to keep the script small; `generator`, `datasets` and `limitedBy` stay in the JSON. The team writes it into their static folder (for example
`public/browser-guard.js`) and commits it; `guard --check` verifies it together with the JSON. Upgrading
the package changes the template, so `--check` asks for a rewrite then too.

**Why**: one synchronous file, no second request, no race with the app; nothing copied by hand; kept
current by the same write/check flow as the manifest. Writing a file in the project when asked is what
`manifest --write` already does; the tool still adds nothing to the build or its output (FR-014).

**Rejected**: a fixed script that fetches the JSON (an extra request, the JSON must be served, the script
copy goes stale on upgrade with nothing to catch it); data in attributes of the script tag (copied by hand).

## R3. Command and options

**Decision**: a new subcommand `browser-requirements guard [paths...]`, mirroring `manifest`:

- no mode: print the data JSON to stdout; `--write`: write the data file (and the script if configured);
  `--check`: exit 1 listing differences when either file is missing or out of date, exit 0 otherwise;
- `--data <file>` (default `browser-requirements.json` in the current directory), `--script <file>`
  (optional; without it no script is written or checked);
- the analyse options of `analyze` (`--kind`, `--browsers`, `--config`, `--ignore`,
  `--include-polyfilled`, `--no-inherit`, `--inherit-dev-dependencies`).

Config file key `guard: { data?: string, script?: string }` gives the defaults for both paths. Build
integrations get `guard: 'write' | 'check' | false` (default `false`), using the config paths and the
build output, like `manifest` (FR-004).

**Why**: one mental model for both generated, committed files. Unlike the manifest, dependencies are
inherited (on by default): the guard is about what the app ships, dependencies included.

## R4. Contents of the data file

**Decision**: a new versioned format (`schemas/guard-1.json`, `schemaVersion: "1.0.0"`), deterministic
(sorted keys and ids, no timestamps), containing:

- `generator`, `analyzed`, `datasets` (as the manifest);
- `browsers`: per configured browser, `minimum` (version, `"not-supported"`, `"unknown"` or `null`) and
  `limitedBy`, equal to the report (FR-002);
- `features`: for each feature in any browser's `limitedBy`, its `kind` (`syntax`, `builtin`, `api`) and,
  when it can be tested, a `probe`: a property path from the global object, e.g.
  `["Array", "prototype", "toSorted"]`.

**Why**: the limiting features are the newest the app uses, so they are the ones an old or spoofed browser
is most likely to lack; probing every finding would grow the file with the app. Probes are data, never
code: the core evaluates them with `in` checks, so no `eval` and no CSP issue.

**Probe derivation** (from the feature's `kind`, `owner`, `member`, `static` in `features.json`,
implemented in `src/data/probes.ts`): `builtin-global` / `web-api` without member → `[name]`;
`builtin-static` → `[owner, member]`; `builtin-instance` → `[owner, "prototype", member]`; static `web-api`
member → `[owner, member]`; other `web-api` member → `[owner, "prototype", member]`.

**Safety rules** (added during implementation and review): a probe that fails in a browser that *does*
support the feature would lock real users out, so a feature gets no probe unless its path is certain:

- **Web APIs get no probe at all** (code review of PR #30). Many are exposed only in workers (`FetchEvent`,
  `FileReaderSync`) or only in secure contexts (`navigator.serviceWorker` on http), and the dataset does
  not record exposure; a Workbox service worker in the build would have made every page fail
  `'FetchEvent' in window`. Identification decides for them. The rules below for Web API members are
  therefore no longer used;
- `SharedArrayBuffer` and its members: only exposed in cross-origin isolated pages;

- names that are not plain identifiers: well-known symbols (`@@iterator`), behaviour sub-features
  (`key_equality_for_zeros`), events (`fullscreenchange_event`), WebGL extension interfaces;
- built-in owners that are not globals (`AsyncGenerator`, `Generator`, `TypedArray` itself);
  `TypedArray` members are probed on `Uint8Array`, which inherits them;
- built-in members that are own properties of instances or have another real name (`Error.cause`,
  `RegExp.lastIndex`, `Object.proto`), some of which the dataset files as static;
- `[LegacyUnforgeable]` Web API members live on the instance: `Window` members are probed on the global,
  `Document` on `document`, `Location` on `location`.

The probe never reads its last link (prototype getters throw when read on the prototype), and an access
that throws counts as present.

**Rejected**: reusing the manifest format as is — it has `where` and `suppressions` (paths into the
project, useless and revealing in a public file) and no probes.

## R5. Identifying the browser (FR-006)

**Decision**: a small ES5 parser in the core maps `navigator.userAgent` (and `navigator.userAgentData`
brands, when present) to a BCD browser id and version, for the 11 browsers the data stores: Edge (`Edg/`),
Opera (`OPR/`), Samsung Internet (`SamsungBrowser/`), Android WebView (`; wv)`), Chrome / Chrome for
Android, Firefox / Firefox for Android, Safari (`Version/` on macOS), Safari on iOS (any iOS browser:
`Version/` when present, else the `OS x_y` version), Opera for Android.

- Unrecognized → `browser: null`; identification is inconclusive and feature detection alone decides.
- A version known to be frozen by UA reduction (iOS `OS 18_6`) that is below the minimum → inconclusive,
  not unsupported: a frozen number is a floor, not the real version.
- A browser not in the data file (not configured) → supported by identification (spec edge case).
- Internet Explorer (`MSIE x` or `Trident/` with `rv:x`) is recognized as `ie`, which the data never lists
  (BCD data is not kept for it). It is unsupported when Edge's minimum is `not-supported` or 79+ (the app
  needs Chromium Edge, so certainly more than IE11); otherwise identification is inconclusive and
  feature detection decides. Added during implementation: a blanket "unsupported when any minimum exists"
  would have blocked IE11 from apps that only use ES5 (almost every app has *some* minimum, e.g. Chrome 5).

**Why**: no dependency (FR-007), small enough for SC-004, and honest about what it cannot tell
(constitution IV). The verdict names the method that decided (`decidedBy`).

**Rejected**: a UA library (size, dependencies); `userAgentData` only (Chromium only, absent in old
browsers, which are the point).

## R6. Combining the two methods

**Decision**: unsupported when identification says the version is below the minimum (or the browser is
`not-supported`) **or** any probe is missing. `decidedBy` lists every method that said unsupported; on a
supported verdict it lists the methods that ran. `missing` lists the features whose probe failed;
`untested` lists limiting features without a probe. `needs` is the current browser's minimum (null when
unrecognized or unconstrained).

## R7. Pre-app script behaviour (FR-011, FR-012)

**Decision**:

- runs immediately when loaded (it belongs in `<head>`, before the app's scripts) and sets
  `browser-supported` or `browser-unsupported` on `<html>` at once, so CSS applies before first paint;
- reveals markup when the DOM is ready (`DOMContentLoaded`, or at once if already parsed; `onreadystatechange`
  fallback for engines without it): every element with `data-browser-unsupported` loses its `hidden`
  attribute;
- fills every element with `data-browser-needs="<browser id>"` with that browser's minimum, and
  `data-browser-needs` with an empty value with the current browser's;
- ships no message (FR-012); with no marked elements only the class is set;
- calls `window.browserRequirementsUnsupported(result)` if the team defined it before the script (FR-013);
  the in-app check takes `onUnsupported` as an option instead.

The script changes nothing else; a test snapshots the DOM before and after.

## R8. Not raising the app's minimums (FR-007, SC-005)

**Decision**: the core uses only ES5 built-ins, and every newer API it touches (`userAgentData`) sits
behind an `in` check that the analyser already treats as a guard. A test analyses `dist/browser/*.js` with
the tool itself and asserts no counting findings above ES5-era support, and a fixture app with the check
added reports the same minimums as without it.

## R9. Testing the old-browser path

**Decision**: no real old browsers in CI. Instead:

- the built script parses with acorn at `ecmaVersion: 5` (acorn added as a devDependency);
- the core runs against a table of real user-agent strings (current, old, reduced, frozen, spoofed,
  unknown) with expected verdicts;
- DOM behaviour runs under Vitest's `happy-dom` environment (happy-dom added as a devDependency), with
  probes stubbed by passing a fake global object;
- gzip size of the template is asserted ≤ 2 KB and the embedded fixture data < 0.5 KB (SC-004). The code
  alone is about 1.95 KB; the data grows with the number of limiting features, so it is measured apart.

**Rejected**: Playwright with old browser builds — heavy, and still not the ES5-era engines that matter.
