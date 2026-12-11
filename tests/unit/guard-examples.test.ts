import { describe, it, expect } from 'vitest';
import { remedyFor } from '../../src/model/remedies.js';
import { scan } from '../helpers.js';

/** Real uses: each guard example the tool suggests must make the use count as guarded (SC-003). */
const USES: [feature: string, use: string][] = [
  ['javascript.builtins.Object.groupBy', 'Object.groupBy(list, key);'],
  ['javascript.builtins.Array.toSorted', '[3, 1].toSorted();'],
  ['javascript.builtins.Array.findLast', '[1].findLast(Boolean);'],
  ['javascript.builtins.WeakRef', 'new WeakRef(target);'],
  ['api.structuredClone', 'structuredClone(value);'],
  ['api.Document.startViewTransition', 'document.startViewTransition(update);'],
  ['api.Navigator.share', 'navigator.share(data);'],
  ['api.ResizeObserver', 'new ResizeObserver(callback);'],
];

describe('guard examples are recognised as guards (spec 004, SC-003)', () => {
  it.each(USES)('%s', (feature, use) => {
    const example = remedyFor(feature, { findings: [], installed: false }).example;
    expect(example).toBeDefined();
    const unguarded = scan(use).filter((f) => f.feature === feature);
    expect(unguarded.length, 'the use alone is detected').toBeGreaterThan(0);
    expect(unguarded.every((f) => !f.guarded)).toBe(true);
    const guarded = scan(`if (${example}) { ${use} }`).filter((f) => f.feature === feature && f.location.column > `if (${example}) { `.length);
    expect(guarded.length).toBeGreaterThan(0);
    expect(guarded.every((f) => f.guarded)).toBe(true);
  });

  it('has no example for syntax', () => {
    expect(remedyFor('javascript.classes.private_class_fields', { findings: [], installed: false }).example).toBeUndefined();
  });
});
