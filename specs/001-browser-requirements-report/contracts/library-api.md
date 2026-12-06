# Library API Contract

Package entry point: `browser-requirements` (ESM only). Every CLI capability is available here (FR-020).
Types below are the public surface; anything not exported is internal.

```ts
export interface AnalyzeOptions {
  paths: string[];                 // files or directories
  root?: string;                   // default: process.cwd(); locations are relative to it
  browsers?: BrowserId[];          // default list (research R11)
  kind?: 'source' | 'output';      // default 'source'
  ignore?: string[];               // extra globs
  config?: Config | string;        // object or path to browser-requirements.config.json
  includePolyfilled?: boolean;     // M3: count polyfilled features (default false, FR-013)
}

export function analyze(options: AnalyzeOptions): Promise<Report>;

export function compare(base: Report, head: Report): Comparison;

export function checkTargets(report: Report, targets: string | TargetSet): TargetCheck;

export function formatReport(report: Report, format: 'text' | 'json', opts?: { details?: boolean; color?: boolean }): string;
export function formatComparison(comparison: Comparison, format: 'text' | 'markdown' | 'json'): string;

export function loadConfig(path: string): Config;  // throws ConfigError

export class ConfigError extends Error {}

export type { Report, Finding, Origin, Polyfill, UnmappedFile, BrowserMinimum, Comparison, TargetSet, TargetCheck, Config, BrowserId, FeatureId, Support, Version };

export const REPORT_SCHEMA_VERSION: string;  // "1.1.0" from Milestone 3
```

Rules:

- `analyze` never throws for unparsable files (they go to `report.skipped`); it throws `ConfigError` for
  invalid configuration.
- `compare` and `checkTargets` are pure functions (no I/O).
- Breaking changes to these signatures or to the report schema follow semver (constitution V).
