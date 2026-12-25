/**
 * For tests of pictures: the first pixel of `count` that `holds` is false for, or null when it holds for every one. Expect
 * the answer to be null: that checks a whole picture with one `expect` and names the pixel that is wrong, where an
 * `expect` for each of a few million pixels takes minutes.
 */
export function firstPixelNot(count: number, holds: (at: number) => boolean): number | null {
  for (let at = 0; at < count; at += 1) if (!holds(at)) return at;
  return null;
}
