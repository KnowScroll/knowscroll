/**
 * How Talk moves (D-502; Round 4 board "Tokens", Motion). One list of moves for chats, threads and
 * rooms, so the same thing always moves the same way. The pieces that use it are in
 * `packages/ui/src/motion`; a screen never writes its own time or curve.
 *
 * Every move has one calm form for people who turn motion down: a 150 ms fade. Nothing travels,
 * grows or bounces then.
 */
import { easing, type CubicBezier } from './motion';

export interface TalkMove {
  readonly duration: number;
  readonly easing: CubicBezier;
}

const steady: CubicBezier = [0.4, 0, 0.2, 1];

export const talkMotion = {
  /** Messages, dots, reactions, chips and badges arriving. Goes a little past its size, then settles. */
  pop: { duration: 320, easing: [0.34, 1.56, 0.64, 1] },
  /** Sheets, screens, menus and banners arriving; the chat making room for a message. */
  slide: { duration: 400, easing: [0.2, 0.9, 0.25, 1] },
  /** Anything leaving. Never bounces. */
  exit: { duration: 250, easing: [0.4, 0, 1, 1] },
  /** Veils, labels, Sent and Seen. */
  fade: { duration: 200, easing: steady },
  /** Faces, worlds and reactions moving from one place to another, on an arc. See `travelDuration`. */
  travel: { duration: 520, easing: easing.easeOut },
  /** Every tap: down to `pressScale` and back. */
  press: { duration: 120, easing: steady },
} as const satisfies Record<string, TalkMove>;

export type TalkMoveName = keyof typeof talkMotion;

/** What every move becomes under reduced motion. */
export const talkReducedMove = { duration: 150, easing: steady } as const satisfies TalkMove;

/** Times that are not one move. */
export const talkTiming = {
  /** Between one row, reaction or world and the next. */
  stagger: 35,
  /** How long a finger rests on a message before its menu opens. */
  hold: 350,
  /** The yellow ring shows after this much of it: a tap and the start of a scroll are over by then. */
  holdRing: 60,
  /** The yellow light on a message opened from search: in, stay, out. */
  lightUp: { in: 200, hold: 1000, out: 400 },
} as const;

/** How small a control gets under a finger. A whole row shrinks less, because it is wide. */
export const pressScale = { control: 0.92, row: 0.97 } as const;

/** The move to make under the person's motion setting. `travels` is false when nothing may change place or size. */
export function talkMove(name: TalkMoveName, reducedMotion: boolean): TalkMove & { readonly travels: boolean } {
  return reducedMotion ? { ...talkReducedMove, travels: false } : { ...talkMotion[name], travels: true };
}

const shortTrip = { distance: 120, duration: 420 };
const longTrip = { distance: 640, duration: 620 };

/** The time for a face, a world or a reaction to cross `distance` px: 420 ms for a short trip, 620 ms for a long one. */
export function travelDuration(distance: number): number {
  const share = (distance - shortTrip.distance) / (longTrip.distance - shortTrip.distance);
  const held = Math.min(1, Math.max(0, share));
  return Math.round(shortTrip.duration + held * (longTrip.duration - shortTrip.duration));
}
