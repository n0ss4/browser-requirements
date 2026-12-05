export function f(value) {
  if (typeof structuredClone !== 'undefined') {
    return structuredClone(value);
  }
}
