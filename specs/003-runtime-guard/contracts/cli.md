# Contract: `guard` command, config key and integration option

## `browser-requirements guard [paths...]`

| Option | Default | Description |
| --- | --- | --- |
| `--write` | off | Write the data file, and the script when `--script` or config `guard.script` is set |
| `--check` | off | Exit `1` when either file is missing or out of date, printing each difference |
| `--data <file>` | config `guard.data`, then `browser-requirements.json` | Data file path |
| `--script <file>` | config `guard.script` | Pre-app script path; without it no script is written or checked |
| `--kind`, `--browsers`, `--config`, `--ignore`, `--include-polyfilled`, `--no-inherit`, `--inherit-dev-dependencies` | | As for `analyze` |

- Without `--write` / `--check`: prints the data JSON to stdout.
- `--write` and `--check` together: exit `2` (usage error).
- Exit codes: `0` written / current; `1` (`--check`) out of date or missing; `2` usage or config error;
  `3` internal error. With `--write` / `--check`, messages and differences go to stderr, as for `manifest`;
  without a mode the data goes to stdout.
- `generator.version` and key order never count as differences (a tool upgrade alone is not stale).
- Output is deterministic (FR-003).

Example `--check` output:

```text
browser-requirements.json is out of date:
  safari: 16 → 17.4 (javascript.builtins.Object.groupBy)
public/browser-guard.js is out of date (run guard --write)
```

## Config file

```json
{ "guard": { "data": "src/browser-requirements.json", "script": "public/browser-guard.js" } }
```

Unknown keys inside `guard` are a config error (exit `2`), as for the rest of the file. Next.js builds take
`"next": { "guard": "write" | "check" }`, since the adapter has no options of its own.

## Integration option (Vite, Rollup, Rolldown, webpack, Rspack, esbuild; Next.js via config `next`)

```ts
browserRequirements({ guard: 'write' })  // after each production build
browserRequirements({ guard: 'check' })  // fail the build when out of date
```

Same result as `guard --write` / `--check --kind output` on that build. Only affects browser-requirements'
own files (FR-002a of spec 002). The paths come from `guard` in the configuration file, not from options.

## Programmatic API (`browser-requirements`)

```ts
createGuardData(report: Report): GuardData           // pure
guardScript(data: GuardData): string                 // the self-contained ES5 script text
guardDiff(before: unknown, after: GuardData): string[]          // one line per difference; empty when current
GUARD_SCHEMA_VERSION: string
```
