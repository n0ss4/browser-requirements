// Only reachable from the server entry: must never appear in a client report.
export const all = (it) => it.toArray();
export const items = () => Iterator.from([1, 2]).toArray();
