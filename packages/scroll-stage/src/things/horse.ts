import { cuts } from '../pen/marks.js';
import type { Pen } from '../pen/pen.js';
import { INK, type Tones } from '../pen/tones.js';
import { drawBody, drawLeg, drawMane, drawModelling, drawTack, drawTail, type Gait, type Tack } from './horse-parts.js';
import type { DrawThing } from './look.js';

export type { Gait } from './horse-parts.js';

export interface Horse {
  readonly gait: Gait;
  readonly tones: Tones;
  readonly tack: Tack;
  /** The farther of a pair is a shade blacker, so that the two do not melt together. */
  readonly behind?: boolean;
}

/** How far the back of the horse is from where it stands, at this moment of the stride: what rides on it goes with it. */
export function horseLift({ phase, go, kind }: Gait): number {
  const gallop = kind === 'gallop';
  return Math.sin(phase * (gallop ? 1 : 2)) * (gallop ? 2.2 : 1.3) * go - (gallop ? go * 2.6 : 0);
}

/** A horse in side view with its hooves on 0, some 84 long and 63 high, facing right. */
export function drawHorse(pen: Pen, { gait, tones, tack, behind = false }: Horse): void {
  const { phase, go, kind } = gait;
  const gallop = kind === 'gallop';
  const sink = Math.sin(phase * (gallop ? 1 : 2)) * (gallop ? 2.2 : 1.3) * go;
  const nod = Math.sin(phase * (gallop ? 1 : 2) + 0.8) * 1.7 * go + gait.nod;
  const far = tones.ink === INK ? '#0A0906' : tones.mid;
  const near = behind ? far : tones.ink;
  const cut = behind ? tones.mid : tones.cut;
  // A trot moves legs in crossed pairs, a gallop moves the fore pair and then the hind pair.
  const pair = gallop ? 0.55 : Math.PI + 0.5;
  pen.save();
  pen.translate(0, horseLift(gait));
  if (gallop) {
    pen.translate(0, -28);
    pen.rotate(Math.sin(phase + 1.3) * 0.06 * go);
    pen.translate(0, 28);
  }
  drawLeg(pen, gait, { root: [12, -26], phase: phase + pair, front: true, colour: far }, sink);
  drawLeg(
    pen,
    gait,
    { root: [-15, -27], phase: phase + (gallop ? Math.PI + 0.55 : 0.5), front: false, colour: far },
    sink,
  );
  drawTail(pen, gait, near, cut);
  drawBody(pen, nod, near);
  drawMane(pen, gait, nod, near);
  drawModelling(pen, nod, cut);
  drawTack(pen, tack, nod, { ...tones, ink: near, cut });
  drawLeg(pen, gait, { root: [14, -25], phase, front: true, colour: near }, sink);
  drawLeg(pen, gait, { root: [-17, -27], phase: phase + Math.PI, front: false, colour: near }, sink);
  cuts(pen, cut, [[-18.4, -25, 7, 0.45, 1.85]]);
  pen.restore();
}

export const horse: DrawThing = (pen, look) => {
  const go = look.is('running');
  const gait: Gait = {
    kind: 'gallop',
    // Without travel it holds the longest moment of the stride, which anyone reads as running.
    phase: look.moving > 0 ? look.travelled * 0.11 : 1.25,
    go,
    nod: Math.sin(look.time * 0.9 + look.seed) * 1.1 * (1 - go),
  };
  drawHorse(pen, { gait, tones: look.tones, tack: 'bare' });
};
