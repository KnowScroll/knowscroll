/** What a failure says of one pixel: the colour found, and the colour or the rule it was checked against. */
export interface PixelColours {
  readonly found: readonly number[];
  readonly expected: readonly number[] | string;
}

/**
 * For tests of pictures: the first pixel that `holds` is false for, said in words with its place and `colours`, or null
 * when it holds for every one. Expect the answer to be null: that checks a whole picture with one `expect` and names the
 * pixel that is wrong, where an `expect` for each of a few million pixels takes minutes.
 */
export function firstPixelNot(
  { width, height }: { readonly width: number; readonly height: number },
  holds: (at: number) => boolean,
  colours: (at: number) => PixelColours,
): string | null {
  for (let at = 0; at < width * height; at += 1) {
    if (holds(at)) continue;
    const { found, expected } = colours(at);
    const wanted = typeof expected === 'string' ? expected : `[${expected.join(', ')}]`;
    return `pixel ${at} at x ${at % width}, y ${Math.floor(at / width)}: found [${found.join(', ')}], expected ${wanted}`;
  }
  return null;
}

/** The channels of one pixel: four of a colour picture, one of a mask. */
export function pixelOf(data: ArrayLike<number>, at: number, channels = 4): number[] {
  return Array.from({ length: channels }, (_, channel) => data[at * channels + channel]!);
}
