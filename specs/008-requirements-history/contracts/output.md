# Output Contract: Requirements History

## Text

```text
Requirements history of src (6 commits, 2026-01-05 → 2026-04-02)

2026-01-05  5a2b996  feat: first version
  Chrome 1 · Safari 3
2026-02-01  5ba8888  feat: sort the cart
  ↑ Chrome 1 → 110 · Safari 3 → 16  Array.prototype.toSorted (src/sort.js:1:34)
2026-03-01  07cd2ae  chore: break the config
  not analysed: browser-requirements.config.json: "css" must be "report", "count" or "off"
2026-04-01  8461b5e  refactor: no toSorted
  ↓ Chrome 110 → 1 · Safari 16 → 3  no longer Array.prototype.toSorted (src/sort.js:1:34)

Now (8879029): Chrome 1 · Safari 3 · 28.06% of global usage
2 commits changed no minimum and are not listed.
Each commit is analysed with today's data and without inherited manifests (past dependencies are not installed).
```

## Markdown

`### Requirements history of `src``, then `| Date | Commit | Change | Why |` rows, then the footer lines.

## JSON

`schemas/history-1.json` 1.0.0.
