/** BCD browser id, e.g. "chrome", "safari_ios". */
export type BrowserId = string;

/** Dotted numeric version string, e.g. "16", "15.4", "21.0". */
export type Version = string;

/** Support of a feature in one browser. "unknown" is never treated as supported. */
export type Support = Version | 'not-supported' | 'unknown';

/** BCD key, e.g. "javascript.builtins.Array.toSorted". */
export type FeatureId = string;

/** Location in analysed code: file relative to the analysis root (POSIX), 1-based line and column. */
export interface Location {
  file: string;
  line: number;
  column: number;
}

export type FeatureKind = 'syntax' | 'builtin-global' | 'builtin-static' | 'builtin-instance' | 'web-api';

export interface BaselineInfo {
  status: 'high' | 'low' | false;
  since?: string;
  webFeatureId?: string;
}

export interface Feature {
  id: FeatureId;
  name: string;
  kind: FeatureKind;
  owner?: string;
  member?: string;
  /** Web API members only: true for BCD `_static` members. */
  static?: boolean;
  /** First full support per browser (Clarification Q4). */
  support: Record<BrowserId, Support>;
  /** First partial, prefixed or flagged support, when earlier than full support. */
  partialSince?: Record<BrowserId, Version>;
  baseline: BaselineInfo;
  mdnUrl?: string;
}

export type Confidence = 'certain' | 'probable';

/** Where a finding's code comes from (FR-012). `unknown`: unmapped build output, never guessed. */
export type Origin = { type: 'project' } | { type: 'dependency'; package: string; version?: string } | { type: 'unknown' };

export type PolyfillVia = 'package' | 'pattern';

/** A polyfill covering a feature for the whole analysis (FR-013, Clarification Q5 of 2026-12-06). */
export interface Polyfill {
  feature: FeatureId;
  via: PolyfillVia;
  package?: string;
  location: Location;
}

export type UnmappedReason = 'no-source-map' | 'source-map-not-found' | 'invalid-source-map';

/** A build file analysed without a usable source map (FR-012). */
export interface UnmappedFile {
  file: string;
  reason: UnmappedReason;
  detail?: string;
}

export interface Suppressed {
  reason: string;
  source: 'config' | 'inline';
}

export interface Finding {
  feature: FeatureId;
  /** Display name, e.g. "Array.prototype.toSorted". */
  name: string;
  location: Location;
  /** Build-output position, present only when `location` was mapped through a source map. */
  generated?: Location;
  confidence: Confidence;
  origin: Origin;
  /** Inside a feature-detection check; never counts toward minimums (Clarification Q2). */
  guarded: boolean;
  suppressed?: Suppressed;
  /** Covered by a polyfill found anywhere in the analysis. */
  polyfilled?: Omit<Polyfill, 'feature'>;
  /** The source line, trimmed, max 120 characters. */
  snippet: string;
}

export interface NextFeature {
  feature: FeatureId;
  version: Support;
}

export interface BrowserMinimum {
  browser: BrowserId;
  /** null = no counting findings (any version). */
  minimum: Support | null;
  /** Features whose support equals the minimum, sorted by id. */
  limitedBy: FeatureId[];
  /** Up to 5 next-highest features. */
  next: NextFeature[];
  /** Highest probable finding above the minimum (Clarification Q1). */
  couldRiseTo?: { version: Support; feature: FeatureId };
  partialSince?: Version;
}

export interface Datasets {
  'browser-compat-data': string;
  'web-features': string;
  [name: string]: string;
}

export interface SuppressionSummary {
  feature: FeatureId;
  files?: string[];
  reason: string;
  matched: number;
}

export interface Report {
  schemaVersion: string;
  tool: { name: 'browser-requirements'; version: string };
  analyzed: { kind: 'source' | 'output'; root: '.'; files: number };
  datasets: Datasets;
  browsers: BrowserMinimum[];
  baseline: { status: 'high' | 'low' | false; year?: number };
  findings: Finding[];
  suppressions: SuppressionSummary[];
  skipped: { file: string; reason: string }[];
  /** Sorted by feature id. */
  polyfills: Polyfill[];
  /** Sorted by file; always empty in source mode. */
  unmapped: UnmappedFile[];
  /** Choices that change the minimums. */
  options: ReportOptions;
}

export interface ReportOptions {
  includePolyfilled: boolean;
}

export type Direction = 'raised' | 'lowered' | 'unchanged';

export interface Comparison {
  schemaVersion: string;
  changed: boolean;
  browsers: {
    browser: BrowserId;
    base: Support | null;
    head: Support | null;
    direction: Direction;
    cause: { feature: FeatureId; findings: Finding[] }[];
  }[];
  datasets: { base: Datasets; head: Datasets };
  errors: string[];
  /** Non-fatal differences between the reports, e.g. different options. */
  warnings?: string[];
}

export interface TargetSet {
  query: string;
  source: 'argument' | 'config' | 'browserslist-config' | 'default';
  browsers: { browser: BrowserId; version: Version }[];
}

export interface TargetCheck {
  met: boolean;
  violations: {
    browser: BrowserId;
    target: Version;
    minimum: Support;
    features: FeatureId[];
    findings: Finding[];
  }[];
  /** Target browsers without BCD data; never counted as met. */
  unknown: string[];
}

export interface ConfigSuppression {
  feature: FeatureId;
  files?: string[];
  reason: string;
}

export interface Config {
  browsers?: BrowserId[];
  targets?: string;
  ignore?: string[];
  includePolyfilled?: boolean;
  suppressions?: ConfigSuppression[];
}

export const REPORT_SCHEMA_VERSION = '1.1.0';
