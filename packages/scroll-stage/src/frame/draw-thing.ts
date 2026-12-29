import type { PlacedThing, ThingName } from '@knowscroll/scroll-model/stage';
import type { Pen } from '../pen/pen.js';
import { DARK_TONES, YELLOW_RGB } from '../pen/tones.js';
import { drawDrawing } from '../things/drawn.js';
import { THING_ART } from '../things/index.js';
import type { DrawThing, Look } from '../things/look.js';
import type { MoreArt } from '../things/more.js';
import { isMoreThing } from '../things/more-names.js';
import type { FrameView } from './view.js';

/** Stage units a rolling thing covers in a second. */
export const ROLLING_SPEED = 52;

function lookOf(thing: PlacedThing, { time }: FrameView, year: number | undefined): Look {
  const { state } = thing;
  return {
    time,
    year,
    is: (name) => (state.from === name ? 1 - state.share : 0) + (state.to === name ? state.share : 0),
    look: thing.look,
    count: thing.count,
    sign: thing.sign,
    thread: thing.thread,
    moving: thing.moving,
    travelled: (thing.travelled + (thing.rolling ? time * ROLLING_SPEED : 0)) / thing.scale,
    detail: thing.scale,
    tones: DARK_TONES,
    seed: thing.seed,
  };
}

const isSeen = ({ alpha }: PlacedThing): boolean => alpha > 0.01;

function artOf(name: ThingName, more: MoreArt | null): DrawThing {
  if (!isMoreThing(name)) return THING_ART[name];
  if (more === null) throw new Error(`the drawing of a ${name} is not loaded`);
  return more[name];
}

/** Whether the drawing of this thing is here, or the thing cannot be seen now. */
export const canDrawThing = (thing: PlacedThing, more: MoreArt | null): boolean =>
  more !== null || !isSeen(thing) || thing.draw.kind !== 'library' || !isMoreThing(thing.draw.name);

/** Puts one thing in its place and draws it. */
export function drawThing(pen: Pen, thing: PlacedThing, view: FrameView, year: number | undefined): void {
  if (!isSeen(thing)) return;
  pen.save();
  pen.fade(thing.alpha);
  pen.translate(thing.x, thing.y);
  pen.scale(thing.flipped ? -thing.scale : thing.scale, thing.scale);
  if (thing.draw.kind === 'library') {
    artOf(thing.draw.name, view.more)(pen, lookOf(thing, view, year));
  } else {
    const { drawing } = thing.draw;
    if (thing.thread) pen.glow(0, -drawing.height / 2, drawing.height * 0.9, YELLOW_RGB, 0.32);
    drawDrawing(pen, drawing, thing.scale);
  }
  pen.restore();
}
