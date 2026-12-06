export const lastIndex = (xs) => ('findLastIndex' in Array.prototype ? xs.findLastIndex((x) => x > 1) : -1);
