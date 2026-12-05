const items: number[] = [3, 1, 2];
export const sorted: number[] = items.toSorted((a: number, b: number) => a - b);
export const copy = structuredClone({ a: 1 } as const);
let maybe: Response | undefined;
export type Alias = Request;
export const has = maybe !== undefined;
