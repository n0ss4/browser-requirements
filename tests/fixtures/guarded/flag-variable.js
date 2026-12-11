// A check stored in a const, tested later (devalue, Nuxt's runtime): the flag guards like the check.
const native = typeof Object.groupBy === 'function';
const cloneable = typeof structuredClone !== 'undefined';

export function groups(list) {
  if (native) return Object.groupBy(list, String);
  return null;
}

export function clone(value) {
  if (!cloneable) return JSON.parse(JSON.stringify(value));
  return structuredClone(value);
}

export const both = (list, value) => (native && cloneable ? [Object.groupBy(list, String), structuredClone(value)] : []);

// Minified output (Rolldown): `var` flags and template-literal type names.
var ok = typeof Object.groupBy == `function`;
export const minified = (list) => (ok ? Object.groupBy(list, String) : null);
