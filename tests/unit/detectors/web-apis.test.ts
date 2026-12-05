import { describe, it, expect } from 'vitest';
import { ids, scan, scanFixture } from '../../helpers.js';

describe('Web API detector (research R3)', () => {
  it('reports global API calls', () => {
    const f = scanFixture('incident/app.js').find((x) => x.feature === 'api.structuredClone');
    expect(f).toMatchObject({ confidence: 'certain', name: 'structuredClone', location: { line: 6 } });
  });

  it('ignores local functions and parameters with Web API names', () => {
    expect(ids(scanFixture('lookalikes/local-shadowing.js'))).not.toContain('api.reportError');
    expect(ids(scanFixture('lookalikes/local-shadowing.js'))).not.toContain('api.structuredClone');
  });

  it('ignores type-only references in TypeScript', () => {
    const found = ids(scanFixture('lookalikes/types-only.ts'));
    expect(found).not.toContain('api.Response');
    expect(found).not.toContain('api.ReadableStream');
  });

  it('maps members of global singletons to their interface member', () => {
    expect(ids(scanFixture('typescript/view.tsx'))).toContain('api.Navigator.share');
  });

  it('maps static members of Web API interfaces', () => {
    expect(ids(scan('URL.canParse("https://example.com");'))).toContain('api.URL.canParse_static');
  });

  it('reports constructors of global interfaces', () => {
    expect(ids(scan('new Response("x");'))).toContain('api.Response');
  });

  it('does not report the object of a member expression as a separate global use', () => {
    expect(ids(scan('Object.groupBy([], String);'))).not.toContain('javascript.builtins.Object');
  });
});
