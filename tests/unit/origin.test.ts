import path from 'node:path';
import { describe, it, expect } from 'vitest';
import { originOf, packageOf, type VersionCache } from '../../src/analysis/origin.js';
import { FIXTURES } from '../helpers.js';

const SHIP = path.join(FIXTURES, 'ship');

describe('package of a path (research R18)', () => {
  it('takes the segment after the last node_modules/', () => {
    expect(packageOf('node_modules/late-dep/index.js')?.name).toBe('late-dep');
    expect(packageOf('../node_modules/late-dep/lib/a.js')?.name).toBe('late-dep');
    expect(packageOf('node_modules/.pnpm/late-dep@1.0.0/node_modules/late-dep/index.js')).toEqual({
      name: 'late-dep',
      dir: 'node_modules/.pnpm/late-dep@1.0.0/node_modules/late-dep',
    });
  });

  it('keeps the scope of scoped packages', () => {
    expect(packageOf('node_modules/@scope/scoped-dep/index.js')).toEqual({ name: '@scope/scoped-dep', dir: 'node_modules/@scope/scoped-dep' });
  });

  it('returns null outside node_modules and for malformed names', () => {
    expect(packageOf('src/list.ts')).toBeNull();
    expect(packageOf('node_modules/index.js')).toBeNull();
    expect(packageOf('node_modules/@scope/index.js')).toBeNull();
  });
});

describe('origin of a mapped path (Clarification Q4)', () => {
  it('is project code outside node_modules', () => {
    expect(originOf('src/list.ts', SHIP, new Map())).toEqual({ type: 'project' });
  });

  it('names the dependency and the installed version', () => {
    expect(originOf('node_modules/late-dep/index.js', SHIP, new Map())).toEqual({ type: 'dependency', package: 'late-dep', version: '1.0.0' });
    expect(originOf('node_modules/@scope/scoped-dep/index.js', SHIP, new Map())).toEqual({
      type: 'dependency',
      package: '@scope/scoped-dep',
      version: '2.3.4',
    });
  });

  it('omits the version when the package is not installed', () => {
    expect(originOf('node_modules/not-installed/index.js', SHIP, new Map())).toEqual({ type: 'dependency', package: 'not-installed' });
  });

  it('caches version lookups per package directory', () => {
    const cache: VersionCache = new Map();
    originOf('node_modules/late-dep/index.js', SHIP, cache);
    originOf('node_modules/late-dep/other.js', SHIP, cache);
    expect([...cache.keys()]).toEqual([path.join(SHIP, 'node_modules/late-dep')]);
  });
});
