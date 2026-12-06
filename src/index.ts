export { analyze, type AnalyzeOptions } from './analysis/analyze.js';
export { PathNotFoundError } from './analysis/files.js';
export { compare } from './model/compare.js';
export { createManifest, manifestDiff, manifestErrors, ManifestError, readManifest } from './model/manifest.js';
export { writeManifest } from './output/package-json.js';
export { checkTargets, resolveTargets } from './model/targets.js';
export { formatReport } from './output/index.js';
export { formatComparison } from './output/comparison.js';
export { ConfigError, loadConfig } from './config/load.js';
export { MANIFEST_SCHEMA_VERSION, REPORT_SCHEMA_VERSION } from './model/types.js';
export type {
  BrowserId,
  BrowserMinimum,
  Comparison,
  Config,
  FeatureId,
  Finding,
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
