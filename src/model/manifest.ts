import { TOOL_VERSION } from '../version.js';
import { countsIn } from './minimums.js';
import { MANIFEST_SCHEMA_VERSION, type FeatureId, type Location, type Manifest, type ManifestBrowser, type Report } from './types.js';

/** A dependency's manifest that cannot be used (research R25 step 4, R29). */
export class ManifestError extends Error {
  override name = 'ManifestError';
}

const byId = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
const position = (l: Location) => `${l.file}:${l.line}:${l.column}`;

/**
 * The compatibility manifest of the analysed code (FR-014, research R23, R24). Pure: it agrees with the
 * report by construction. Keys follow schemas/manifest-1.json.
 */
export function createManifest(report: Report): Manifest {
  const browsers: Record<string, ManifestBrowser> = {};
  for (const row of report.browsers) {
    const entry: ManifestBrowser = { minimum: row.codeMinimum !== undefined ? row.codeMinimum : row.minimum, limitedBy: [...row.limitedBy] };
    if (row.partialSince) entry.partialSince = row.partialSince;
    if (row.couldRiseTo) entry.couldRiseTo = { version: row.couldRiseTo.version, feature: row.couldRiseTo.feature };
    browsers[row.browser] = entry;
  }

  // Findings are sorted by location, so the first counting one is the earliest use.
  const counting = report.findings.filter(countsIn(report));
  const limiting = [...new Set(report.browsers.flatMap((b) => b.limitedBy))].sort(byId);
  const where: Record<FeatureId, string> = {};
  for (const feature of limiting) {
    const first = counting.find((f) => f.feature === feature);
    if (first) where[feature] = position(first.generated ?? first.location);
  }

  const suppressions = new Map<string, { feature: FeatureId; reason: string }>();
  const addSuppression = (feature: FeatureId, reason: string) => suppressions.set(JSON.stringify([feature, reason]), { feature, reason });
  for (const f of report.findings) if (f.suppressed) addSuppression(f.feature, f.suppressed.reason);
  for (const s of report.suppressions) if (s.matched > 0) addSuppression(s.feature, s.reason);

  return {
    schemaVersion: MANIFEST_SCHEMA_VERSION,
    generator: { name: 'browser-requirements', version: TOOL_VERSION },
    analyzed: report.analyzed.kind,
    datasets: { ...report.datasets },
    browsers,
    where,
    baseline: { ...report.baseline },
    suppressions: [...suppressions.values()].sort((a, b) => byId(a.feature, b.feature) || byId(a.reason, b.reason)),
  };
}

const SCHEMA_VERSION = /^1\.\d+\.\d+$/;
const BROWSER_ID = /^[a-z][a-z0-9_]*$/;
const FEATURE_ID = /^[a-z]+(\.[A-Za-z0-9_$@-]+)+$/;
const VERSION = /^\d+(\.\d+)*$/;
const WHERE = /^[^\s].*:\d+:\d+$/;

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isSupport = (v: unknown) => typeof v === 'string' && (VERSION.test(v) || v === 'not-supported' || v === 'unknown');
const show = (v: unknown) => JSON.stringify(v) ?? String(v);

/**
 * Reasons a value is not a valid manifest; empty when it is. Mirrors schemas/manifest-1.json (research R29):
 * unknown properties are accepted (forward compatibility).
 */
export function manifestErrors(value: unknown): string[] {
  if (!isObject(value)) return ['the manifest must be an object'];
  const errors: string[] = [];
  const m = value;

  if (typeof m.schemaVersion !== 'string') errors.push('schemaVersion is required');
  else if (!SCHEMA_VERSION.test(m.schemaVersion)) errors.push(`unsupported schemaVersion ${m.schemaVersion}`);

  if (!isObject(m.generator)) errors.push('generator is required');
  else for (const key of ['name', 'version']) if (typeof m.generator[key] !== 'string' || m.generator[key] === '') errors.push(`generator.${key} must be a non-empty string`);

  if (m.analyzed !== 'source' && m.analyzed !== 'output') errors.push(`analyzed must be "source" or "output", got ${show(m.analyzed)}`);

  if (!isObject(m.datasets)) errors.push('datasets is required');
  else {
    if (m.datasets['browser-compat-data'] === undefined) errors.push('datasets.browser-compat-data is required');
    for (const [name, version] of Object.entries(m.datasets)) if (typeof version !== 'string') errors.push(`datasets.${name} must be a string`);
  }

  if (!isObject(m.browsers)) errors.push('browsers is required');
  else {
    if (Object.keys(m.browsers).length === 0) errors.push('browsers must list at least one browser');
    for (const [id, entry] of Object.entries(m.browsers)) errors.push(...browserErrors(id, entry));
  }

  if (m.where !== undefined) {
    if (!isObject(m.where)) errors.push('where must be an object');
    else {
      for (const [feature, location] of Object.entries(m.where)) {
        if (!FEATURE_ID.test(feature)) errors.push(`where: invalid feature id ${show(feature)}`);
        if (typeof location !== 'string' || !WHERE.test(location)) errors.push(`where.${feature} must be "path:line:column", got ${show(location)}`);
      }
    }
  }

  if (m.baseline !== undefined) {
    if (!isObject(m.baseline)) errors.push('baseline must be an object');
    else {
      if (m.baseline.status !== 'high' && m.baseline.status !== 'low' && m.baseline.status !== false) errors.push(`baseline.status must be "high", "low" or false, got ${show(m.baseline.status)}`);
      if (m.baseline.year !== undefined && !Number.isInteger(m.baseline.year)) errors.push('baseline.year must be an integer');
    }
  }

  if (m.suppressions !== undefined) {
    if (!Array.isArray(m.suppressions)) errors.push('suppressions must be an array');
    else {
      m.suppressions.forEach((s: unknown, i) => {
        if (!isObject(s)) return errors.push(`suppressions[${i}] must be an object`);
        if (typeof s.feature !== 'string' || !FEATURE_ID.test(s.feature)) errors.push(`suppressions[${i}].feature must be a feature id`);
        if (typeof s.reason !== 'string' || s.reason === '') errors.push(`suppressions[${i}].reason must be a non-empty string`);
      });
    }
  }
  return errors;
}

function browserErrors(id: string, entry: unknown): string[] {
  const errors: string[] = [];
  if (!BROWSER_ID.test(id)) errors.push(`browsers: invalid browser id ${show(id)}`);
  if (!isObject(entry)) return [...errors, `browsers.${id} must be an object`];
  if (!('minimum' in entry)) errors.push(`browsers.${id}.minimum is required`);
  else if (entry.minimum !== null && !isSupport(entry.minimum)) errors.push(`browsers.${id}.minimum must be a version, "unknown", "not-supported" or null, got ${show(entry.minimum)}`);
  if (!Array.isArray(entry.limitedBy)) errors.push(`browsers.${id}.limitedBy must be an array of feature ids`);
  else if (!entry.limitedBy.every((f) => typeof f === 'string' && FEATURE_ID.test(f))) errors.push(`browsers.${id}.limitedBy must contain feature ids`);
  if (entry.partialSince !== undefined && !(typeof entry.partialSince === 'string' && VERSION.test(entry.partialSince))) errors.push(`browsers.${id}.partialSince must be a version`);
  if (entry.couldRiseTo !== undefined) {
    const c = entry.couldRiseTo;
    if (!isObject(c) || !isSupport(c.version) || typeof c.feature !== 'string' || !FEATURE_ID.test(c.feature)) errors.push(`browsers.${id}.couldRiseTo must be { version, feature }`);
  }
  return errors;
}

/** The manifest of a parsed package.json: null without `browserRequirements`; throws ManifestError when invalid. */
export function readManifest(packageJson: unknown): Manifest | null {
  if (!isObject(packageJson) || packageJson.browserRequirements === undefined) return null;
  const errors = manifestErrors(packageJson.browserRequirements);
  if (errors.length > 0) throw new ManifestError(errors.join('; '));
  return packageJson.browserRequirements as unknown as Manifest;
}

/** JSON with object keys sorted, so key order never counts as a difference. */
function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (isObject(value)) return `{${Object.keys(value).sort().filter((k) => value[k] !== undefined).map((k) => `${JSON.stringify(k)}:${canonical(value[k])}`).join(',')}}`;
  return JSON.stringify(value) ?? 'null';
}

const formatMinimum = (m: ManifestBrowser['minimum'] | undefined) => (m === undefined ? 'absent' : m === null ? 'any' : m);

/**
 * Why a published manifest is out of date with the computed one; empty when up to date. Ignores
 * `generator.version` (a tool upgrade alone is not stale) and key order (contracts/cli.md).
 */
export function manifestDiff(published: Manifest | null, computed: Manifest): string[] {
  if (published === null) return ['browserRequirements is missing from package.json'];
  const lines: string[] = [];
  const ids = [...Object.keys(computed.browsers), ...Object.keys(published.browsers).filter((id) => !(id in computed.browsers))];
  for (const id of ids) {
    const before = published.browsers[id];
    const after = computed.browsers[id];
    if (canonical(before) === canonical(after)) continue;
    const from = formatMinimum(before?.minimum);
    const to = formatMinimum(after?.minimum);
    lines.push(from === to ? `${id}: ${to} (limitedBy or details differ)` : `${id}: ${from} → ${to}`);
  }
  for (const field of ['schemaVersion', 'analyzed', 'datasets', 'where', 'baseline', 'suppressions'] as const) {
    if (canonical(published[field]) !== canonical(computed[field])) lines.push(`${field}: ${show(published[field] ?? null)} → ${show(computed[field] ?? null)}`);
  }
  if (published.generator?.name !== computed.generator.name) lines.push(`generator.name: ${show(published.generator?.name)} → ${show(computed.generator.name)}`);
  return lines;
}
