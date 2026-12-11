import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, it, expect } from 'vitest';
import { analyze, checkTargets, resolveTargets } from '../../../src/index.js';
import { applyGate, resolveOptions, resolveRunTargets } from '../../../src/integrations/core.js';
import { targetCheckToText } from '../../../src/output/text.js';
import { FIXTURES } from '../../helpers.js';

const project = (files: Record<string, string> = {}) => {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'br-gate-')));
  for (const [name, text] of Object.entries(files)) fs.writeFileSync(path.join(dir, name), text);
  return dir;
};
const incident = () => analyze({ paths: ['incident'], root: FIXTURES, inherit: false });

describe('targets of a build run (FR-012)', () => {
  it('resolves them like check: query, then config targets, then browserslist config, then defaults', () => {
    const dir = project({ 'package.json': JSON.stringify({ browserslist: ['safari >= 14'] }) });
    expect(resolveRunTargets(resolveOptions({ check: 'firefox >= 100' }, dir), dir)).toMatchObject({ query: 'firefox >= 100', source: 'argument' });
    expect(resolveRunTargets(resolveOptions({ check: true, targets: 'safari >= 15' }, dir), dir)).toMatchObject({ query: 'safari >= 15', source: 'config' });
    expect(resolveRunTargets(resolveOptions({ check: true }, dir), dir)).toMatchObject({ query: 'safari >= 14', source: 'browserslist-config' });
    expect(resolveRunTargets(resolveOptions({ check: true }, project()), project())).toMatchObject({ query: 'defaults', source: 'default' });
  });

  it('with the gate off, uses declared targets only (never the defaults query)', () => {
    const dir = project();
    expect(resolveRunTargets(resolveOptions({}, dir), dir)).toBeUndefined();
    expect(resolveRunTargets(resolveOptions({ targets: 'safari >= 15' }, dir), dir)).toMatchObject({ source: 'config' });
  });
});

describe('applyGate (FR-011, FR-012)', () => {
  it('fails with the same explanation as check when the gate is on', async () => {
    const report = await incident();
    const targets = resolveTargets('safari >= 15.4', FIXTURES);
    const gate = applyGate(report, targets, true);
    expect(gate.failed).toBe(true);
    expect(gate.message).toBe(targetCheckToText(targets, checkTargets(report, targets), { sourceLabel: 'from the check option', remedies: report.remedies! }).trimEnd());
    expect(gate.message).toContain('Array.prototype.toSorted');
    // With the fix (spec 004).
    expect(gate.message).toContain("fix (certain): import 'core-js/actual/array/to-sorted';");
  });

  it('names where the targets came from in integration terms, never CLI flags', async () => {
    const report = await incident();
    const fromCheck = applyGate(report, resolveTargets('safari >= 15.4', FIXTURES), true).message!;
    expect(fromCheck).toContain('Targets: safari >= 15.4 (from the check option)');
    expect(fromCheck).not.toContain('--targets');
    const fromConfig = applyGate(report, resolveTargets(undefined, FIXTURES, 'safari >= 15.4'), true).message!;
    expect(fromConfig).toContain('Targets: safari >= 15.4 (from the targets option or browser-requirements.config.json)');
  });

  it('only warns when the gate is off', async () => {
    const report = await incident();
    const gate = applyGate(report, resolveTargets('safari >= 15.4', FIXTURES), false);
    expect(gate.failed).toBe(false);
    expect(gate.message).toBeUndefined();
    expect(gate.warnings).toEqual(['Safari 16 exceeds target 15.4 (Array.prototype.toSorted) — 1 certain polyfill would pass']);
  });

  it('passes when the targets are met, and does nothing without targets', async () => {
    const report = await incident();
    expect(applyGate(report, resolveTargets('safari >= 17', FIXTURES), true)).toMatchObject({ failed: false, warnings: [] });
    expect(applyGate(report, undefined, true)).toEqual({ failed: false, warnings: [] });
  });
});
