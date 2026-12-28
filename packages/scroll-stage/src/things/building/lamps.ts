import { box, shape } from '../../pen/marks.js';
import { chance, clamp } from '../../pen/numbers.js';
import type { Pen, Rgb, SpriteBox } from '../../pen/pen.js';
import { CREAM, PAPER, YELLOW, YELLOW_LIGHT, YELLOW_RGB } from '../../pen/tones.js';
import type { Look } from '../look.js';

const CREAM_RGB: Rgb = [235, 216, 172];

/** The light of a building. Only the thread's light is yellow. */
export const lightOf = (look: Look): { readonly glass: string; readonly shine: string; readonly rgb: Rgb } =>
  look.thread
    ? { glass: YELLOW, shine: YELLOW_LIGHT, rgb: YELLOW_RGB }
    : { glass: CREAM, shine: PAPER, rgb: CREAM_RGB };

/** The air round a lit building. It is drawn before the walls, so that they stay black against it. */
export function halo(
  pen: Pen,
  look: Look,
  at: { readonly x: number; readonly y: number; readonly radius: number },
): void {
  const lit = look.is('lit');
  if (lit <= 0) return;
  const breathing = 1 + Math.sin(look.time * 1.9 + look.seed) * 0.05;
  pen.glow(at.x, at.y, at.radius, lightOf(look).rgb, (look.thread ? 0.46 : 0.22) * lit * breathing);
}

export interface Pane {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  /** A round top, as over a gate, or a pointed one, as in a church. */
  readonly head?: 'round' | 'pointed';
  /** No cross in it: a slit or a small round window. */
  readonly plain?: boolean;
}

function paneShape(pen: Pen, { x, y, width, height, head }: Pane, colour: string): void {
  if (head === undefined) {
    box(pen, x, y, width, height, colour, 0.2);
    return;
  }
  const spring = y + width * (head === 'pointed' ? 0.75 : 0.45);
  const shoulder = y + width * (head === 'pointed' ? 0.28 : 0.14);
  shape(
    pen,
    [
      [x, spring],
      [x + width * 0.18, shoulder],
      [x + width * 0.5, y],
      [x + width * 0.82, shoulder],
      [x + width, spring],
      [x + width, y + height],
      [x, y + height],
    ],
    colour,
    0.15,
    x + y,
  );
}

/** One window: dull glass, the light over it, and the wooden cross before both. */
function drawPane(pen: Pen, look: Look, pane: Pane, on: number): void {
  const { x, y, width, height, plain } = pane;
  const { glass, shine } = lightOf(look);
  paneShape(pen, pane, look.tones.mid);
  if (on > 0) {
    pen.save();
    pen.fade(on);
    paneShape(pen, pane, glass);
    box(pen, x + 0.4, y + (pane.head === undefined ? 0.4 : width * 0.55), width - 0.8, height * 0.2, shine, 0.1);
    pen.restore();
  }
  if (plain === true) return;
  const bar = Math.max(0.6, width * 0.09);
  box(pen, x + width / 2 - bar / 2, y, bar, height, look.tones.ink, 0);
  box(pen, x, y + height * 0.46, width, bar, look.tones.ink, 0);
}

/**
 * The windows of one building. While the lamps are being lit they come on one after another; once all are lit, or all dark, they
 * are kept as one sprite.
 */
export function windows(
  pen: Pen,
  look: Look,
  { name, area, panes }: { readonly name: string; readonly area: SpriteBox; readonly panes: readonly Pane[] },
): void {
  const lit = look.is('lit');
  const draw = (sheet: Pen): void =>
    panes.forEach((pane, index) => {
      const turn = chance(index * 7 + 1) * 0.7;
      drawPane(sheet, look, pane, clamp((lit * 1.7 - turn - 0.02) * 3));
    });
  if (lit > 0 && lit < 1) {
    draw(pen);
    return;
  }
  pen.sprite(`${name} panes ${lit} ${look.thread} ${look.tones.ink}`, area, look.detail, draw);
}
