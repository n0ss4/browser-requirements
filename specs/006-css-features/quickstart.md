# Quickstart: CSS Features

1. `browser-requirements analyze tests/fixtures/css` → a "Styles need …" line limited by the newest CSS feature; "Runs on" unchanged.
2. `… --details` → each CSS finding at its line and column; none for the look-alikes.
3. `… --css count --format json` → CSS features in `browsers`, no `styles`.
4. `check tests/fixtures/css --css count --targets "safari 15"` → exit 1, with a fix line.
5. `… --css off` → no CSS findings.
