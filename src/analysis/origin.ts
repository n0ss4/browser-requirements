import fs from 'node:fs';
import path from 'node:path';
import type { Origin } from '../model/types.js';

/** Installed version per absolute package directory; null = not readable. */
export type VersionCache = Map<string, string | null>;

const PACKAGE_NAME = /^(@[^/]+\/)?[^/@][^/]*$/;
const MARKER = 'node_modules/';

/** Package of a root-relative path: the segment(s) after the last `node_modules/` (research R18). */
export function packageOf(file: string): { name: string; dir: string } | null {
  const at = file.lastIndexOf(MARKER);
  if (at === -1 || (at > 0 && file[at - 1] !== '/')) return null;
  const rest = file.slice(at + MARKER.length).split('/');
  const segments = rest[0]?.startsWith('@') ? 2 : 1;
  // A package needs at least one path segment after its name (the file itself).
  if (rest.length <= segments) return null;
  const name = rest.slice(0, segments).join('/');
  if (!PACKAGE_NAME.test(name)) return null;
  return { name, dir: file.slice(0, at + MARKER.length) + name };
}

function installedVersion(dir: string, cache: VersionCache): string | null {
  const cached = cache.get(dir);
  if (cached !== undefined) return cached;
  let version: string | null = null;
  try {
    const json = JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8')) as { version?: unknown };
    if (typeof json.version === 'string' && json.version !== '') version = json.version;
  } catch {
    // Not installed or unreadable: the version is omitted (Clarification Q4).
  }
  cache.set(dir, version);
  return version;
}

/** Origin of code at a mapped, root-relative path. Unmapped code is `unknown` and never reaches here. */
export function originOf(file: string, root: string, cache: VersionCache): Origin {
  const pkg = packageOf(file);
  if (!pkg) return { type: 'project' };
  const version = installedVersion(path.resolve(root, pkg.dir), cache);
  return version ? { type: 'dependency', package: pkg.name, version } : { type: 'dependency', package: pkg.name };
}
