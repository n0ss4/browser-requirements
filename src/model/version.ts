import type { Support, Version } from './types.js';

const VERSION_RE = /^\d+(\.\d+)*$/;

/** Normalises a BCD version string ("≤37" → "37") and validates it. */
export function parseVersion(raw: string): Version {
  const value = raw.startsWith('≤') ? raw.slice(1) : raw;
  if (!VERSION_RE.test(value)) throw new Error(`Invalid version: "${raw}"`);
  return value;
}

/** Numeric comparison per segment; missing segments count as 0. */
export function compareVersions(a: Version, b: Version): number {
  const pa = a.split('.').map(Number);
  const pb = b.split('.').map(Number);
  const length = Math.max(pa.length, pb.length);
  for (let i = 0; i < length; i++) {
    const diff = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

const RANK = { 'not-supported': 2, unknown: 1 } as const;

/** Orders "not-supported" > "unknown" > any version. */
export function compareSupport(a: Support, b: Support): number {
  const ra = a === 'not-supported' || a === 'unknown' ? RANK[a] : 0;
  const rb = b === 'not-supported' || b === 'unknown' ? RANK[b] : 0;
  if (ra !== rb) return ra - rb;
  return ra === 0 ? compareVersions(a, b) : 0;
}

/** Maximum support value, or null when there are none. */
export function maxSupport(values: Iterable<Support>): Support | null {
  let max: Support | null = null;
  for (const value of values) {
    if (max === null || compareSupport(value, max) > 0) max = value;
  }
  return max;
}
