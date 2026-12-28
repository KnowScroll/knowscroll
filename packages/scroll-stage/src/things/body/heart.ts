import type { Pen } from '../../pen/pen.js';
import { YELLOW_RGB } from '../../pen/tones.js';
import type { DrawThing, Look } from '../look.js';
import { heartOf } from './heart-plate.js';

/** The squeeze of a beat: a quick double knock and a long rest. `rate` is beats in a second. */
function knock(time: number, rate: number): number {
  const phase = (((time * rate + 0.08) % 1) + 1) % 1;
  const bump = (at: number, wide: number): number => Math.max(0, 1 - ((phase - at) / wide) ** 2);
  return bump(0.1, 0.1) + bump(0.32, 0.12) * 0.55;
}

/** Curved strokes beside it that say it is knocking. */
function throb(pen: Pen, strength: number, reach: number, { tones }: Look): void {
  if (strength < 0.02) return;
  pen.save();
  pen.fade(Math.min(1, strength));
  for (const side of [-1, 1] as const) {
    for (const out of [0, 7]) {
      pen.beginPath();
      pen.arc(
        side < 0 ? 4 : -4,
        -44,
        46 + out + reach,
        side < 0 ? Math.PI - 0.4 : -0.4,
        side < 0 ? Math.PI + 0.4 : 0.4,
      );
      pen.stroke(tones.ink, out === 0 ? 2 : 1.2);
    }
  }
  pen.restore();
}

/** A heart as an anatomist draws it: beating, beating slowly, or still. */
export const heart: DrawThing = (pen, look) => {
  const still = look.is('still');
  const slow = look.is('slow');
  const fast = Math.max(0, 1 - still - slow);
  const beat = knock(look.time, 1.25) * fast + knock(look.time, 0.5) * slow;
  if (look.thread) pen.glow(0, -50, 68, YELLOW_RGB, 0.6 + beat * 0.3);
  // A quick heart is marked by two strokes to each side, a slow one by the faint ghost of them.
  throb(pen, fast * (0.75 + beat * 0.25) + slow * 0.4, beat * 4, look);
  pen.save();
  pen.translate(0, -48);
  pen.scale(1 + beat * 0.055, 1 - beat * 0.035);
  pen.translate(0, 48);
  heartOf(pen, look, still);
  pen.restore();
};
