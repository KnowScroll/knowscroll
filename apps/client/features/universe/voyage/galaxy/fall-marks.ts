/**
 * What is drawn over the galaxy while you fall into its black hole (#983; the prototype's `drawFall` and `drawEdge`, map
 * section 3.3), as plain data: where each mark is, how strong, what colour. Pure: the canvas that paints them
 * (`fall-paint.ts`) draws what it is handed and decides nothing.
 *
 * Only the background bends in the new look, and bodies never do. So the spiralling matter, the rings of bent sky and
 * the smear of the frame are marks laid over the picture. The ship is the one body that is stretched, and only the ship:
 * in the pull it is stretched along the way in, squeezed across, reddened and darkened, with fainter copies behind it
 * (the prototype's, the owner's choice in round 2), turned and lit as a solid (`ship-solid.ts`).
 */
import { smootherstep } from '../../animation/easing';
import { clamp, frac, lerp, smooth } from '../../space/paint';
import type { FallMoment } from './fall-run';

/** Every byte as two hex digits. */
const HEX_PAIRS = Array.from({ length: 256 }, (_, value) => value.toString(16).padStart(2, '0'));
const GOLDEN_RATIO = 0.6180339887;
const GOLDEN_ANGLE = (137.50776405 * Math.PI) / 180;

/** A line of text the fall writes, and where: on the screen, or under the hole. */
export interface FallCaption {
  readonly id: string;
  readonly text: string;
  readonly alpha: number;
  readonly mono: boolean;
  readonly size: number;
  readonly place:
    | { readonly of: 'screen'; readonly heightShare: number; readonly px: number }
    | { readonly of: 'hole'; readonly holes: number; readonly px: number };
}

/** The captions at a moment: the flight in has two, the edge two, the pull one. Words as the prototype's, map section 3.3. */
export function fallCaptions(moment: FallMoment, galaxyName: string): FallCaption[] {
  const { q, seconds } = moment;
  const screen = (id: string, text: string, alpha: number, px: number): FallCaption => ({
    id,
    text,
    alpha,
    mono: true,
    size: 10.5,
    place: { of: 'screen', heightShare: 0.75, px },
  });
  const underHole = (id: string, text: string, alpha: number, px: number, mono: boolean): FallCaption => ({
    id,
    text,
    alpha,
    mono,
    size: mono ? 10.5 : 14,
    place: { of: 'hole', holes: 2.25, px },
  });
  const shown = (captions: readonly FallCaption[]): FallCaption[] => captions.filter((caption) => caption.alpha > 0.03);
  switch (moment.step) {
    case 'in':
      return shown([
        screen('time', 'Time slows for you.', Math.sin(Math.PI * smooth(0.18, 0.86, q)), 0),
        screen('faster', `Out there, ${galaxyName} turns faster.`, Math.sin(Math.PI * smooth(0.26, 0.86, q)), 17),
      ]);
    case 'edge':
      return shown([
        underHole('horizon', 'The event horizon', smooth(0.4, 0.9, seconds), 0, false),
        underHole('nothing', 'Nothing that crosses it comes back.', smooth(0.7, 1.2, seconds), 21, true),
      ]);
    case 'pull':
      return shown([underHole('wins', 'Gravity wins.', Math.sin(Math.PI * smooth(0.1, 0.9, q)), 0, true)]);
    case 'dive':
    case 'plunge':
    case 'inside':
    case 'jet':
    case 'out':
      return [];
  }
}

/**
 * What a screen reader is told of a step (the captions are a picture, hidden from it): the words of the step as one line, said
 * once when the step begins. The first moments of the first step say nothing, so a status region that was mounted empty has
 * its words set into it and they are announced (a live region that appears with its words in it is not read out).
 */
export function fallAnnouncement(moment: FallMoment, galaxyName: string): string {
  if (moment.seconds < 0.15 && (moment.step === 'in' || moment.step === 'edge')) return '';
  switch (moment.step) {
    case 'in':
      return `Time slows for you. Out there, ${galaxyName} turns faster.`;
    case 'edge':
      return 'The event horizon. Nothing that crosses it comes back.';
    case 'pull':
      return 'Gravity wins.';
    case 'dive':
    case 'plunge':
    case 'inside':
    case 'jet':
    case 'out':
      return '';
  }
}

/** The header's words during the fall (the prototype's `sync()`, map section 1.2): null once you are on your way out. */
export function fallWords(
  moment: FallMoment,
  galaxy: { readonly name: string; readonly question: string | null },
): { readonly title: string; readonly line: string; readonly back: string } | null {
  switch (moment.step) {
    case 'in':
      return { title: `The heart of ${galaxy.name}`, line: 'Falling toward it', back: galaxy.name };
    case 'edge':
    case 'pull':
    case 'dive':
    case 'plunge':
      return { title: `The heart of ${galaxy.name}`, line: 'At the event horizon', back: galaxy.name };
    case 'inside':
    case 'jet':
      return {
        // Where the catalogue gives the hole no question (a person's own galaxy, until it is readable), the title is the hole's own.
        title: galaxy.question ?? `The heart of ${galaxy.name}`,
        line: `Inside the black hole of ${galaxy.name} · drag to look round`,
        back: galaxy.name,
      };
    case 'out':
      return null;
  }
}

/** One arc of matter spiralling in, on the hole's disc (polar, in pixels and radians). */
export interface StreakArc {
  readonly radius: number;
  readonly from: number;
  readonly to: number;
  readonly alpha: number;
  readonly colour: string;
  readonly width: number;
  /** On the near half of the disc: drawn over the hole; the far half is drawn behind it. */
  readonly front: boolean;
}

export const STREAKS = 60;

/**
 * The sixty streaks of matter spiralling in over the flight in (`q` its progress, `time` the scene's, `holePx` the hole's
 * radius): ever faster and brighter, cream near the hole and warm further out. Drawn in the disc's plane (the caller's
 * squash and turn), so they go round the hole as the gas does.
 */
export function fallStreaks(q: number, time: number, holePx: number): StreakArc[] {
  const arcs: StreakArc[] = [];
  for (let index = 0; index < STREAKS; index += 1) {
    const p = frac(index * GOLDEN_RATIO - time * 0.2 * (1 + 2.5 * q) * (0.7 + 0.6 * frac(index * 0.37)));
    const angle = index * GOLDEN_ANGLE + (time * (0.9 + 3.2 * q)) / (0.5 + p * 2.2);
    const tail = (0.35 + 0.9 * q) / (0.6 + p);
    const alpha = Math.min(1, 0.2 + q) * (1 - p) * smooth(0, 0.08, p) * 0.9;
    if (alpha <= 0.01) continue;
    arcs.push({
      radius: holePx * (1.2 + 6 * p * p),
      from: angle - tail,
      to: angle,
      alpha,
      colour: p < 0.25 ? '#FFFDF2' : index % 2 === 1 ? '#FFC98A' : '#FF8A5C',
      width: Math.max(0.8, holePx * 0.035 * (1.4 - p)),
      front: Math.sin(angle - tail / 2) < 0,
    });
  }
  return arcs;
}

/** An arc of the sky behind the hole, bent into a ring of light: a circle round the hole. */
export interface RingArc {
  readonly radius: number;
  readonly from: number;
  readonly to: number;
  readonly alpha: number;
  readonly width: number;
}

/** Three arcs of bent sky round the hole, growing brighter over the flight in. */
export function fallRings(q: number, time: number, holePx: number): RingArc[] {
  return [0, 1, 2].map((k) => ({
    radius: holePx * (2.5 + 0.16 * k),
    from: time * 0.4 * (k + 1),
    to: time * 0.4 * (k + 1) + 1.7 + k,
    alpha: 0.5 * q * (1 - k * 0.25),
    width: 1.2 + holePx * 0.018,
  }));
}

/** The frame smeared toward the hole: copies of it, each scaled about the hole's centre, drawn faintly over it. */
export interface Smear {
  readonly scales: readonly number[];
  readonly alpha: number;
}

/** During the flight in the copies are 1.035, 1.08 and 1.14 times, in the dive 1.04, 1.1 and 1.18 times. None otherwise. */
export function fallSmear(moment: FallMoment): Smear | null {
  if (moment.step === 'in') {
    const alpha = 0.2 * moment.q * moment.q * (1 - smooth(0.8, 1, moment.q));
    return alpha > 0.005 ? { scales: [1.035, 1.08, 1.14], alpha } : null;
  }
  if (moment.step === 'dive') return moment.q > 0.005 ? { scales: [1.04, 1.1, 1.18], alpha: 0.24 * moment.q } : null;
  return null;
}

/** The red the edges of the screen go over the flight in: a faint red light in the middle and a dark red at the edges. */
export interface FallVignette {
  readonly glow: number;
  readonly dark: number;
}

export function fallVignette(q: number, time: number): FallVignette {
  const red = Math.sin(Math.PI * Math.pow(q, 0.8)) * 0.8 + 0.2 * q;
  const pulse = 1 + 0.18 * Math.sin(time * (4 + 10 * q));
  return { glow: 0.07 * red, dark: Math.min(0.8, 0.5 * red * pulse) };
}

/** How dark the dive has gone, 0 to 1: nothing for the first 0.4, black by the end. */
export const diveDark = (q: number): number => smooth(0.4, 1, q);

/** The black the plunge opens from, so it is the dive's own dark it comes out of: gone by 0.14 of the plunge. */
export const plungeFadeIn = (q: number): number => 1 - smooth(0, 0.14, q);

/** The ship at a moment of the edge or the pull, placed from the hole's centre. */
export interface ShipMark {
  /** From the hole's centre, pixels (y down). */
  readonly dx: number;
  readonly dy: number;
  /** The way its nose points, radians (0 up the screen, as the ship's art stands). */
  readonly heading: number;
  readonly size: number;
  /** 0 to 1: how much flame. */
  readonly flame: number;
  readonly alpha: number;
  /** Stretched along the way to the hole and squeezed across it (1 and 1: its own shape), and the direction of the way. */
  readonly stretch: number;
  readonly squeeze: number;
  readonly radial: number;
  /** How it is turned as a solid (`ship-solid.ts`): the nose tipped toward (+) or away from you, and rolled about its length, radians. */
  readonly pitch: number;
  readonly roll: number;
  /** How strongly the hole's light falls on it, 0 to 1. */
  readonly lit: number;
  /** 0 to 1: how far it has gone red and dark (0: its own colours). */
  readonly redden: number;
  /** The engine's glow behind it, as an offset from the hole's centre, a radius in pixels and an alpha; null in the pull. */
  readonly glow: { readonly dx: number; readonly dy: number; readonly radius: number; readonly alpha: number } | null;
}

/** The ship sits this many degrees round the hole (0.7 rad), and the ellipse it goes round is this much shorter than wide. */
const SHIP_ANGLE = 0.7;
const SHIP_SQUASH = 0.85;
/** The ship holds at 2.6 hole radii; it comes in from 6.5. */
const SHIP_HOLD = 2.6;
const SHIP_FAR = 6.5;
/** The ship is as large as the hole's rim is wide (a hole radius across the board), never under the prototype's 36 points. */
const SHIP_SIZE_MIN = 36;
const SHIP_SIZE_MAX = 96;
export const shipSize = (holePx: number): number => clamp(holePx * 0.95, SHIP_SIZE_MIN, SHIP_SIZE_MAX);

const onEllipse = (angle: number, radius: number): { dx: number; dy: number } => ({
  dx: Math.cos(angle) * radius,
  dy: Math.sin(angle) * radius * SHIP_SQUASH,
});

/**
 * The ship at the edge, `seconds` into it: it comes in from far to 2.6 hole radii over the first 0.9 s, then holds there,
 * its engine burning against the pull, and shakes harder as the pull nears.
 */
export function edgeShip(seconds: number, holePx: number, time: number): ShipMark {
  const approach = clamp(seconds / 0.9);
  const eased = 1 - Math.pow(1 - approach, 3);
  const at = onEllipse(SHIP_ANGLE, holePx * lerp(SHIP_FAR, SHIP_HOLD, eased));
  const shake = Math.sin(time * 37) * 1.5 * smooth(0.8, 2.2, seconds);
  const alpha = smooth(0, 0.3, seconds);
  const radial = Math.atan2(at.dy, at.dx);
  return {
    dx: at.dx + shake,
    dy: at.dy + shake * 0.6,
    heading: radial + Math.PI / 2,
    size: shipSize(holePx),
    flame: 0.75 + 0.25 * Math.sin(time * 23),
    alpha,
    stretch: 1,
    squeeze: 1,
    radial,
    // Holding against the pull it rocks, so its roundness shows: nose a little toward you, rolling slowly to and fro.
    pitch: 0.32 + 0.1 * Math.sin(time * 1.7),
    roll: 0.55 * Math.sin(time * 1.1) + 0.25,
    lit: 0.75,
    redden: 0,
    glow: {
      dx: at.dx + Math.cos(SHIP_ANGLE + Math.PI) * 16,
      dy: at.dy + Math.sin(SHIP_ANGLE + Math.PI) * 14,
      radius: 30,
      alpha: 0.5 * alpha,
    },
  };
}

/**
 * The ship in the pull, `q` of the way through it: dragged round and in, smaller as it goes and gone by the end. It is the
 * prototype's: stretched along the way in, squeezed across, reddened and darkened, with three fainter copies of it a little
 * behind. As a solid it tips its tail away from you into the dive (the near end grows, the whole shortens) and rolls over
 * faster as the pull wins, the hole's light on it growing as it nears. The last mark is the ship; the three before are
 * its copies, faintest first.
 */
export function pullShips(q: number, holePx: number, time: number): ShipMark[] {
  const marks: ShipMark[] = [];
  for (let behind = 3; behind >= 0; behind -= 1) {
    const along = clamp(q - behind * 0.045);
    const alpha = (behind > 0 ? 0.22 - behind * 0.05 : 1) * (1 - smooth(0.8, 1, along));
    if (alpha <= 0.01) continue;
    const at = onEllipse(SHIP_ANGLE + 5.4 * along * along, holePx * lerp(SHIP_HOLD, 0.62, Math.pow(along, 1.9)));
    const radial = Math.atan2(at.dy, at.dx);
    marks.push({
      dx: at.dx,
      dy: at.dy,
      heading: radial + Math.PI / 2,
      size: shipSize(holePx) * (1 - 0.3 * along),
      flame: Math.max(0, 0.8 - 1.6 * along) * (0.6 + 0.4 * Math.sin(time * 40)),
      alpha,
      stretch: 1 + 2.8 * along * along,
      squeeze: 1 - 0.5 * along,
      radial,
      pitch: 0.32 - 1.25 * Math.pow(along, 1.3),
      roll: 0.55 * Math.sin(time * 1.1) + 0.25 + 3.4 * along * along,
      lit: 0.75 + 0.25 * along,
      redden: along > 0.15 ? along : 0,
      glow: null,
    });
  }
  return marks;
}

/**
 * The ship's colours gone red and dark as the pull stretches it (the prototype's `sepia saturate hue-rotate brightness`
 * filter, which is not everywhere): a `#rrggbb` colour pulled toward a deep red by `redden`, and darkened by up to 45
 * in 100. Pure, so it is the same in every browser.
 */
export function reddened(hex: string, redden: number): string {
  if (redden <= 0) return hex;
  const red = parseInt(hex.slice(1, 3), 16);
  const green = parseInt(hex.slice(3, 5), 16);
  const blue = parseInt(hex.slice(5, 7), 16);
  const grey = (red + green + blue) / 3;
  const eased = smootherstep(redden);
  const dim = 1 - 0.45 * redden;
  const channel = (value: number, toward: number): string =>
    HEX_PAIRS[Math.round(clamp(lerp(value, toward, eased) * dim, 0, 255))]!;
  return `#${channel(red, lerp(grey, 255, 0.6))}${channel(green, lerp(grey, 70, 0.6))}${channel(blue, lerp(grey, 30, 0.6))}`;
}
