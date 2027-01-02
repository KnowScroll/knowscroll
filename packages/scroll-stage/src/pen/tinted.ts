import type { ThreadColour } from '@knowscroll/scroll-model/stage';
import type { Pen, Rgb, TextStyle } from './pen.js';
import { GOLD, YELLOW, YELLOW_LIGHT, YELLOW_RGB } from './tones.js';

/** What takes the place of yellow, of its light side and of its dark side. */
interface Tint {
  readonly full: string;
  readonly light: string;
  readonly dark: string;
  readonly rgb: Rgb;
}

const TINTS: Readonly<Record<Exclude<ThreadColour, 'yellow'>, Tint>> = {
  red: { full: '#D2412B', light: '#F0A08C', dark: '#8C2718', rgb: [226, 92, 66] },
  blue: { full: '#4A86C6', light: '#B4D0EA', dark: '#2A527E', rgb: [104, 160, 214] },
  green: { full: '#5C9E5A', light: '#BCDCB4', dark: '#33643A', rgb: [120, 184, 112] },
  white: { full: '#FFFDF6', light: '#FFFFFF', dark: '#C9C2B0', rgb: [255, 250, 236] },
};

/**
 * A pen for a story that names the colour of its thread. The drawings know one bright colour, yellow, and use it for nothing but the
 * thread; this pen puts the story's own colour in its place, so that a red paper clip is red wherever it is drawn.
 */
export function tinted(pen: Pen, colour: ThreadColour): Pen {
  if (colour === 'yellow') return pen;
  const tint = TINTS[colour];
  const swaps: Readonly<Record<string, string>> = {
    [YELLOW]: tint.full,
    [YELLOW_LIGHT]: tint.light,
    [GOLD]: tint.dark,
  };
  const inTint = (given: string): string => swaps[given] ?? given;
  const light = (given: Rgb): Rgb => (given === YELLOW_RGB ? tint.rgb : given);
  const style = (given: TextStyle): TextStyle => ({
    ...given,
    colour: inTint(given.colour),
    ...(given.outline === undefined ? {} : { outline: inTint(given.outline) }),
  });
  const over = (under: Pen): Pen => ({
    save: () => under.save(),
    restore: () => under.restore(),
    translate: (x, y) => under.translate(x, y),
    scale: (x, y) => under.scale(x, y),
    rotate: (radians) => under.rotate(radians),
    fade: (alpha) => under.fade(alpha),
    beginPath: () => under.beginPath(),
    moveTo: (x, y) => under.moveTo(x, y),
    lineTo: (x, y) => under.lineTo(x, y),
    quadraticCurveTo: (...way) => under.quadraticCurveTo(...way),
    bezierCurveTo: (...way) => under.bezierCurveTo(...way),
    arc: (...round) => under.arc(...round),
    ellipse: (...round) => under.ellipse(...round),
    rect: (...sides) => under.rect(...sides),
    closePath: () => under.closePath(),
    clip: () => under.clip(),
    fill: (given) => under.fill(inTint(given)),
    stroke: (given, width, dash) => under.stroke(inTint(given), width, dash),
    glow: (x, y, radius, given, alpha) => under.glow(x, y, radius, light(given), alpha),
    haze: (x, y, width, height, given, alpha) => under.haze(x, y, width, height, light(given), alpha),
    text: (words, x, y, given) => under.text(words, x, y, style(given)),
    sprite: (key, box, detail, draw) => under.sprite(`${colour} ${key}`, box, detail, (sheet) => draw(over(sheet))),
  });
  return over(pen);
}
