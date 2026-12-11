# Checking a published site

Give an address, get the oldest version of each browser that can run the site, and the feature that
decides it. Nothing to install in the site, no source code needed: browser-requirements downloads what a
browser would and reads it.

```bash
npx browser-requirements site google.com
```

```text
Minimum browser requirements (output, 5 files, BCD 8.1.12)

Browser              Minimum  Limited by         Where
Chrome               116      AbortSignal.any    www.gstatic.com/og/_/js/k=og.asy.en_US.…:298:122
Firefox              148      trustedTypes       www.google.com/xjs/_/js/k=xjs.hd.es.QU…:527:454
Safari               26.2     Window.navigation  www.google.com/(page):8:390
…
```

The same table, the coverage line, the styles and markup lines, and `--details`, `--format json` and
`--format summary` work as for [`analyze`](cli.md#analyze). In JSON, `analyzed.url` holds the page
address after redirects and the User-Agent used.

## A site that works today

A published site already runs in today's browsers. So when a feature is missing in the current release
of a browser (WebXR in Firefox and Safari, `<meta name="theme-color">` in Firefox), the site must work
without it there: it uses it only where available, and it doesn't count, in that browser or any other.
Partial support counts as support for the same reason.

These features are listed apart: "Used only where available" in the text, `optional.missingIn` on each
finding in JSON (and `options.worksToday`), and on the web page. `--count-missing` turns this off and
reads the site like your own code, where a missing feature is a requirement.

## The web page

```bash
npx browser-requirements serve            # http://127.0.0.1:3000/
npx browser-requirements serve --port 8080 --host 0.0.0.0
```

A page where you paste an address and see the browsers table, the features behind each minimum, the
coverage, and the files that couldn't be read. `?url=example.com` in the address starts an analysis, so
results can be linked. The page loads nothing from third parties.

The server is meant to be put on the internet:

- **It only downloads from public addresses.** An address that resolves to a private, loopback,
  link-local or carrier-grade NAT network is refused, after each redirect and at connection time, so
  the server can't be used to reach the network it runs in. `--allow-private` lifts this, for a server
  nobody else can reach.
- **Limits.** Two analyses at a time (others get `429`), ten per client address per minute, 10 s and
  5 MB per file, 60 files and 25 MB per site.
- `GET /healthz` answers `ok`. `PORT` sets the port when `--port` is not given.

`POST /api/analyze` with `{ "url": "example.com" }` answers a summary in JSON: `page`, `files`,
`browsers` (each with `minimum` and `because`, the features with where they are), `baseline`,
`coverage`, `styles`, `markup`, `skipped`, and the data versions. Errors answer
`{ "error": "…" }`: `400` for a bad request, `422` for an address that can't be analysed, `429` when
busy or over the limit.

## What is read

1. The page, as served to a current desktop Chrome (`--user-agent` to change it). Its markup and inline
   scripts and styles count as for [HTML pages](html.md).
2. Its scripts (`<script src>`, classic and modules), module preloads, and the modules they import,
   followed through `import` and `import()` with literal addresses.
3. Its stylesheets (`<link rel="stylesheet">`).

`<script nomodule>` is not read: browsers that run modules skip it, so it doesn't raise a minimum.

## Limits of reading a site from outside

Reading a published site is less exact than reading your own build, and the table says what the code
uses, not that the site was tried:

- **No source maps, no packages.** Findings are not blamed on npm packages, and polyfills are only
  recognised by their patterns.
- **Feature checks the reading doesn't recognise.** Minified code tests for features in many ways. Common
  ones are recognised (`typeof`, `in`, `?.` and its compiled form, `!x`, comparisons, terser's
  `'u' > typeof x`, checks stored in variables or returned by small functions), but code
  that only runs in some cases (a VR session, a touch event) still counts. A minimum that looks too high
  usually comes from such code: check the feature named and its line.
- **What the server sends to others.** Sites can send different code to other browsers, to other
  countries, or to signed-in users. Only what was sent to this request is read.
- **What runs later is not followed**: scripts added by code at run time, workers, iframes, and
  `@import` in stylesheets.
- "Current release" is the one in the support data the tool ships, shown as `BCD` in the report.

For your own site, analysing the build ([Analysing your build](build-output.md)) is more exact: it
follows source maps to your files and your dependencies.
