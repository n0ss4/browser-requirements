export function f(list) {
  if (typeof Object.groupBy === 'function') {
    return Object.groupBy(list, String);
  }
}
