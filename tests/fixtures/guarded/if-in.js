export function f(list) {
  if ('groupBy' in Object) {
    return Object.groupBy(list, String);
  }
}
