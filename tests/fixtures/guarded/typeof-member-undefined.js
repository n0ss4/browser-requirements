export function f(list) {
  if (typeof Object.groupBy !== 'undefined') {
    return Object.groupBy(list, String);
  }
}
