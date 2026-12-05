export function f(value) {
  if (globalThis.structuredClone && structuredClone) {
    return structuredClone(value);
  }
}
