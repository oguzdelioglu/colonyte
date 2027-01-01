// A sum that grown-ups do in their heads and small children do not.

export interface Sum {
  a: number;
  b: number;
  result: number;
  /** The result among others that are close to it, in order. */
  answers: number[];
}

/** The first number has two digits, so that nobody knows the result by heart. */
const FIRST: readonly [number, number] = [12, 19];
const SECOND: readonly [number, number] = [3, 9];
const WRONG_ANSWERS = 3;

const between = ([low, high]: readonly [number, number], random: () => number) =>
  low + Math.floor(random() * (high - low + 1));

export function createSum(random: () => number = Math.random): Sum {
  const a = between(FIRST, random);
  const b = between(SECOND, random);
  const result = a * b;
  const near = [...new Set([result - 10, result + 10, result - b, result + b, result + 2 * b])];
  const wrong = near
    .map((value) => ({ value, order: random() }))
    .sort((one, other) => one.order - other.order)
    .slice(0, WRONG_ANSWERS)
    .map(({ value }) => value);
  return { a, b, result, answers: [result, ...wrong].sort((one, other) => one - other) };
}
