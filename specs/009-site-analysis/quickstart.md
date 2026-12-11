# Quickstart: Site Analysis

```bash
pnpm dev site google.com
pnpm dev site github.com --format json | jq .analyzed.url
pnpm dev serve   # open http://127.0.0.1:3000/?url=google.com
pnpm vitest run tests/integration/site.test.ts tests/unit/guards.test.ts
```
