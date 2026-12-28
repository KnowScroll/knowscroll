import { smoke } from '../../pen/marks.js';
import { clamp } from '../../pen/numbers.js';
import type { Pen } from '../../pen/pen.js';
import { CREAM, INK, WARM, YELLOW } from '../../pen/tones.js';
import type { DrawThing, Look } from '../look.js';
import { drawBasin, drawMound, drawPipe } from './mouths.js';
import { drawColumn, drawDrips, drawStreams } from './water.js';

/** Where the water leaves the ground, the basin or the pipe, and how it leans. */
const MOUTHS: Readonly<Record<string, { readonly y: number; readonly lean: number }>> = {
  geyser: { y: -24, lean: 0 },
  fountain: { y: -30, lean: 0 },
  'burst-pipe': { y: -12, lean: 12 },
};

function steam(pen: Pen, look: Look, y: number, amount: number): void {
  if (amount < 0.02) return;
  const plume = { x: 0, y, puffs: 9, size: 3 + amount * 6, rise: 30 + amount * 66, wind: 14, seed: look.seed };
  // A warm grey behind and a paler one before it, so that steam shows before a pale sky and a dark one.
  smoke(pen, plume, look.time, WARM[1], 0.55 + amount * 0.45);
  smoke(pen, { ...plume, size: plume.size * 0.7, seed: look.seed + 5 }, look.time, CREAM, amount);
}

/** Water that shoots out of the ground: a geyser from its cone, a fountain from its basin, or out of a burst pipe. */
export const waterJet: DrawThing = (pen, look) => {
  const kind = look.look === '' ? 'geyser' : look.look;
  const mouth = MOUTHS[kind] ?? MOUTHS.geyser!;
  // A fountain's jet stands lower than a geyser's, and what rises comes down again beside it.
  const spout = clamp(look.is('spouting')) * (kind === 'fountain' ? 0.72 : 1);
  const water = look.thread ? YELLOW : CREAM;
  const jet = { y: mouth.y, lean: mouth.lean, strength: spout, time: look.time, colour: water, edge: INK };
  if (kind === 'fountain') drawBasin(pen, look.tones, water, look.time);
  if (kind === 'burst-pipe') drawPipe(pen, look.tones, water);
  drawColumn(pen, jet);
  if (kind === 'geyser') drawMound(pen, look.tones, water);
  if (kind === 'fountain') drawStreams(pen, jet);
  if (kind === 'burst-pipe') drawDrips(pen, jet, 1 - spout);
  // A geyser at rest still breathes a little.
  const resting = kind === 'geyser' ? 0.3 * look.is('quiet') : 0;
  steam(pen, look, mouth.y - 3, resting + look.is('steaming'));
};
