# Contract: Web API

- `GET /` page; `GET /app.js`, `GET /app.css`; `GET /healthz` → `ok`.
- `POST /api/analyze` body `{ "url": string }` (≤ 4 KB, url ≤ 2048 chars) → `200` SiteSummary.
- Errors `{ "error": string }`: `400` bad body, `405` not POST, `413` too large, `422` address refused or
  not fetchable, `429` busy or over 10 per minute per client, `500` unexpected.
- Headers: `content-security-policy: default-src 'self'; …`, `x-content-type-options: nosniff`,
  `referrer-policy: no-referrer`.
