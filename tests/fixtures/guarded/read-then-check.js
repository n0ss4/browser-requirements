// Reading a property into a variable and testing it right away is detection (Nuxt's prefetch-util).
export function canPrefetch() {
  const connection = navigator.connection;
  if (!connection) return true;
  return !connection.saveData;
}

export function slow() {
  const connection = navigator.connection;
  if (connection && connection.saveData) return true;
  return false;
}

// Minified output: the test is in the return value.
export function minified() {
  let e = navigator.connection;
  return !e || !e.saveData;
}

// Vue's runtime-dom: the read is stored, and every later use is behind a test of the variable.
const tt = typeof window !== 'undefined' && window.navigator.connection;
let policy;
if (tt) {
  policy = tt.saveData;
}
export const usesPolicy = () => policy;

// nostics (Nuxt): a stored read called only with `?.()`.
const capture = Error.stackTraceLimit;
export class Problem extends Error {
  constructor(message) {
    super(message);
    capture?.(this, Problem);
  }
}
