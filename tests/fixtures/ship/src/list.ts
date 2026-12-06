export const sorted = (xs: number[]) => xs.toSorted((a, b) => a - b);

export const highest = (xs: number[]) => xs.at(-1);

// browser-requirements-ignore javascript.builtins.Array.toReversed -- reversed lists are only shown in modern admin pages
export const reversed = (xs: number[]) => xs.toReversed();
