import { describe, it, expect } from 'vitest';
import { scanFixture } from '../helpers.js';

describe('look-alikes (FR-004)', () => {
  it('never reports constructs that only appear in strings, templates or comments', () => {
    expect(scanFixture('lookalikes/strings-and-comments.js').filter((f) => f.feature !== 'javascript.grammar.template_literals')).toEqual([]);
  });

  it('does not report toSorted from the incident string or comment', () => {
    const lines = scanFixture('incident/app.js').filter((f) => f.feature === 'javascript.builtins.Array.toSorted').map((f) => f.location.line);
    expect(lines).toEqual([3]);
  });
});
