// A function referenced only where the feature is known to exist runs only there (devalue's base64.js).
function groupNative(list) {
  return Object.groupBy(list, String);
}

const cloneNative = (value) => structuredClone(value);

function groupLegacy(list) {
  return list;
}

const native = typeof Object.groupBy === 'function';
export const group = native ? groupNative : groupLegacy;
export const clone = typeof structuredClone === 'function' ? cloneNative : (value) => value;

// Minified output: the same through `var` and a nested conditional.
function g(e) {
  return Object.groupBy(e, String);
}
var v = typeof Object.groupBy == `function`, h = typeof process == `object`, pick = v ? g : h ? groupLegacy : null;
export { pick };
