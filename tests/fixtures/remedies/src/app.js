export const sorted = [3, 1, 2].toSorted();
export const groups = Object.groupBy([1, 2], (n) => (n % 2 ? 'odd' : 'even'));
export const copy = structuredClone({ a: 1 });
export const last = [1, 2, 3].at(-1);

export class Counter {
  #count = 0;
  increment() {
    this.#count += 1;
    return this.#count;
  }
}

export function transition(update) {
  return document.startViewTransition(update);
}
