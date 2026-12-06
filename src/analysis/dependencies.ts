import fs from 'node:fs';
import path from 'node:path';
import { ManifestError, readManifest } from '../model/manifest.js';
import type { BrowserId, Inherited, InheritedPackage, Manifest } from '../model/types.js';

const isFile = (file: string) => {
  try {
    return fs.statSync(file).isFile();
  } catch {
    return false;
  }
};

const realpath = (p: string) => {
  try {
    return fs.realpathSync(p);
  } catch {
    return path.resolve(p);
  }
};

/** Deepest directory containing every given absolute directory. */
function commonDirectory(dirs: readonly string[]): string {
  return dirs.reduce((common, dir) => {
    let current = common;
    while (current !== dir && !dir.startsWith(current.endsWith(path.sep) ? current : current + path.sep)) {
      const parent = path.dirname(current);
      if (parent === current) break;
      current = parent;
    }
    return current;
  });
}

/**
 * The package.json of the analysed code (research R25 step 1): the nearest one at or above the deepest
 * directory common to the analysed paths. A file path counts as its directory. Absolute path, or undefined.
 */
export function findConsumerPackage(root: string, paths: readonly string[]): string | undefined {
  const dirs = (paths.length > 0 ? paths : ['.']).map((p) => {
    const resolved = path.resolve(root, p);
    return isFile(resolved) ? path.dirname(resolved) : resolved;
  });
  for (let dir = commonDirectory(dirs); ; dir = path.dirname(dir)) {
    const candidate = path.join(dir, 'package.json');
    if (isFile(candidate)) return candidate;
    if (path.dirname(dir) === dir) return undefined;
  }
}

export interface ReadDependenciesOptions {
  /** Also follow the consumer's devDependencies. */
  includeDev: boolean;
  /** Manifest paths are reported relative to this directory. Default: the consumer's directory. */
  root?: string;
}

/** The inherited section plus each inherited package's full manifest (for couldRiseTo and baseline). */
export interface DependencyGraph {
  inherited: Inherited;
  manifests: Map<InheritedPackage, Manifest>;
}

type PackageJson = Record<string, unknown>;

const names = (value: unknown): string[] => (typeof value === 'object' && value !== null && !Array.isArray(value) ? Object.keys(value) : []);
const byName = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
const toPosix = (p: string) => p.split(path.sep).join('/');

/** Node-style lookup of `node_modules/<name>/package.json` from `dir` upward. */
function resolvePackage(name: string, dir: string): string | undefined {
  for (let current = dir; ; current = path.dirname(current)) {
    if (path.basename(current) !== 'node_modules') {
      const candidate = path.join(current, 'node_modules', name, 'package.json');
      if (isFile(candidate)) return candidate;
    }
    if (path.dirname(current) === current) return undefined;
  }
}

/**
 * Reads the compatibility manifests of the consumer's production dependency graph (research R25, R29):
 * `dependencies` and `optionalDependencies` transitively (plus the consumer's `devDependencies` with
 * `includeDev`), resolved like Node from each package's real directory. Reads only package.json files.
 */
export function readDependencies(consumerPackageJson: string, browsers: readonly BrowserId[], options: ReadDependenciesOptions): DependencyGraph {
  // Lookups start from real directories, so paths are made relative to the real root.
  const root = realpath(options.root ?? path.dirname(consumerPackageJson));
  const empty = (status: Inherited['status']): DependencyGraph => ({ inherited: { status, packages: [], withoutManifest: [], invalid: [], missing: [] }, manifests: new Map() });
  let consumer: PackageJson;
  try {
    consumer = JSON.parse(fs.readFileSync(consumerPackageJson, 'utf8')) as PackageJson;
  } catch {
    return empty('no-package-json');
  }

  const packages: InheritedPackage[] = [];
  const manifests = new Map<InheritedPackage, Manifest>();
  const withoutManifest = new Set<string>();
  const invalid = new Map<string, Inherited['invalid'][number]>();
  const missing = new Set<string>();
  const visited = new Set<string>();
  let resolvedAny = false;

  // Breadth-first, names sorted, so the first-found location of each package is deterministic.
  const queue: { dir: string; pkg: PackageJson; dev: boolean }[] = [{ dir: fs.realpathSync(path.dirname(consumerPackageJson)), pkg: consumer, dev: options.includeDev }];
  let declaredByConsumer = 0;
  for (let i = 0; i < queue.length; i++) {
    const { dir, pkg, dev } = queue[i]!;
    const optional = new Set(names(pkg.optionalDependencies));
    const wanted = [...new Set([...names(pkg.dependencies), ...optional, ...(dev ? names(pkg.devDependencies) : [])])].sort(byName);
    if (i === 0) declaredByConsumer = wanted.length;
    for (const name of wanted) {
      const found = resolvePackage(name, dir);
      if (!found) {
        if (!optional.has(name)) missing.add(name);
        continue;
      }
      if (i === 0) resolvedAny = true;
      const realDir = fs.realpathSync(path.dirname(found));
      if (visited.has(realDir)) continue;
      visited.add(realDir);
      const result = readPackage(name, found, root, browsers);
      if (result.json) queue.push({ dir: realDir, pkg: result.json, dev: false });
      if (result.invalid) invalid.set(result.invalid.manifest, result.invalid);
      else if (result.entry) {
        packages.push(result.entry);
        manifests.set(result.entry, result.manifest);
      } else withoutManifest.add(name);
    }
  }

  if (declaredByConsumer > 0 && !resolvedAny) return empty('not-installed');
  packages.sort(byPackage);
  return {
    inherited: {
      status: 'read',
      packages,
      withoutManifest: [...withoutManifest].sort(byName),
      invalid: [...invalid.values()].sort((a, b) => byName(a.package, b.package) || byName(a.manifest, b.manifest)),
      missing: [...missing].sort(byName),
    },
    manifests,
  };
}

const byPackage = (a: InheritedPackage, b: InheritedPackage) => byName(a.package, b.package) || byName(a.version ?? '', b.version ?? '') || byName(a.manifest, b.manifest);

type PackageRead =
  | { json?: undefined; invalid: Inherited['invalid'][number]; entry?: undefined }
  | { json: PackageJson; invalid: Inherited['invalid'][number]; entry?: undefined }
  | { json: PackageJson; invalid?: undefined; entry: InheritedPackage; manifest: Manifest }
  | { json: PackageJson; invalid?: undefined; entry?: undefined };

/** Reads one resolved package.json: its manifest as an inherited package, invalid, or without a manifest. */
function readPackage(name: string, found: string, root: string, browsers: readonly BrowserId[]): PackageRead {
  const manifestPath = toPosix(path.relative(root, found));
  let json: PackageJson;
  try {
    json = JSON.parse(fs.readFileSync(found, 'utf8')) as PackageJson;
    if (typeof json !== 'object' || json === null || Array.isArray(json)) throw new Error('not a JSON object');
  } catch (error) {
    return { invalid: { package: name, manifest: manifestPath, reason: `unreadable package.json: ${(error as Error).message}` } };
  }
  const version = typeof json.version === 'string' && json.version !== '' ? json.version : undefined;
  try {
    const manifest = readManifest(json);
    return manifest ? { json, entry: inheritedPackage(name, version, manifestPath, manifest, browsers), manifest } : { json };
  } catch (error) {
    if (!(error instanceof ManifestError)) throw error;
    return { json, invalid: { package: name, ...(version ? { version } : {}), manifest: manifestPath, reason: error.message } };
  }
}

/**
 * Adds packages bundled in the analysed output but absent from the dependency graph (research R27), resolved
 * from the consumer's directory, so their manifests are compared with the analysis too. Mutates `graph`.
 */
export function addBundledPackages(graph: DependencyGraph, bundled: Iterable<string>, consumerPackageJson: string, browsers: readonly BrowserId[], options: { root: string }): void {
  const { inherited } = graph;
  if (inherited.status !== 'read') return;
  const known = new Set([...inherited.packages.map((p) => p.package), ...inherited.withoutManifest, ...inherited.invalid.map((i) => i.package)]);
  const root = realpath(options.root);
  const from = realpath(path.dirname(consumerPackageJson));
  for (const name of [...new Set(bundled)].sort(byName)) {
    if (known.has(name)) continue;
    const found = resolvePackage(name, from);
    if (!found) continue;
    const result = readPackage(name, found, root, browsers);
    if (result.invalid) inherited.invalid.push(result.invalid);
    else if (result.entry) {
      inherited.packages.push(result.entry);
      graph.manifests.set(result.entry, result.manifest);
    }
  }
  inherited.packages.sort(byPackage);
  inherited.invalid.sort((a, b) => byName(a.package, b.package) || byName(a.manifest, b.manifest));
}

function inheritedPackage(name: string, version: string | undefined, manifestPath: string, manifest: Manifest, browsers: readonly BrowserId[]): InheritedPackage {
  const minimums: InheritedPackage['browsers'] = {};
  const limitedBy: InheritedPackage['limitedBy'] = {};
  const missingBrowsers: BrowserId[] = [];
  for (const browser of browsers) {
    const entry = Object.hasOwn(manifest.browsers, browser) ? manifest.browsers[browser] : undefined;
    if (!entry) {
      missingBrowsers.push(browser);
      continue;
    }
    minimums[browser] = entry.minimum;
    limitedBy[browser] = [...entry.limitedBy];
  }
  return {
    package: name,
    ...(version ? { version } : {}),
    manifest: manifestPath,
    used: 'manifest',
    browsers: minimums,
    limitedBy,
    missingBrowsers,
    datasets: { ...manifest.datasets },
    analyzed: manifest.analyzed,
  };
}
