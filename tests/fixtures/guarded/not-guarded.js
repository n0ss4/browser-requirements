export function f(list) {
  if ('fromEntries' in Object) {
    return Object.groupBy(list, String);
  }
}
