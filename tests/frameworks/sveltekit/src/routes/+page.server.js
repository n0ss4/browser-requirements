// Server only: must never appear in the client report.
export const load = () => ({ server: Iterator.from([1, 2]).toArray() });
