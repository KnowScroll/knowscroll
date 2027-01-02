import { fitLetters } from '@knowscroll/scroll-model/stage';
import { blob, curve, dot, line, shape, type Spot } from '../pen/marks.js';
import type { Pen } from '../pen/pen.js';
import { GOLD, INK, YELLOW, YELLOW_LIGHT, YELLOW_RGB } from '../pen/tones.js';
import type { Look } from './look.js';

/**
 * What an object is cut from: the black block, or yellow when it is the one thread of the story. A drawing that takes its colours
 * from here reads both ways without knowing which it is.
 */
export interface Stuff {
  /** The solid of the thing. */
  readonly body: string;
  /** The thin cuts in it. */
  readonly cut: string;
  /** Quieter cuts and shadows. */
  readonly mid: string;
  /** The brightest mark: a glint, a rivet. */
  readonly light: string;
  readonly thread: boolean;
}

export function stuffOf({ thread, tones }: Look): Stuff {
  return thread
    ? { body: YELLOW, cut: INK, mid: GOLD, light: YELLOW_LIGHT, thread }
    : { body: tones.ink, cut: tones.cut, mid: tones.mid, light: tones.paper, thread };
}

const EDGE = 0.9;

/** A straight-sided piece. Yellow gets a black edge, or it would melt into a pale sky. */
export function piece(pen: Pen, spots: readonly Spot[], stuff: Stuff, wobble = 0.3): void {
  shape(pen, spots, stuff.body, wobble);
  if (stuff.thread) line(pen, [...spots, spots[0]!], INK, EDGE);
}

/** A round-sided piece. */
export function round(pen: Pen, spots: readonly Spot[], stuff: Stuff): void {
  blob(pen, spots, stuff.body);
  if (!stuff.thread) return;
  curve(pen, spots);
  pen.stroke(INK, EDGE);
}

export function disc(pen: Pen, x: number, y: number, radius: number, stuff: Stuff): void {
  dot(pen, x, y, radius, stuff.body);
  if (!stuff.thread) return;
  pen.beginPath();
  pen.arc(x, y, radius, 0, Math.PI * 2);
  pen.stroke(INK, EDGE);
}

/** A round line, open or closed: handles, cords, rims. */
export function cord(pen: Pen, spots: readonly Spot[], colour: string, width: number, closed = false): void {
  curve(pen, spots, closed);
  pen.stroke(colour, width);
}

/** Draws `draw` turned by `angle` about `x, y`, with 0,0 there. */
export function turned(pen: Pen, x: number, y: number, angle: number, draw: () => void): void {
  pen.save();
  pen.translate(x, y);
  pen.rotate(angle);
  draw();
  pen.restore();
}

/** Draws `draw` this faint; nothing at all when it would not be seen. */
export function faded(pen: Pen, alpha: number, draw: () => void): void {
  if (alpha <= 0.02) return;
  pen.save();
  pen.fade(Math.min(1, alpha));
  draw();
  pen.restore();
}

/** The soft light round the thread of a story. */
export function threadGlow(pen: Pen, { thread }: Stuff, x: number, y: number, radius: number, strength = 0.34): void {
  if (thread) pen.glow(x, y, radius, YELLOW_RGB, strength);
}

/** A word on an object, its letters shrunk until it fits `width`. */
export function lettered(
  pen: Pen,
  words: string,
  place: { readonly x: number; readonly y: number; readonly width: number; readonly most: number },
  colour: string,
): void {
  if (words === '') return;
  const size = fitLetters(words, place.width, place.most);
  pen.text(words, place.x, place.y, { size, colour, align: 'center', face: 'display' });
}
