# Contract: Output

## Text (`analyze`, `report` mode)

After the Baseline and coverage lines, when CSS findings exist:

```text
Styles need Chrome 120 · Edge 120 · Firefox 121 · Safari 17.2 · … (limited by :has(), CSS nesting)
  Browsers below ignore these styles: the page runs but looks different. --css count makes them requirements.
```

`--details` lists CSS findings in the findings table, with the note `style, not counted` in `report` mode.

## JSON

```json
"options": { "includePolyfilled": false, "inheritDevDependencies": false, "css": "report" },
"styles": { "browsers": [ { "browser": "safari", "minimum": "17.2", "limitedBy": ["css.selectors.nesting"], "next": [] } ] }
```

## CLI

`--css <report|count|off>` on `analyze` and `check`. Invalid value: exit 2.

## Fix lines (`count` mode)

```text
fix: older browsers ignore it. Give a fallback with @supports (aspect-ratio: …) { … }, or require Safari 15
fix (likely): transpilable; Lightning CSS, postcss-nesting or the bundler's CSS targets can lower it
fix: cannot be detected with @supports. Require Safari 17.2, or accept that older browsers ignore it
```
