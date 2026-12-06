// Server only: must never appear in the client report.
export default defineEventHandler(() => Iterator.from([1, 2]).toArray());
