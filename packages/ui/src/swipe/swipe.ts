import type { Lead, Move, Way, Ways } from './ways';

/**
 * One swipe, from the finger going down to the finger lifting: numbers in, a decision out. It knows nothing of React, the DOM or
 * Android, so every rule is tested without a browser. All distances are in pixels, all times in milliseconds.
 */

/** A finger that moves less than this has not moved. */
export const SLOP = 10;
/** Each side of the screen belongs to the phone's own Back gesture. */
export const SCREEN_EDGE = 24;
/** Sideways is only what is clearly sideways: this many times as far across as down. A thumb that reads goes a little askew. */
const SIDEWAYS = 1.5;
/** A finger that let go after this share of the screen meant it. */
const ENOUGH = 0.2;
/** So did a quick one: this fast over the last moment, after at least this distance. */
const FLICK = { speed: 0.32, distance: 14, moment: 110 } as const;
/** Slower than this the finger rests, and the distance alone decides. */
const RESTING = 0.12;
/** The most a soft edge gives. */
const SOFT = 170;
/** What was left of the last slide fades under the new finger at this rate, so that quick flicks never fight it. */
const FADE_PER_MS = 0.016;
/** The least a finger moves before a page may be told to stay still. */
const LEANING = 3;

export interface Offset {
  readonly x: number;
  readonly y: number;
}
export const NOWHERE: Offset = { x: 0, y: 0 };

export interface Size {
  readonly width: number;
  readonly height: number;
}

export interface Finger extends Offset {
  readonly at: number;
}

/** The ends of the page the finger went down on. Something that does not scroll is at both. */
export interface PageEnds {
  readonly top: boolean;
  readonly end: boolean;
}

export interface SwipeStart {
  /** Where on the screen, not in the picture: the edges are the phone's. */
  readonly finger: Finger;
  readonly screenWidth: number;
  /** The size of what moves. */
  readonly size: Size;
  readonly ends: PageEnds;
  /** Something under the finger scrolls sideways by itself: a wide table, a line of code. */
  readonly scrollsSideways: boolean;
}

/** Where the picture stood when the finger took it: away from its place while the last slide was still settling. */
export interface Caught {
  readonly offset: Offset;
  readonly at: number;
}

type Axis = 'x' | 'y';

interface Going {
  readonly start: SwipeStart;
  /** Where the finger has been in the last moment, the newest last. */
  readonly trail: readonly Finger[];
}

/**
 * `waiting`: it may still be a tap. `following`: the direction is locked and the picture is under the finger. `over`: the page, the
 * browser or a second finger has it, and nothing this finger does counts any more.
 */
export type Swipe =
  | ({ readonly step: 'waiting' } & Going)
  | ({ readonly step: 'following'; readonly axis: Axis; readonly from: number } & Going)
  | { readonly step: 'over' };

export const OVER: Swipe = { step: 'over' };

export function beginSwipe(start: SwipeStart): Swipe {
  const { finger, screenWidth } = start;
  if (finger.x < SCREEN_EDGE || finger.x > screenWidth - SCREEN_EDGE) return OVER;
  return { step: 'waiting', start, trail: [finger] };
}

const wayAlong = (axis: Axis, distance: number): Way =>
  axis === 'x' ? (distance < 0 ? 'left' : 'right') : distance < 0 ? 'up' : 'down';

/** Whether the page leaves this direction to the swipe: up past its end, down past its top. */
function isLeft(way: Way, ends: PageEnds): boolean {
  if (way === 'up') return ends.end;
  return way === 'down' ? ends.top : true;
}

function locked(start: SwipeStart, trail: readonly Finger[], finger: Finger): Swipe {
  const across = finger.x - start.finger.x;
  const down = finger.y - start.finger.y;
  if (Math.hypot(across, down) < SLOP) return { step: 'waiting', start, trail };
  const axis: Axis = Math.abs(across) >= SIDEWAYS * Math.abs(down) ? 'x' : 'y';
  if (axis === 'x' && start.scrollsSideways) return OVER;
  if (axis === 'y' && !isLeft(wayAlong(axis, down), start.ends)) return OVER;
  // The distance counts from where the finger had moved at all, so the picture does not jump when it starts to follow.
  const along = axis === 'x' ? across : down;
  const from = start.finger[axis] + Math.sign(along) * Math.min(SLOP, Math.abs(along));
  return { step: 'following', axis, from, start, trail };
}

export function moveSwipe(swipe: Swipe, finger: Finger): Swipe {
  if (swipe.step === 'over') return swipe;
  const recent = swipe.trail.filter(({ at }) => finger.at - at < FLICK.moment);
  const trail = [...recent, finger];
  return swipe.step === 'waiting' ? locked(swipe.start, trail, finger) : { ...swipe, trail };
}

/**
 * Whether the browser must leave this finger alone. It asks at the first small move, before the direction is locked, because a
 * page that has begun to scroll cannot be stopped. A finger leaning past an end the page stands at takes nothing from reading.
 */
export function holdsPage(swipe: Swipe): boolean {
  if (swipe.step === 'over') return false;
  if (swipe.step === 'following') return true;
  const finger = swipe.trail.at(-1) ?? swipe.start.finger;
  const across = finger.x - swipe.start.finger.x;
  const down = finger.y - swipe.start.finger.y;
  if (Math.abs(down) < LEANING || Math.abs(down) < Math.abs(across)) return false;
  return isLeft(wayAlong('y', down), swipe.start.ends);
}

/** How far a soft edge gives way when it is pulled this far. */
const softly = (distance: number): number =>
  Math.sign(distance) * SOFT * (1 - 1 / ((Math.abs(distance) * 0.6) / SOFT + 1));

export interface Following {
  readonly way: Way;
  readonly lead: Lead;
  /** Where the picture is drawn. */
  readonly offset: Offset;
  /** How much of the needed distance is done, from 0 to 1. */
  readonly share: number;
}

function travelled(swipe: Extract<Swipe, { step: 'following' }>): { readonly way: Way; readonly distance: number } {
  const { axis, from, start } = swipe;
  const distance = (swipe.trail.at(-1) ?? start.finger)[axis] - from;
  // Before it has moved on from where it locked, the way is the one it locked in.
  const way = wayAlong(axis, distance === 0 ? from - start.finger[axis] : distance);
  return { way, distance: isLeft(way, start.ends) ? distance : 0 };
}

const lengthAlong = (axis: Axis, { width, height }: Size): number => (axis === 'x' ? width : height);

function leftOver(caught: Caught | undefined, now: number): Offset {
  if (caught === undefined) return NOWHERE;
  const share = Math.exp(-Math.max(0, now - caught.at) * FADE_PER_MS);
  return { x: caught.offset.x * share, y: caught.offset.y * share };
}

/** Where the picture stands under the finger, or nothing while the finger has not chosen a direction. */
export function followingOf(swipe: Swipe, ways: Ways, caught?: Caught): Following | undefined {
  if (swipe.step !== 'following') return undefined;
  const { axis, start, trail } = swipe;
  const { way, distance } = travelled(swipe);
  const lead = ways[way];
  const along = lead.move === undefined ? softly(distance) : distance;
  const left = leftOver(caught, trail.at(-1)?.at ?? start.finger.at);
  return {
    way,
    lead,
    offset: axis === 'x' ? { x: left.x + along, y: left.y } : { x: left.x, y: left.y + along },
    share: Math.min(1, Math.abs(distance) / (ENOUGH * lengthAlong(axis, start.size))),
  };
}

/** What a lifted finger asked for. `nothing`: a tap, or a finger the page or the browser had. */
export type Release =
  | { readonly kind: 'go'; readonly way: Way; readonly move: Move }
  | { readonly kind: 'edge'; readonly way: Way; readonly word: string }
  | { readonly kind: 'stay' }
  | { readonly kind: 'nothing' };

export function endSwipe(swipe: Swipe, finger: Finger, ways: Ways): Release {
  const last = moveSwipe(swipe, finger);
  if (last.step !== 'following') return { kind: 'nothing' };
  const { axis, start, trail } = last;
  const { way, distance } = travelled(last);
  const since = trail[0] ?? finger;
  const speed = (finger[axis] - since[axis]) / Math.max(8, finger.at - since.at);
  const goesOn = speed * distance > 0;
  const far = Math.abs(distance) > ENOUGH * lengthAlong(axis, start.size);
  const quick = Math.abs(speed) > FLICK.speed && Math.abs(distance) > FLICK.distance;
  // Far enough, but on its way back when it let go: the person changed their mind.
  const meant = (goesOn && (far || quick)) || (far && Math.abs(speed) < RESTING);
  if (!meant) return { kind: 'stay' };
  const { move, word } = ways[way];
  return move === undefined ? { kind: 'edge', way, word } : { kind: 'go', way, move };
}

/** Where the picture is once it has left the screen that way. */
export function outOf(way: Way, { width, height }: Size): Offset {
  switch (way) {
    case 'up':
      return { x: 0, y: -height };
    case 'down':
      return { x: 0, y: height };
    case 'left':
      return { x: -width, y: 0 };
    case 'right':
      return { x: width, y: 0 };
  }
}
