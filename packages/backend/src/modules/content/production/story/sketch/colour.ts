import type { SketchTone } from '@knowscroll/scroll-model/stage';

/** The colours a program is told to use, by the tone each stands for. What the reader sees is the app's own colour for that tone. */
export const TONE_COLOURS: Readonly<Record<SketchTone, string>> = {
  ink: '#14120D',
  dark: '#6B655A',
  grey: '#A2977F',
  sand: '#CFC2A4',
  pale: '#F2E8D0',
  deep: '#33404F',
  water: '#71868C',
  flesh: '#C98F78',
  rust: '#B4604C',
  thread: '#FFD83A',
  gold: '#C99A17',
};

export interface Colour {
  readonly tone: SketchTone;
  readonly alpha: number;
}
type Rgb = readonly [number, number, number];

const NAMED: Readonly<Record<string, string>> = { black: '#000000', white: '#ffffff' };
const fromHex = (hex: string): Rgb =>
  [0, 2, 4].map((at) => Number.parseInt(hex.slice(at, at + 2), 16)) as unknown as Rgb;

function read(colour: string): { readonly rgb: Rgb; readonly alpha: number } | null {
  const plain = NAMED[colour.trim().toLowerCase()] ?? colour.trim();
  const short = /^#([\da-f])([\da-f])([\da-f])$/iu.exec(plain);
  if (short !== null)
    return {
      rgb: fromHex(
        short
          .slice(1)
          .map((digit) => digit + digit)
          .join(''),
      ),
      alpha: 1,
    };
  const long = /^#([\da-f]{6})([\da-f]{2})?$/iu.exec(plain);
  if (long !== null)
    return { rgb: fromHex(long[1] ?? ''), alpha: long[2] === undefined ? 1 : Number.parseInt(long[2], 16) / 255 };
  const [red, green, blue, alpha = 1] = /^rgba?\(/iu.test(plain) ? (plain.match(/[\d.]+/gu) ?? []).map(Number) : [];
  if (red === undefined || green === undefined || blue === undefined) return null;
  return { rgb: [red, green, blue], alpha };
}

/** The eye sees green best and blue least. */
const apart = (one: Rgb, other: Rgb): number =>
  2 * (one[0] - other[0]) ** 2 + 4 * (one[1] - other[1]) ** 2 + 3 * (one[2] - other[2]) ** 2;

/** The tone nearest to a colour, and how much of it covers. Null for what is no colour. */
export function colourOf(colour: string): Colour | null {
  const seen = read(colour);
  if (seen === null) return null;
  const tones = Object.entries(TONE_COLOURS) as [SketchTone, string][];
  const nearest = tones.reduce((best, each) =>
    apart(fromHex(each[1].slice(1)), seen.rgb) < apart(fromHex(best[1].slice(1)), seen.rgb) ? each : best,
  );
  return { tone: nearest[0], alpha: seen.alpha };
}
