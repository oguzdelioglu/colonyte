// Run-length encoding for the first transfer of the comb and of the flowers: pairs of [count, value].

/** A count has one byte. */
const MAX_RUN = 255;

export function encodeRuns(data: Uint8Array): Uint8Array {
  const pairs: number[] = [];
  let start = 0;
  while (start < data.length) {
    const value = data[start]!;
    let count = 1;
    while (count < MAX_RUN && start + count < data.length && data[start + count] === value) count++;
    pairs.push(count, value);
    start += count;
  }
  return new Uint8Array(pairs);
}

/** @param length length of the original data */
export function decodeRuns(pairs: Uint8Array, length: number): Uint8Array {
  const data = new Uint8Array(length);
  let end = 0;
  for (let i = 0; i + 1 < pairs.length; i += 2) {
    const count = pairs[i]!;
    data.fill(pairs[i + 1]!, end, end + count);
    end += count;
  }
  return data;
}
