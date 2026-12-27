/**
 * Gives numbers from 0 to 1 that are the same every time for the same seed,
 * unlike Math.random. Number seeds have to be above zero, and similar ones start
 * alike. Text has neither limit.
 */
export function seededRandom(seed: number | string): () => number {
  let state = typeof seed === 'number' ? seed : hash(seed);
  return () => {
    state = (state * 48271) % 2147483647;
    return state / 2147483647;
  };
}

/** Turns text into a number, so that similar texts give very different ones. */
function hash(text: string): number {
  let value = 2166136261;
  for (const letter of text) value = Math.imul(value ^ letter.codePointAt(0)!, 16777619);
  value = Math.imul(value ^ (value >>> 15), 2246822507);
  return ((value ^ (value >>> 13)) >>> 0) % 2147483646 + 1;
}
