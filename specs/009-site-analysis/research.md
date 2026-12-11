# Research: Site Analysis

## R1 Fetching

- **Decision**: Node's `http`/`https` with a `lookup` hook that rejects private addresses, manual redirects
  (each target re-checked), gzip/deflate/br, size and time caps. No new dependency.
- **Rationale**: `fetch` can't check the resolved address at connection time, which leaves DNS rebinding
  open; the hook sees the address actually connected to.
- **Alternatives**: `fetch` with a pre-resolve (rebinding window), a headless browser (heavy, executes
  untrusted code, needs a sandbox).

## R2 What to read

- **Decision**: static: `script[src]` (JS types), `link[rel=stylesheet]` (not alternate), `link[rel=
  modulepreload]`, module imports with literal specifiers, `<base href>` honoured; `nomodule` skipped.
- **Rationale**: the files a browser fetches before running anything, without executing the site's code.
- **Alternatives**: running the page (what it loads later too, but untrusted code on the server).

## R3 Analysis

- **Decision**: units in memory passed to `analyzeOutput` with an empty root and `inherit: false`; a unit
  carries its language. Names `host/path?query`, long paths and queries shortened, duplicates numbered.

## R4 Server

- **Decision**: `node:http`, one page with its own script and stylesheet, CSP `default-src 'self'`, an
  API that returns a summary (not the thousands of findings), 2 analyses at a time, 10 per client per
  minute, 4 KB request bodies.

## R5 Minified code checks

- **Decision**: add the check patterns found on real sites (google.com, github.com): negated reads,
  well-known symbols as member keys, stored reads used through `?.`, `if (d?.x)`, and own method names.
- **Benchmark**: google.com went from Chrome 142 / Safari 27.3 to Chrome 116 / Safari 26.2. The remaining
  high minimums come from code that only runs in some cases (WebXR, touch events), which static reading
  can't tell apart: documented.
