# Quickstart: HTML Features

```bash
pnpm dev analyze tests/fixtures/html                       # Markup needs … (limited by popover="hint", …)
pnpm dev analyze tests/fixtures/html --details             # findings marked "markup, not counted"
pnpm dev check tests/fixtures/html --html count --targets "safari 15" --browsers safari   # exit 1, fixes
pnpm vitest run tests/unit/html-detect.test.ts tests/integration/cli-html.test.ts
```
