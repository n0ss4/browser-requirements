// Early exits: everything after a check that leaves when the feature is missing is guarded.
export function groups(list) {
  if (typeof Object.groupBy === 'undefined') return null;
  return Object.groupBy(list, String);
}

export function clone(value) {
  if (typeof structuredClone !== 'function') {
    throw new Error('structuredClone is not available');
  }
  return structuredClone(value);
}

export function notIn(list) {
  if (!('groupBy' in Object)) return [];
  const grouped = Object.groupBy(list, String);
  return grouped;
}

export function strictUndefined(list) {
  if (Object.groupBy === undefined) return [];
  return Object.groupBy(list, String);
}

export function voidZero(list) {
  if (void 0 === Object.groupBy) return [];
  return Object.groupBy(list, String);
}

export function either(list, value) {
  if (!Object.groupBy || typeof structuredClone === 'undefined') return [];
  return [Object.groupBy(list, String), structuredClone(value)];
}
