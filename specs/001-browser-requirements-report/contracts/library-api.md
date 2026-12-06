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
  inherit?: boolean;               // M4: merge dependencies' manifests (default: config, else true, FR-015)
  inheritDevDependencies?: boolean;// M4: also follow devDependencies (default false)
}

export function analyze(options: AnalyzeOptions): Promise<Report>;

export function compare(base: Report, head: Report): Comparison;

export function checkTargets(report: Report, targets: string | TargetSet): TargetCheck;

export function formatReport(report: Report, format: 'text' | 'json', opts?: { details?: boolean; color?: boolean }): string;
export function formatComparison(comparison: Comparison, format: 'text' | 'markdown' | 'json'): string;

export function loadConfig(path: string): Config;  // throws ConfigError

// Milestone 4 (FR-014, FR-015)
export function createManifest(report: Report): Manifest;              // pure; agrees with the report
export function manifestErrors(value: unknown): string[];              // empty when valid (schema manifest-1.json)
export function readManifest(packageJson: unknown): Manifest | null;   // null when no browserRequirements; throws ManifestError when invalid
export function writeManifest(packageJsonText: string, manifest: Manifest): string; // formatting-preserving edit
export function manifestDiff(published: Manifest | null, computed: Manifest): string[]; // [] when up to date (ignores generator.version)

export class ManifestError extends Error {}

export class ConfigError extends Error {}

export type { Report, Finding, Origin, Polyfill, UnmappedFile, Manifest, InheritedPackage, Inherited, BrowserMinimum, Comparison, TargetSet, TargetCheck, Config, BrowserId, FeatureId, Support, Version };

export const REPORT_SCHEMA_VERSION: string;    // "1.2.0" from Milestone 4
export const MANIFEST_SCHEMA_VERSION: string;  // "1.0.0"
```

Rules:

- `analyze` never throws for unparsable files (they go to `report.skipped`); it throws `ConfigError` for
  invalid configuration.
- `compare`, `checkTargets`, `createManifest`, `manifestErrors`, `writeManifest` and `manifestDiff` are pure
  functions (no I/O).
- `analyze` never throws for a dependency's invalid manifest; it goes to `report.inherited.invalid`.
- Breaking changes to these signatures or to the report schema follow semver (constitution V).
