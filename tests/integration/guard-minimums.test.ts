import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, it, expect } from 'vitest';
import { analyze } from '../../src/analysis/analyze.js';
import { compareVersions } from '../../src/browser/core.js';
import type { Report } from '../../src/model/types.js';
import { FIXTURES } from '../helpers.js';

const DIST = path.join(import.meta.dirname, '..', '..', 'dist', 'browser');

/** ES5-era browsers: the check must run there, so nothing in it may need more (research R8). */
const ES5_ERA: Record<string, string> = { chrome: '5', firefox: '4', safari: '5' };

const minimums = (report: Report) => Object.fromEntries(report.browsers.map((b) => [b.browser, b.minimum]));

describe('the runtime guard never raises the minimums (SC-005)', () => {
  it('the built check needs nothing newer than ES5-era browsers', async () => {
    const report = await analyze({ paths: ['index.js', 'core.js'], root: DIST, inherit: false, browsers: Object.keys(ES5_ERA) });
    const counting = report.findings.filter((f) => !f.guarded && !f.suppressed);
    for (const row of report.browsers) {
      const limit = ES5_ERA[row.browser]!;
      if (row.minimum !== null) expect(compareVersions(row.minimum, limit), `${row.browser} ${row.minimum} (${row.limitedBy.join(', ')})`).toBeLessThanOrEqual(0);
    }
    expect(counting.filter((f) => f.feature.startsWith('api.Navigator'))).toEqual([]);
  });

  it('an app that ships the check reports the same minimums as without it', async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'guard-minimums-'));
    try {
      fs.cpSync(path.join(FIXTURES, 'guard', 'src'), path.join(root, 'src'), { recursive: true });
      const without = await analyze({ paths: ['src'], root, inherit: false });
      fs.copyFileSync(path.join(DIST, 'core.js'), path.join(root, 'src', 'guard-core.js'));
      const withCheck = await analyze({ paths: ['src'], root, inherit: false });
      expect(withCheck.analyzed.files).toBe(without.analyzed.files + 1);
      expect(minimums(withCheck)).toEqual(minimums(without));
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
});
