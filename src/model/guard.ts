import { byId } from '../data/features.js';
import { probeFor } from '../data/probes.js';
import { TOOL_VERSION } from '../version.js';
import { GUARD_SCHEMA_VERSION, type FeatureId, type GuardBrowser, type GuardData, type GuardFeature, type Report } from './types.js';

const byKey = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

function sortedRecord<T>(entries: [string, T][]): Record<string, T> {
  const out: Record<string, T> = {};
  for (const [key, value] of entries.sort(([a], [b]) => byKey(a, b))) out[key] = value;
  return out;
}

/** Kind and probe of a limiting feature (research R4). Unknown ids get a kind from their prefix and no probe. */
function guardFeature(id: FeatureId): GuardFeature {
  const feature = byId(id);
  if (id.startsWith('css.')) return { kind: 'css' };
  if (id.startsWith('html.')) return { kind: 'html' };
  if (!feature) return { kind: id.startsWith('api.') ? 'api' : id.startsWith('javascript.builtins.') ? 'builtin' : 'syntax' };
  const kind = feature.kind === 'syntax' ? 'syntax' : feature.kind === 'web-api' ? 'api' : 'builtin';
  const probe = probeFor(feature);
  return probe ? { kind, probe } : { kind };
}

/**
 * The runtime guard's data file (spec 003 FR-001, FR-002). Pure: its minimums are the report's by
 * construction. Deterministic: keys and ids sorted. Holds no project paths (research R4).
 */
export function createGuardData(report: Report): GuardData {
  const browsers = sortedRecord<GuardBrowser>(report.browsers.map((row) => [row.browser, { minimum: row.minimum, limitedBy: [...row.limitedBy].sort(byKey) }]));
  const limiting = [...new Set(report.browsers.flatMap((row) => row.limitedBy))];
  return {
    schemaVersion: GUARD_SCHEMA_VERSION,
    generator: { name: 'browser-requirements', version: TOOL_VERSION },
    analyzed: report.analyzed.kind,
    datasets: sortedRecord(Object.entries(report.datasets)) as GuardData['datasets'],
    browsers,
    features: sortedRecord(limiting.map((id) => [id, guardFeature(id)])),
  };
}

const SCHEMA_VERSION = /^1\.\d+\.\d+$/;
const BROWSER_ID = /^[a-z][a-z0-9_]*$/;
const FEATURE_ID = /^[a-z]+(\.[A-Za-z0-9_$@-]+)+$/;
const VERSION = /^\d+(\.\d+)*$/;

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const show = (v: unknown) => JSON.stringify(v) ?? String(v);

/** Reasons a value is not valid guard data; empty when it is. Mirrors schemas/guard-1.json. */
export function guardErrors(value: unknown): string[] {
  if (!isObject(value)) return ['the guard data must be an object'];
  const errors: string[] = [];
  const d = value;

  if (typeof d.schemaVersion !== 'string') errors.push('schemaVersion is required');
  else if (!SCHEMA_VERSION.test(d.schemaVersion)) errors.push(`unsupported schemaVersion ${d.schemaVersion}`);

  if (!isObject(d.generator)) errors.push('generator is required');
  else for (const key of ['name', 'version']) if (typeof d.generator[key] !== 'string' || d.generator[key] === '') errors.push(`generator.${key} must be a non-empty string`);

  if (d.analyzed !== 'source' && d.analyzed !== 'output') errors.push(`analyzed must be "source" or "output", got ${show(d.analyzed)}`);

  if (!isObject(d.datasets)) errors.push('datasets is required');
  else {
    if (d.datasets['browser-compat-data'] === undefined) errors.push('datasets.browser-compat-data is required');
    for (const [name, version] of Object.entries(d.datasets)) if (typeof version !== 'string') errors.push(`datasets.${name} must be a string`);
  }

  if (!isObject(d.browsers)) errors.push('browsers is required');
  else {
    if (Object.keys(d.browsers).length === 0) errors.push('browsers must list at least one browser');
    for (const [id, entry] of Object.entries(d.browsers)) {
      if (!BROWSER_ID.test(id)) errors.push(`browsers: invalid browser id ${show(id)}`);
      if (!isObject(entry)) {
        errors.push(`browsers.${id} must be an object`);
        continue;
      }
      const m = entry.minimum;
      if (!(m === null || (typeof m === 'string' && (VERSION.test(m) || m === 'not-supported' || m === 'unknown')))) errors.push(`browsers.${id}.minimum must be a version, "unknown", "not-supported" or null, got ${show(m)}`);
      if (!Array.isArray(entry.limitedBy) || !entry.limitedBy.every((f) => typeof f === 'string' && FEATURE_ID.test(f))) errors.push(`browsers.${id}.limitedBy must be an array of feature ids`);
    }
  }

  if (!isObject(d.features)) errors.push('features is required');
  else {
    for (const [id, entry] of Object.entries(d.features)) {
      if (!FEATURE_ID.test(id)) errors.push(`features: invalid feature id ${show(id)}`);
      if (!isObject(entry)) {
        errors.push(`features.${id} must be an object`);
        continue;
      }
      if (entry.kind !== 'syntax' && entry.kind !== 'builtin' && entry.kind !== 'api') errors.push(`features.${id}.kind must be "syntax", "builtin" or "api", got ${show(entry.kind)}`);
      const p = entry.probe;
      if (p !== undefined && !(Array.isArray(p) && p.length > 0 && p.every((s) => typeof s === 'string' && s !== ''))) errors.push(`features.${id}.probe must be a non-empty array of property names`);
    }
  }
  return errors;
}

/** JSON with object keys sorted, so key order never counts as a difference. */
function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (isObject(value)) return `{${Object.keys(value).sort().filter((k) => value[k] !== undefined).map((k) => `${JSON.stringify(k)}:${canonical(value[k])}`).join(',')}}`;
  return JSON.stringify(value) ?? 'null';
}

const formatMinimum = (m: GuardBrowser['minimum'] | undefined) => (m === undefined ? 'absent' : m === null ? 'any' : m);

/**
 * Why a committed data file is out of date with the computed one; empty when current (FR-003,
 * contracts/cli.md). Ignores `generator.version` (a tool upgrade alone is not stale) and key order.
 */
export function guardDiff(before: unknown, after: GuardData): string[] {
  const errors = guardErrors(before);
  if (errors.length > 0) return [`invalid: ${errors.join('; ')}`];
  const committed = before as GuardData;
  const lines: string[] = [];
  const ids = [...Object.keys(after.browsers), ...Object.keys(committed.browsers).filter((id) => !(id in after.browsers))];
  for (const id of ids) {
    const was = committed.browsers[id];
    const now = after.browsers[id];
    if (canonical(was) === canonical(now)) continue;
    const from = formatMinimum(was?.minimum);
    const to = formatMinimum(now?.minimum);
    const features = now && now.limitedBy.length > 0 ? ` (${now.limitedBy.join(', ')})` : '';
    if (from === to) lines.push(`${id}: ${to} (limited by ${now?.limitedBy.join(', ') || 'nothing'})`);
    else lines.push(`${id}: ${from} → ${to}${features}`);
  }
  for (const field of ['schemaVersion', 'analyzed', 'datasets'] as const) {
    if (canonical(committed[field]) !== canonical(after[field])) lines.push(`${field}: ${canonical(committed[field])} → ${canonical(after[field])}`);
  }
  if (committed.generator.name !== after.generator.name) lines.push(`generator.name: ${show(committed.generator.name)} → ${show(after.generator.name)}`);
  const features = [...new Set([...Object.keys(after.features), ...Object.keys(committed.features)])].sort(byKey);
  const changed = features.filter((id) => canonical(committed.features[id]) !== canonical(after.features[id]));
  if (changed.length > 0) lines.push(`features: ${changed.join(', ')} differ${changed.length === 1 ? 's' : ''}`);
  return lines;
}
