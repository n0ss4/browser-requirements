const items = [3, 1, 2];
export const pairs = Object.fromEntries([['a', 1]]);
// browser-requirements-ignore javascript.builtins.Array.toSorted -- polyfilled in main.js
export const sorted = items.toSorted((a, b) => a - b);
export const again = (list) => list.toSorted();
