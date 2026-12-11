# Feature Specification: Site Analysis

**Feature Branch**: `feat/analyze-url`

**Created**: 2026-12-12

**Status**: Draft

**Input**: User description: "La finalidad de esta herramienta también, es crear una web y pasar el enlace y con ello identificar estos detalles. Imagina: te paso google.com y me debes decir los navegadores con su versión para correrlo."

## Context

Every command so far reads a project: its source, its build, its git history. Many questions start from
a site instead: which browsers does this site need, as it is served today? The site's own code is public:
a browser downloads the page, its scripts and stylesheets. Reading the same files gives the answer
without access to the project.

## Clarifications

### Session 2026-12-12

- Q: What is the link? → A: The address of a published website (not a repository or a package).
- Q: Where does the web page run? → A: A small server, in this repository, started by a command.
- Q: Where does the code live? → A: In this repository, as part of the package.

Decided without asking (any can be revisited):

- Q: Which files? → A: The page, its scripts (classic and modules, following module imports), module
  preloads and stylesheets, as served to a current desktop Chrome. `nomodule` scripts are not read: browsers
  that run modules skip them.
- Q: How are they analysed? → A: As build output (minified code), without source maps or package blame.
- Q: Safety of a public server? → A: It only fetches public addresses (checked after DNS, after each
  redirect and at connection time) and limits size, time, files and analyses per client.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - The browsers a site needs (Priority: P1)

Someone runs `site google.com` and gets, per browser, the minimum version and the feature behind it, with
the file and line.

**Acceptance Scenarios**:

1. **Given** a page with a classic script, a module that imports another, a stylesheet and inline code,
   **Then** features from all of them are found, and the imported module is read.
2. **Given** a `nomodule` script, **Then** it is not read.
3. **Given** a script that can't be fetched, **Then** it is listed as skipped and the analysis goes on.
4. **Given** a page that can't be fetched, **Then** exit code 2 with the reason.

### User Story 2 - A web page (Priority: P1)

Someone opens the page started by `serve`, pastes an address and sees the same answer: browsers,
versions, features, coverage, styles and markup, and files not read.

1. **Given** `POST /api/analyze {"url"}`, **Then** a JSON summary; errors as `{ "error" }` with 400, 422
   or 429.
2. **Given** `?url=` in the page address, **Then** the analysis starts on load.

### User Story 3 - Safe to host (Priority: P1)

1. **Given** an address that is or resolves to a private, loopback, link-local or CGNAT network, **Then**
   it is refused, also after a redirect.
2. **Given** a too large, too slow, or too many files, **Then** limits apply and are reported.
3. **Given** more than the allowed analyses, **Then** 429.

### User Story 4 - No impossible answers (Priority: P1)

Reported after the first version: github.com said Firefox could not run it, but it does.

1. **Given** a site whose code uses a feature a current browser lacks (WebXR, Web Share), **Then** that
   browser is not reported as unable to run it, and the feature raises no minimum elsewhere.
2. **Given** `--count-missing`, **Then** those features count as in a project analysis.

### Edge Cases

- Minified code tests for features in many ways; common ones are recognised so a site isn't reported as
  needing the newest browsers because of a check.
- Long hashed asset addresses are shortened in the table and stay unique.

## Requirements *(mandatory)*

- **FR-001**: `site <address>` analyses a page, its scripts, module imports, module preloads and
  stylesheets; a bare domain means https.
- **FR-002**: The page's markup and inline code count as for HTML pages; scripts and stylesheets as build
  output.
- **FR-003**: Output as `analyze` (text, JSON, summary); JSON adds `analyzed.url { page, userAgent }`
  (report schema 1.8.0).
- **FR-004**: Fetching: http/https only, no credentials, redirects re-checked, decompression, 10 s and 5 MB
  per file, 60 files and 25 MB per site.
- **FR-005**: `publicOnly` refuses non-public addresses before connecting and at connection time; the
  server always uses it unless `--allow-private`.
- **FR-006**: `serve` serves the page, its script and stylesheet (no third parties, strict CSP), `POST
  /api/analyze`, `GET /healthz`; limits concurrency and analyses per client per minute.
- **FR-007**: Detection recognises more checks common in minified code: `!x.m`, `!!x.m`; a well-known
  symbol used only as a member key or called optionally; a stored read used only through `?.` or
  comparisons; `if (d?.x)` as a check of `d`; and a method name the bundle defines itself stays probable.
- **FR-008**: Library API `analyzeUrl()`, `FetchError`.
- **FR-009**: A published site is assumed to work in today's browsers: a feature missing in the current
  release of any default browser is optional (`finding.optional.missingIn`) and doesn't count anywhere;
  partial support counts as support. `--count-missing` / `worksToday: false` turn this off.
- **FR-010**: More minified checks: `'u' > typeof X` (terser), compiled optional chaining
  (`null == (e = X.m) ? void 0 : e.y`), the else branch of an absence test, a stored check compared with
  `undefined` before an early exit, and a function that only returns a read, called where its result is
  only tested.

## Success Criteria *(mandatory)*

- **SC-001**: On a local test site, every file kind is read and the report validates against the schema.
- **SC-002**: Private addresses are refused in every path (direct, after DNS, after redirect).
- **SC-003**: A large public site (google.com) is analysed in a few seconds, with minimums near what the
  site supports rather than the newest versions.

## Assumptions

- The analysis reads what the server sends to one request; sites may send other code to other browsers,
  countries or users.
- Scripts added at run time, workers, iframes and CSS `@import` are not followed.
