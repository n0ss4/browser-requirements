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

export type FeatureKind = 'syntax' | 'builtin-global' | 'builtin-static' | 'builtin-instance' | 'web-api' | 'css' | 'html';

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
  /**
   * Site analysis (spec 009, 1.8.0): the feature is missing in the current release of these browsers, and a
   * site that works there today can't depend on it, so it is used only where available and doesn't count.
   */
  optional?: { missingIn: BrowserId[] };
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
  /** Highest probable finding (or inherited manifest's `couldRiseTo`) above the minimum (Clarification Q1). */
  couldRiseTo?: { version: Support; feature: FeatureId; package?: string };
  partialSince?: Version;
  /** Minimum from the analysed code alone; present when `inherited.status` is `read` (M4, R26). */
  codeMinimum?: Support | null;
  /** Inherited manifests whose minimum equals `minimum`, sorted by package (M4, R26). */
  limitedByPackages?: PackageRef[];
}

/** A package and the features of its manifest that set a minimum (M4). */
export interface PackageRef {
  package: string;
  version?: string;
  features: FeatureId[];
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
  /** `url` (1.8.0): the page analysed, after redirects, and the User-Agent it was fetched with (spec 009). */
  analyzed: { kind: 'source' | 'output'; root: '.'; files: number; url?: { page: string; userAgent: string }; build?: BuildInfo };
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
  /** One per distinct counting feature, sorted by feature (1.4.0, spec 004). */
  remedies?: Remedy[];
  /** The share of an audience the minimums cover (1.5.0, spec 005). */
  coverage?: Coverage;
  /** Minimums of the stylesheets, in `css: "report"` mode when there are CSS findings (1.6.0). */
  styles?: Styles;
  /** Minimums of the HTML documents, in `html: "report"` mode when there are HTML findings (1.7.0). */
  markup?: Styles;
  /** Choices that change the minimums. */
  options: ReportOptions;
  /** Compatibility manifests inherited from dependencies (M4, FR-015). */
  inherited: Inherited;
}

/** Build tools with an integration (spec 002). */
export type BuildTool = 'vite' | 'rollup' | 'rolldown' | 'webpack' | 'rspack' | 'esbuild' | 'next';

/** An output a build integration did not analyse, and why (report 1.3.0). */
export interface ExcludedOutput {
  file: string;
  /** `nomodule-polyfill`: legacy polyfills loaded with `<script nomodule>`, which module-capable browsers never run. */
  reason: 'server-output' | 'not-javascript' | 'excluded-by-option' | 'nomodule-polyfill';
}

/** Present only in reports produced by a build integration (report 1.3.0, research R9). */
export interface BuildInfo {
  tool: BuildTool;
  environment?: string;
  excluded: ExcludedOutput[];
}

export interface ReportOptions {
  includePolyfilled: boolean;
  /** devDependencies were followed when inheriting manifests (1.2.0). */
  inheritDevDependencies: boolean;
  /** Site analysis: features missing in a current browser are optional and don't count (1.8.0). */
  worksToday?: boolean;
  /** CSS findings count toward the minimums (`count`) or only toward `styles` (`report`, default) (1.6.0). */
  css?: CssMode;
  /** HTML findings count toward the minimums (`count`) or only toward `markup` (`report`, default) (1.7.0). */
  html?: HtmlMode;
}

/** How HTML documents are analysed (spec 007 FR-004); the same choices as for stylesheets. */
export type HtmlMode = CssMode;

/** How stylesheets are analysed (spec 006 FR-004). */
export type CssMode = 'report' | 'count' | 'off';

/** Minimums of the CSS (spec 006, report 1.6.0) or HTML (spec 007, 1.7.0) findings alone, when they don't count. */
export interface Styles {
  browsers: BrowserMinimum[];
}

/** One browser of a compatibility manifest (M4, contracts/manifest-spec.md). */
export interface ManifestBrowser {
  minimum: Support | null;
  limitedBy: FeatureId[];
  partialSince?: Version;
  couldRiseTo?: { version: Support; feature: FeatureId };
}

/** The value of `browserRequirements` in a package.json (research R22, R23). */
export interface Manifest {
  schemaVersion: string;
  generator: { name: string; version: string };
  analyzed: 'source' | 'output';
  datasets: Datasets;
  browsers: Record<BrowserId, ManifestBrowser>;
  where?: Record<FeatureId, string>;
  baseline?: Report['baseline'];
  suppressions?: { feature: FeatureId; reason: string }[];
}

export interface Disagreement {
  browser: BrowserId;
  manifest: Support | null;
  analysis: Support | null;
  direction: 'analysis-higher' | 'analysis-lower';
}

/** A dependency with a valid manifest (research R25–R27). */
export interface InheritedPackage {
  package: string;
  version?: string;
  /** Root-relative POSIX path of the package.json the manifest was read from. */
  manifest: string;
  /** `analysis` when the package's code is in the analysed build output (R27). */
  used: 'manifest' | 'analysis';
  browsers: Record<BrowserId, Support | null>;
  limitedBy: Record<BrowserId, FeatureId[]>;
  missingBrowsers: BrowserId[];
  datasets: Record<string, string>;
  analyzed: 'source' | 'output';
  disagreements?: Disagreement[];
}

export type InheritedStatus = 'read' | 'disabled' | 'no-package-json' | 'not-installed';

/** The report's `inherited` section (research R25). */
export interface Inherited {
  status: InheritedStatus;
  packages: InheritedPackage[];
  withoutManifest: string[];
  invalid: { package: string; version?: string; manifest: string; reason: string }[];
  missing: string[];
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
    /** `remedy` (1.4.0): for raised rows, from the head report's remedies (spec 004). */
    cause: { feature: FeatureId; findings: Finding[]; remedy?: Remedy }[];
    /** Inherited manifests that newly set (raised) or no longer set (lowered) the minimum (1.2.0). */
    inheritedCause?: InheritedCause[];
  }[];
  datasets: { base: Datasets; head: Datasets };
  errors: string[];
  /** Non-fatal differences between the reports, e.g. different options. */
  warnings?: string[];
  /** Coverage of both reports for the same audience and data (1.5.0, spec 005). `change` = head − base. */
  coverage?: { audience: Audience; data: string; base: number; head: number; change: number };
}

export interface InheritedCause {
  package: string;
  version?: string;
  baseVersion?: string;
  minimum: Support | null;
  features: FeatureId[];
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
    /** Inherited manifests that break the target (M4). */
    packages?: PackageRef[];
    /** The minimum left after every certain polyfill (spec 004, research R7). */
    afterFixes?: AfterFixes;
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
  /** Merge compatibility manifests published by dependencies (default true). */
  inherit?: boolean;
  /** Also follow the analysed package's devDependencies when inheriting (default false). */
  inheritDevDependencies?: boolean;
  /** Options of the Next.js adapter, which Next.js loads by path (spec 002). */
  next?: NextOptions;
  /** Where the runtime guard's files are, relative to the configuration file (spec 003). */
  guard?: GuardPaths;
  /** Audience for coverage: `global`, a country code, or a statistics file relative to the config (spec 005). */
  usage?: string;
  /** How stylesheets are analysed: `report` (default), `count` or `off` (spec 006). */
  css?: CssMode;
  /** How HTML documents are analysed: `report` (default), `count` or `off` (spec 007). */
  html?: HtmlMode;
}

/** `guard` in the configuration file (spec 003, contracts/cli.md). */
export interface GuardPaths {
  /** The data file. Default `browser-requirements.json`. */
  data?: string;
  /** The pre-app script; without it no script is written or checked. */
  script?: string;
}

/** `next` in the configuration file (spec 002, research R6). */
export interface NextOptions {
  summary?: 'full' | 'line' | false;
  check?: boolean | string;
  report?: { json?: string; text?: string; markdown?: string };
  /** Another Next.js adapter (module specifier) to call after this one. */
  adapter?: string;
  /** Write or check the runtime guard's files after the build (spec 003). */
  guard?: 'write' | 'check' | false;
}

export const REPORT_SCHEMA_VERSION = '1.8.0';

/** Who coverage is computed for (spec 005, research R1). */
export interface Audience {
  kind: 'global' | 'region' | 'file';
  /** `global`, a country code (`ES`), or the statistics file's path relative to the root. */
  name: string;
}

/** The share of an audience the minimums cover (spec 005, data-model.md). Percentages, 2 decimals. */
export interface Coverage {
  audience: Audience;
  /** `caniuse-lite <version>`, or `file` for a statistics file. */
  data: string;
  covered: number;
  notCovered: number;
  unknown: number;
  /** Browsers that leave users out, largest first. */
  browsers: { browser: BrowserId; notCovered: number }[];
  /** Features whose removal alone would recover users, largest first. */
  recoveries: { feature: FeatureId; share: number; kind?: Remedy['kind']; confidence?: Remedy['confidence'] }[];
}

/** How to remove a feature from the requirements (spec 004, data-model.md). */
export interface Remedy {
  feature: FeatureId;
  kind: 'polyfill' | 'transpile' | 'guard';
  /** certain: the tool's own data proves the remedy covers the feature (FR-002). */
  confidence: 'certain' | 'likely';
  polyfill?: {
    /** core-js module, e.g. `es.array.to-sorted`; absent when only a reviewed package covers it. */
    module?: string;
    /** e.g. `import 'core-js/actual/array/to-sorted';` */
    import: string;
    /** Reviewed polyfill packages that also cover it, sorted. */
    packages: string[];
    /** core-js is a dependency of the analysed project. */
    installed: boolean;
  };
  transpile?: { by: 'transpiler' | 'bundler'; note?: string };
  /** CSS (spec 006): `css-fallback` can be detected with `@supports`; `css-undetectable` cannot. */
  /** HTML (spec 007): `html-ignored`, older browsers ignore the element or attribute; the page loads without it. */
  guard?: { reason: 'no-polyfill' | 'not-lowerable' | 'css-fallback' | 'css-undetectable' | 'html-ignored' };
  /** A feature-detection test the analysis recognises as a guard (research R6). */
  example?: string;
  /** Some counting finding is in the project's own code. */
  inProject: boolean;
  /** Packages with counting findings, sorted. */
  dependencies: string[];
  /** An exactly equivalent older expression (research R5). */
  equivalent?: { before: string; after: string; condition?: string };
}

export interface AfterFixes {
  minimum: Support | null;
  /** Sorted. */
  limitedBy: FeatureId[];
  met: boolean;
}
export const MANIFEST_SCHEMA_VERSION = '1.0.0';
export const GUARD_SCHEMA_VERSION = '1.2.0';

/** One browser of the guard data file (spec 003, data-model.md). Equal to the report's row. */
export interface GuardBrowser {
  /** null = any version. */
  minimum: Support | null;
  /** Sorted. */
  limitedBy: FeatureId[];
}

/** A limiting feature of the guard data file (research R4). */
export interface GuardFeature {
  /** `css` (1.1.0): a stylesheet feature, counted with `css: "count"`; never probed, the version decides. */
  /** `html` (1.2.0): an HTML feature, counted with `html: "count"`; never probed either. */
  kind: 'syntax' | 'builtin' | 'api' | 'css' | 'html';
  /** Non-empty property path from the global object; absent when the feature cannot be tested safely. */
  probe?: string[];
}

/** The guard data file, `browser-requirements.json` (spec 003, schemas/guard-1.json). */
export interface GuardData {
  schemaVersion: string;
  generator: { name: string; version: string };
  analyzed: 'source' | 'output';
  datasets: Datasets;
  browsers: Record<BrowserId, GuardBrowser>;
  /** Exactly the union of every browser's `limitedBy`. */
  features: Record<FeatureId, GuardFeature>;
}

export const HISTORY_SCHEMA_VERSION = '1.0.0';

/** The requirements at each commit that touched the analysed paths, oldest first (spec 008). */
export interface History {
  schemaVersion: string;
  tool: { name: 'browser-requirements'; version: string };
  /** The paths analysed at each commit, relative to where the command ran. */
  paths: string[];
  /** The revision the history ends at, as given (`HEAD` by default). */
  revision: string;
  datasets: Datasets;
  /** Who coverage is computed for, with today's usage data at every commit. */
  audience: Audience;
  /** Commits analysed before the list was cut by `max` or `since`: older ones are not in `entries`. */
  truncated: boolean;
  entries: HistoryEntry[];
}

export interface HistoryEntry {
  /** Full commit hash. */
  commit: string;
  /** Committer date, ISO 8601. */
  date: string;
  subject: string;
  /** Files analysed at this commit. */
  files: number;
  browsers: { browser: BrowserId; minimum: Support | null; limitedBy: FeatureId[] }[];
  /** Share (%) of the audience the minimums cover. */
  coverage?: number;
  /** What moved since the previous entry, grouped by cause. Empty for the first entry and on errors. */
  changes: HistoryChange[];
  /** Why the commit could not be analysed (an invalid config at that time, for example). */
  error?: string;
}

/** Browsers that moved the same way for the same features. */
export interface HistoryChange {
  direction: 'raised' | 'lowered';
  browsers: { browser: BrowserId; from: Support | null; to: Support | null }[];
  /** For raised: the features that newly set the minimum; for lowered: those that no longer do. */
  features: { feature: FeatureId; name: string; location?: Location }[];
}
