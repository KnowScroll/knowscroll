import { MOVING_CODES } from './moving-codes.generated';

/** Google leaves the colour sign in its names where an emoji needs one; people's texts do not always have it. */
const bare = (code: string): string => code.replaceAll('_fe0f', '');

const byBareCode = new Map(MOVING_CODES.split(' ').map((code) => [bare(code), code]));

/** The name of the moving picture of an emoji (`1f389`), if Google's set has one. */
export function movingCodeOf(emoji: string): string | undefined {
  const points = [...emoji].map((letter) => (letter.codePointAt(0) ?? 0).toString(16));
  return byBareCode.get(bare(points.join('_')));
}
