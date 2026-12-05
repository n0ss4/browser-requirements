export function f() {
  if (Error.stackTraceLimit < 100) {
    Error.stackTraceLimit = 100;
  }
  return typeof Object.groupBy === 'undefined' || Object.groupBy !== undefined;
}
