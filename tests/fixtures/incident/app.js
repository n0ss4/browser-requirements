const items = [3, 1, 2];
// The newest feature in this file is Array.prototype.toSorted (next line).
export const sorted = items.toSorted((a, b) => a - b);
export const last = items.at(-1);
export const lastEven = items.findLast((n) => n % 2 === 0);
export const copy = structuredClone({ a: 1 });
export const text = 'call items.toSorted() in a string';
// items.toSorted() in a comment
export function grouped(list) {
  if ('groupBy' in Object) {
    return Object.groupBy(list, (x) => x % 2);
  }
  return {};
}
