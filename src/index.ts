export { analyze, analyzeOutput, type AnalyzeOptions, type AnalyzeOutputOptions } from './analysis/analyze.js';
export type { OutputUnit } from './analysis/units.js';
export { PathNotFoundError } from './analysis/files.js';
export { compare } from './model/compare.js';
export { history, HistoryError, type HistoryOptions } from './analysis/history.js';
export { formatHistory } from './output/history.js';
export { analyzeUrl, type AnalyzeUrlOptions } from './remote/url.js';
export { FetchError } from './remote/fetch.js';
export { createManifest, manifestDiff, manifestErrors, ManifestError, readManifest } from './model/manifest.js';
export { writeManifest } from './output/package-json.js';
export { checkTargets, resolveTargets } from './model/targets.js';
export { formatReport } from './output/index.js';
export { guardScript } from './output/guard-script.js';
export { formatComparison } from './output/comparison.js';
export { ConfigError, loadConfig } from './config/load.js';
export { createGuardData, guardDiff, guardErrors } from './model/guard.js';
export { remedyFor, remediesFor, type RemedyContext } from './model/remedies.js';
export { computeCoverage, loadUsage, type Usage } from './model/coverage.js';
export { GUARD_SCHEMA_VERSION, HISTORY_SCHEMA_VERSION, MANIFEST_SCHEMA_VERSION, REPORT_SCHEMA_VERSION } from './model/types.js';
export type {
  BrowserId,
  BrowserMinimum,
  BuildInfo,
  BuildTool,
  Comparison,
  Config,
  ExcludedOutput,
  FeatureId,
  Finding,
  AfterFixes,
  Audience,
  Coverage,
  Remedy,
  GuardBrowser,
  GuardData,
  GuardFeature,
  GuardPaths,
  History,
  HistoryChange,
  HistoryEntry,
  Inherited,
  InheritedPackage,
  Manifest,
  Origin,
  Polyfill,
  Report,
  Support,
  TargetCheck,
  TargetSet,
  UnmappedFile,
  Version,
} from './model/types.js';
