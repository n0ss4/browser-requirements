// A check on one member covers the members of the same web-features feature that ship with it
// (devalue checks Uint8Array.fromBase64, then calls toBase64; both are uint8array-base64-hex).
export function sortedCopy(list) {
  if (Array.prototype.toReversed) return list.toSorted();
  return [...list].sort();
}

export function optionalRead() {
  if (!navigator.connection?.saveData) return 'fast';
  return 'slow';
}
