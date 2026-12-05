export function f(list) {
  if (Object.groupBy) {
    return Object.groupBy(list, String);
  }
}
