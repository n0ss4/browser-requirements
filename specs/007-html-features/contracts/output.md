# Output Contract: HTML Features

## Text

Under the styles line, only when some browser's markup minimum exceeds its code minimum:

```text
Markup needs Chrome 114 · … · Safari 17 · … (limited by popover attribute, <search>)
  Browsers below ignore these elements and attributes: the page loads without what they add. --html count makes them requirements.
```

`--details`: HTML findings get the note `markup, not counted` in `report` mode.

## Fix lines (`check`, `--html count`)

```text
fix (likely): import '@oddbird/popover-polyfill';
fix: older browsers ignore it; the page still loads, without what it adds. Accept that, or require Safari 15.4
```

## JSON (report 1.7.0)

- `options.html`: `report` | `count`.
- `markup.browsers`: rows as in `browsers`.
- `remedies[].guard.reason`: `html-ignored`.
