import path from 'node:path';
import { globToRegExp } from '../analysis/files.js';
import { markPolyfilled, polyfillsFromInstalls, polyfillsFromSpecifiers } from '../analysis/polyfills.js';
import { analyzeSource } from '../analysis/walk.js';
import { applyConfigSuppressions, applyInlineSuppressions, parseInlineSuppressions } from '../config/suppressions.js';
import { BROWSER_NAMES } from '../data/browsers.js';
import { byId } from '../data/features.js';
import { computeMinimums } from '../model/minimums.js';
import { checkTargets, targetBrowsers } from '../model/targets.js';
import type { FeatureId, Finding, Polyfill, Report, Support, TargetSet, Version } from '../model/types.js';
import { resolveRunTargets, type ResolvedOptions } from './core.js';

const PREFIX = '[browser-requirements]';

const TARGET_SOURCES: Record<TargetSet['source'], string> = {
  argument: 'from the check option',
  config: 'from the configured targets',
  'browserslist-config': 'from the project browserslist config',
  default: 'no targets declared',
};

/** A target a feature needs a later version of (data-model DevWarning `broken`). */
interface Broken {
  browser: string;
  target: Version;
  needs: Support;
}

export interface DevChecker {
  /**
   * Development warnings for one module, as loaded by the dev server (original source, research R10). Each
   * feature is warned about once per checker, that is once per dev session (FR-018). Never throws.
   * `file` is absolute or relative to the root.
   */
  check(file: string, code: string): string[];
  /** Shown once at dev-server start: the targets and that production builds are authoritative. */
  startupMessage(): string;
}

export interface DevCheckerOptions {
  root: string;
  options: ResolvedOptions;
  /** Where failures go: development hints never break the dev server. */
  debug?: (message: string) => void;
}

const formatNeeds = ({ browser, target, needs }: Broken) => {
  const name = BROWSER_NAMES[browser] ?? browser;
  return needs === 'not-supported' ? `${name} (not supported; target ${target})` : `${name} ${needs} (target ${target})`;
};

/**
 * The broken targets of each feature, from `checkTargets` on a one-module report. Probable findings are
 * hints too (they say so), so every requirement counts here as if it were certain.
 */
function brokenByFeature(requirements: readonly Finding[], targets: TargetSet, includePolyfilled: boolean): Map<FeatureId, Broken[]> {
  const findings = requirements.map((f) => ({ ...f, confidence: 'certain' as const }));
  const browsers = targetBrowsers(targets);
  // Only the fields checkTargets reads; the module has no inherited manifests.
  const options = { includePolyfilled };
  const report = { browsers: computeMinimums(findings, browsers, byId, options), findings, options } as Pick<Report, 'browsers' | 'findings' | 'options'>;
  const result = new Map<FeatureId, Broken[]>();
  for (const v of checkTargets(report as Report, targets).violations) {
    for (const feature of v.features) {
      const needs = byId(feature)?.support[v.browser] ?? 'unknown';
      result.set(feature, [...(result.get(feature) ?? []), { browser: v.browser, target: v.target, needs }]);
    }
  }
  return result;
}

/**
 * The shared development checker (spec 002 US4): analyses project modules as source, with inline and
 * configuration suppressions and the polyfills seen so far, and warns about the features whose support is
 * above a target. Targets are resolved once, when the checker is created.
 */
export function createDevChecker({ root, options, debug = () => {} }: DevCheckerOptions): DevChecker {
  const { config, configDir } = options;
  // Like the build gate: only declared targets count, so browserslist's defaults never produce hints.
  const targets = resolveRunTargets(options, root);
  const includePolyfilled = config.includePolyfilled ?? false;
  const ignore = (config.ignore ?? []).map(globToRegExp);
  const warned = new Set<FeatureId>();
  // Polyfills found in any module so far cover their feature everywhere, as in a full analysis.
  const polyfills = new Map<FeatureId, Polyfill>();

  return {
    check(file, code) {
      const relative = path.relative(root, path.resolve(root, file)).split(path.sep).join('/');
      try {
        if (!targets) return [];
        if (relative.split('/').includes('node_modules') || ignore.some((re) => re.test(relative))) return [];
        const result = analyzeSource(relative, code);
        if (result.errors.length > 0) {
          const [first] = result.errors;
          debug(`${PREFIX} skipped ${relative}: syntax error at ${first!.line}:${first!.column}`);
          return [];
        }
        for (const p of [...polyfillsFromSpecifiers(result.specifiers), ...polyfillsFromInstalls(result.installs)]) {
          if (!polyfills.has(p.feature)) polyfills.set(p.feature, p);
        }
        const { findings } = result;
        applyInlineSuppressions(findings, parseInlineSuppressions(relative, result.parsed));
        markPolyfilled(findings, [...polyfills.values()]);
        applyConfigSuppressions(findings, config.suppressions ?? [], root, configDir);

        const requirements = findings.filter((f) => !warned.has(f.feature) && !f.guarded && !f.suppressed && (!f.polyfilled || includePolyfilled));
        if (requirements.length === 0) return [];
        const brokenTargets = brokenByFeature(requirements, targets, includePolyfilled);
        const warnings: string[] = [];
        for (const f of requirements) {
          const broken = brokenTargets.get(f.feature);
          if (warned.has(f.feature) || !broken) continue;
          warned.add(f.feature);
          const { line, column } = f.location;
          const probable = f.confidence === 'probable' ? ' (probable: receiver type unknown)' : '';
          warnings.push(`${PREFIX} ${f.name} in ${relative}:${line}:${column} needs ${broken.map(formatNeeds).join(', ')}${probable}`);
        }
        return warnings;
      } catch (error) {
        debug(`${PREFIX} could not check ${relative}: ${error instanceof Error ? error.message : String(error)}`);
        return [];
      }
    },
    startupMessage: () =>
      targets
        ? `${PREFIX} development hints against ${targets.query} (${TARGET_SOURCES[targets.source]}); production builds are authoritative.`
        : `${PREFIX} no targets declared: development hints are off. Set \`targets\`, \`check\` or a browserslist config.`,
  };
}

const MODULE = /\.[cm]?[jt]sx?$/;

/** A plain JS/TS module file: no virtual ids (`\0`), no queries (`?raw`, `?worker`), no other languages. */
export const isDevModule = (id: string) => !id.includes('\0') && !id.includes('?') && MODULE.test(id);

/** Debug lines for `DEBUG=browser-requirements` (or `*`); otherwise dropped. */
export function debugLog(write: (message: string) => void): (message: string) => void {
  const enabled = /(^|,)\s*(\*|browser-requirements)/.test(process.env.DEBUG ?? '');
  return enabled ? write : () => {};
}

/**
 * Appends one `console.warn` statement on a new last line, so every earlier line, and so every source-map
 * line, stays where it was (research R10).
 */
export function appendWarning(code: string, message: string): string {
  return `${code}${code.endsWith('\n') ? '' : '\n'}console.warn(${JSON.stringify(message)});\n`;
}
