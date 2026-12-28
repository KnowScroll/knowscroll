import { blob, line, shape, type Spot } from '../../pen/marks.js';
import type { Pen, Rgb } from '../../pen/pen.js';
import { CREAM, INK, PAPER, YELLOW, YELLOW_RGB } from '../../pen/tones.js';
import { faded, type Stuff } from '../kit.js';
import type { Look } from '../look.js';

const CREAM_RGB: Rgb = [235, 216, 172];

/** The light of a lamp: yellow only when it is the thread. */
export interface Light {
  readonly on: number;
  readonly colour: string;
  readonly rgb: Rgb;
}

export function lightOf(look: Look): Light {
  const flicker = 1 + Math.sin(look.time * 9) * 0.03;
  return look.thread
    ? { on: look.is('lit') * flicker, colour: YELLOW, rgb: YELLOW_RGB }
    : { on: look.is('lit') * flicker, colour: CREAM, rgb: CREAM_RGB };
}

/** A pane of glass: dim with a glint when dark, filled with the light when lit. */
export function pane(pen: Pen, spots: readonly Spot[], light: Light, stuff: Stuff): void {
  shape(pen, spots, stuff.mid, 0.2);
  faded(pen, light.on, () => shape(pen, spots, light.colour, 0.2));
  line(pen, [...spots, spots[0]!], INK, 1.2);
}

/** A small flame, taller than it is wide, that leans as it burns. */
export function flame(pen: Pen, x: number, y: number, size: number, look: Look, light: Light): void {
  if (light.on <= 0.02) return;
  const lean = Math.sin(look.time * 5.3) * 1.2 + Math.sin(look.time * 8.7) * 0.6;
  const high = size * Math.min(1, light.on);
  const tongue = (scale: number, colour: string): void =>
    blob(
      pen,
      [
        [x, y],
        [x - 4 * scale * high, y - 5 * scale * high],
        [x - 1.6 * scale, y - 10 * scale * high],
        [x + lean * scale, y - 16 * scale * high],
        [x + 2.4 * scale, y - 9 * scale * high],
        [x + 4 * scale * high, y - 5 * scale * high],
      ],
      colour,
    );
  tongue(1, look.thread ? '#E7A712' : INK);
  tongue(0.82, light.colour);
  tongue(0.42, PAPER);
}
