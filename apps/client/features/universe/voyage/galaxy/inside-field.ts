/**
 * Inside a galaxy's black hole (#983; the prototype's `drawInside`, map section 3.4), as plain data. The galaxy is
 * wrapped round you: its heart straight overhead, its arms coming down the sky on every side, its 3,600 points where
 * the disc's points go on a sphere. One soft question stands for each star of the galaxy, round the horizon; the way
 * out is a bright window overhead. One finger looks round; nothing zooms, and nothing in there can be changed.
 *
 * Pure: nothing here draws or reads the screen. `projectField` fills arrays a canvas then paints, and the placed
 * questions are what the screen makes into buttons.
 */
import { smootherstep } from '../../animation/easing';
import type { Vec3 } from '../../space/camera-rig';
import { clamp, lerp, smooth, TAU } from '../../space/paint';

/**
 * The note on the inside. With questions it is exactly as the owner approved it (the prototype's mentions "the bright ones are
 * yours"; none exist yet). Where no question is written for the galaxy (a person's own galaxy, until the catalogue's questions
 * can be read, D-490) it makes no claim of any: it says only where you are and what to do.
 */
export const insideNote = (galaxyName: string, withQuestions = true): string =>
  withQuestions
    ? `Inside, there are only questions. One for each star of ${galaxyName}. Drag to look round; the way out is overhead.`
    : `Inside the black hole of ${galaxyName}. Drag to look round; the way out is overhead.`;

/** What the field is drawn for: the screen, and whether it is a desktop (the field's middle sits a little higher on a phone). */
export interface FieldView {
  readonly width: number;
  readonly height: number;
  readonly desktop: boolean;
}

/** The camera inside: the field of view is the short side's 0.62 (about 78 degrees across on a phone). */
export function fieldCamera(view: FieldView): { readonly cx: number; readonly cy: number; readonly focal: number } {
  return {
    cx: view.width / 2,
    cy: view.height * (view.desktop ? 0.5 : 0.46),
    focal: Math.min(view.width, view.height) * 0.62,
  };
}

/** Which way you look: round (yaw) and up (pitch), radians; `touched` once a finger or a key has moved it. */
export interface Look {
  readonly yaw: number;
  readonly pitch: number;
  readonly touched: boolean;
}

/** You come through looking a little to one side and well up, at the window you came in by. */
export const FIRST_LOOK: Look = { yaw: 0.5, pitch: 1.2, touched: false };
/** The look is a finger's drag, this many radians per point (about 0.36 degrees), and the pitch stays within about 71.6 degrees. */
export const LOOK_PER_POINT = 0.0062;
export const PITCH_LIMIT = 1.25;
/** A key press looks as far as a 20-point drag. */
const KEY_POINTS = 20;
/** Left alone, the field drifts round at this many radians a second. */
const DRIFT_RATE = 0.03;
/** The pitch comes down from the window to near the horizon between 0.5 and 3.5 seconds, until it is touched. */
const SETTLED_PITCH = 0.16;

export function lookByDrag(look: Look, dx: number, dy: number): Look {
  return {
    yaw: look.yaw - dx * LOOK_PER_POINT,
    pitch: clamp(look.pitch + dy * LOOK_PER_POINT, -PITCH_LIMIT, PITCH_LIMIT),
    touched: true,
  };
}

/**
 * The keys that look round: the arrow keys, or J and L (round) and I and K (up and down) for a hand on the home row.
 * Null for any other key.
 */
export function lookByKey(look: Look, key: string): Look | null {
  switch (key) {
    case 'ArrowLeft':
    case 'j':
    case 'J':
      return lookByDrag(look, KEY_POINTS, 0);
    case 'ArrowRight':
    case 'l':
    case 'L':
      return lookByDrag(look, -KEY_POINTS, 0);
    case 'ArrowUp':
    case 'i':
    case 'I':
      return lookByDrag(look, 0, KEY_POINTS);
    case 'ArrowDown':
    case 'k':
    case 'K':
      return lookByDrag(look, 0, -KEY_POINTS);
    default:
      return null;
  }
}

/** Where you are looking `seconds` after coming through (negative before): your look, the drift and the first easing down. */
export function lookAt(look: Look, seconds: number, motion: boolean): { readonly yaw: number; readonly pitch: number } {
  if (!motion) return { yaw: look.yaw, pitch: look.touched ? look.pitch : SETTLED_PITCH };
  return {
    yaw: look.yaw + DRIFT_RATE * Math.max(0, seconds),
    pitch: look.touched ? look.pitch : lerp(FIRST_LOOK.pitch, SETTLED_PITCH, smootherstep((seconds - 0.5) / 3)),
  };
}

/** How far the disc has wrapped round you, 0 to 1: it unfolds over the first 2.4 seconds. */
export const unfoldAt = (seconds: number, motion: boolean): number => (motion ? smootherstep(clamp(seconds / 2.4)) : 1);

/** A direction in front of you, seen: where on the screen, and how far in front (more than 0.1). */
export interface Seen {
  readonly x: number;
  readonly y: number;
  readonly depth: number;
}

/** Turns a direction (y up) to where you look and puts it on the screen; null if it is behind you. */
export function seen(
  direction: Vec3,
  look: { readonly yaw: number; readonly pitch: number },
  view: FieldView,
): Seen | null {
  const { cx, cy, focal } = fieldCamera(view);
  const cosYaw = Math.cos(look.yaw);
  const sinYaw = Math.sin(look.yaw);
  const cosPitch = Math.cos(look.pitch);
  const sinPitch = Math.sin(look.pitch);
  const across = direction[0] * cosYaw - direction[2] * sinYaw;
  const ahead = direction[0] * sinYaw + direction[2] * cosYaw;
  const up = direction[1] * cosPitch - ahead * sinPitch;
  const depth = direction[1] * sinPitch + ahead * cosPitch;
  return depth > 0.1 ? { x: cx + (across / depth) * focal, y: cy - (up / depth) * focal, depth } : null;
}

/** The point straight overhead: the way you came in, and the way out. */
export const OVERHEAD: Vec3 = [0, 1, 0];

/** A point of the disc on the sphere round you: the middle overhead, the rim about 150 degrees from it. */
export function wrapped(lx: number, ly: number, unfold: number): Vec3 {
  const angle = Math.atan2(ly, lx);
  const away = Math.hypot(lx, ly) * 2.62 * unfold;
  const sine = Math.sin(away);
  return [sine * Math.cos(angle), Math.cos(away), sine * Math.sin(angle)];
}

/** The galaxy's points on its disc, ready to wrap: a point's two disc coordinates, its size and its colour. */
export interface FieldCloud {
  readonly count: number;
  readonly lx: Float32Array;
  readonly ly: Float32Array;
  readonly size: Float32Array;
  readonly colour: Uint8Array;
  /** Which points carry a soft cloud behind them: every 24th of the plain starlight ones. */
  readonly clouds: readonly number[];
}

/** `positions` is `x, y, z` for each point on the unit disc, `y` its thickness (`spiralPoints`). */
export function fieldCloud(positions: Float32Array, sizes: Float32Array, colours: Uint8Array): FieldCloud {
  const count = sizes.length;
  const lx = new Float32Array(count);
  const ly = new Float32Array(count);
  const clouds: number[] = [];
  let plain = 0;
  for (let index = 0; index < count; index += 1) {
    lx[index] = positions[index * 3]!;
    ly[index] = positions[index * 3 + 2]!;
    if (colours[index] === 0) {
      if (plain % 24 === 0) clouds.push(index);
      plain += 1;
    }
  }
  return { count, lx, ly, size: sizes, colour: colours, clouds };
}

/** How bright the twinkling points are, in this many steps (a point's alpha is 0.5 plus or minus 0.4). */
export const TWINKLE_LEVELS = 4;

/** The points on the screen this frame: arrays reused from frame to frame, with `count` the number written. */
export interface ProjectedField {
  count: number;
  readonly x: Float32Array;
  readonly y: Float32Array;
  /** A point's side in points: 0.8 to 2.6. */
  readonly side: Float32Array;
  readonly colour: Uint8Array;
  /** 0 to {@link TWINKLE_LEVELS} minus 1: how bright, quantised so a canvas can draw each level in one go. */
  readonly level: Uint8Array;
}

export const projectedFieldFor = (cloud: FieldCloud): ProjectedField => ({
  count: 0,
  x: new Float32Array(cloud.count),
  y: new Float32Array(cloud.count),
  side: new Float32Array(cloud.count),
  colour: new Uint8Array(cloud.count),
  level: new Uint8Array(cloud.count),
});

/**
 * Wraps the cloud by `unfold`, looks at it from `look` and writes the points that are on the screen (to 2 points beyond
 * its edge) into `out`. Each twinkles between 0.1 and 0.9 at its own pace; none do when `time` is null (reduced motion).
 */
export function projectField(
  cloud: FieldCloud,
  unfold: number,
  look: { readonly yaw: number; readonly pitch: number },
  view: FieldView,
  time: number | null,
  out: ProjectedField,
): void {
  const { cx, cy, focal } = fieldCamera(view);
  const cosYaw = Math.cos(look.yaw);
  const sinYaw = Math.sin(look.yaw);
  const cosPitch = Math.cos(look.pitch);
  const sinPitch = Math.sin(look.pitch);
  let written = 0;
  for (let index = 0; index < cloud.count; index += 1) {
    const lx = cloud.lx[index]!;
    const ly = cloud.ly[index]!;
    const angle = Math.atan2(ly, lx);
    const away = Math.hypot(lx, ly) * 2.62 * unfold;
    const sine = Math.sin(away);
    const dx = sine * Math.cos(angle);
    const dy = Math.cos(away);
    const dz = sine * Math.sin(angle);
    const across = dx * cosYaw - dz * sinYaw;
    const ahead = dx * sinYaw + dz * cosYaw;
    const up = dy * cosPitch - ahead * sinPitch;
    const depth = dy * sinPitch + ahead * cosPitch;
    if (depth <= 0.1) continue;
    const x = cx + (across / depth) * focal;
    const y = cy - (up / depth) * focal;
    if (x < -2 || x > view.width + 2 || y < -2 || y > view.height + 2) continue;
    const alpha = 0.5 + 0.4 * Math.sin(index * 1.48 + (time ?? 0) * 1.3);
    out.x[written] = x;
    out.y[written] = y;
    out.side[written] = clamp((cloud.size[index]! * 1.5) / Math.sqrt(depth), 0.8, 2.6);
    out.colour[written] = cloud.colour[index]!;
    out.level[written] = Math.min(TWINKLE_LEVELS - 1, Math.floor(((alpha - 0.1) / 0.8) * TWINKLE_LEVELS));
    written += 1;
  }
  out.count = written;
}

/** A soft cloud behind some of the points: where, and how wide. */
export interface Cloud {
  readonly x: number;
  readonly y: number;
  readonly side: number;
}

/** The soft clouds that are on the screen: each 90 to 330 points wide, nearer ones larger. */
export function cloudsOf(
  cloud: FieldCloud,
  unfold: number,
  look: { readonly yaw: number; readonly pitch: number },
  view: FieldView,
): Cloud[] {
  const clouds: Cloud[] = [];
  for (const index of cloud.clouds) {
    const at = seen(wrapped(cloud.lx[index]!, cloud.ly[index]!, unfold), look, view);
    if (at === null) continue;
    const side = clamp(150 / at.depth, 90, 330);
    if (at.x < -side || at.x > view.width + side || at.y < -side || at.y > view.height + side) continue;
    clouds.push({ x: at.x, y: at.y, side });
  }
  return clouds;
}

/** One star of the galaxy, and the question written for it (null where none is written yet). */
export interface InsideStar {
  readonly id: string;
  readonly name: string;
  readonly question: string | null;
}

/** A question on the sky: the star it is for, its words, and where it stands on the sphere. */
export interface InsideQuestion {
  readonly id: string;
  /** The star's ordinal: where it formed in the galaxy. */
  readonly ordinal: number;
  readonly text: string;
  /** The star's name, written small under the question. */
  readonly star: string;
  readonly direction: Vec3;
}

/** Soft questions stand evenly round the horizon, alternately 17 and 34 degrees up. */
export function questionDirection(ordinal: number, count: number): Vec3 {
  const round = 0.5 + Math.PI / Math.max(1, count) + (ordinal * TAU) / Math.max(1, count);
  const up = 0.3 + 0.3 * (ordinal % 2);
  return [Math.sin(round) * Math.cos(up), Math.sin(up), Math.cos(round) * Math.cos(up)];
}

/**
 * The questions of a galaxy's stars, in the order the stars formed. A star with no question shows none, and the others
 * stay where they are: a place round the horizon is the star's own, so writing a question later moves nothing.
 */
export function insideQuestions(stars: readonly InsideStar[]): InsideQuestion[] {
  return stars.flatMap((star, ordinal) =>
    star.question === null
      ? []
      : [
          {
            id: star.id,
            ordinal,
            text: star.question,
            star: star.name,
            direction: questionDirection(ordinal, stars.length),
          },
        ],
  );
}

/** A question wrapped to lines of at most `perLine` letters, three at most (the last may run over), as the prototype does. */
export function wrapQuestion(text: string, perLine = 21, maxLines = 3): string[] {
  const lines = [''];
  for (const word of text.split(' ')) {
    const last = lines.length - 1;
    if (`${lines[last]} ${word}`.length > perLine && lines.length < maxLines) lines.push(word);
    else lines[last] = `${lines[last]} ${word}`.trim();
  }
  return lines;
}

/** A question as it stands on the screen this frame. */
export interface PlacedQuestion {
  readonly question: InsideQuestion;
  readonly x: number;
  readonly y: number;
  /** The ring's radius, points: 14 breathing by 2 (still under reduced motion). */
  readonly radius: number;
  readonly lines: readonly string[];
  /** Its words are written: they are dropped where they would fall outside the band the header and the buttons keep, or overlap another's. */
  readonly written: boolean;
  /** The size and the lines' spacing of the written words. */
  readonly textSize: number;
}

const TEXT_SIZE = 12;
const LINE_GAP = 3.5;
/** The words are kept this far under the header and over the bottom (phone; desktop: 64 and 46). */
const bandOf = (view: FieldView): { readonly top: number; readonly bottom: number } =>
  view.desktop ? { top: 64, bottom: view.height - 46 } : { top: 200, bottom: view.height - 150 };

/** How far a written question's block stands under its centre, points: the ring, then 7 points, then the lines and the star's name. */
export const writtenBlock = (placed: Pick<PlacedQuestion, 'radius' | 'lines'>): { top: number; height: number } => ({
  top: placed.radius + 7,
  height: placed.lines.length * (TEXT_SIZE + LINE_GAP) + 14,
});

/**
 * Where each question stands for this look. Those behind you or well off the screen are left out; the words of those
 * that fall outside the band, or over words already placed, are not written (their buttons stay).
 */
export function placeQuestions(
  questions: readonly InsideQuestion[],
  look: { readonly yaw: number; readonly pitch: number },
  view: FieldView,
  time: number | null,
): PlacedQuestion[] {
  const band = bandOf(view);
  const taken: { left: number; right: number; top: number; bottom: number }[] = [];
  const placed: PlacedQuestion[] = [];
  for (const question of questions) {
    const at = seen(question.direction, look, view);
    if (at === null || at.x < -70 || at.x > view.width + 70 || at.y < -70 || at.y > view.height + 70) continue;
    const radius = 14 + (time === null ? 0 : 2 * Math.sin(time * 1.6 + question.direction[0] * 9));
    const lines = wrapQuestion(question.text);
    const block = writtenBlock({ radius, lines });
    const half = Math.max(...lines.map((line) => line.length)) * TEXT_SIZE * 0.3 + 4;
    const box = {
      left: at.x - half,
      right: at.x + half,
      top: at.y + block.top - 2,
      bottom: at.y + block.top + block.height,
    };
    const fits = box.top >= band.top && box.bottom <= band.bottom;
    const clear = !taken.some(
      (other) => box.left < other.right && other.left < box.right && box.top < other.bottom && other.top < box.bottom,
    );
    const written = fits && clear;
    if (written) taken.push(box);
    placed.push({ question, x: at.x, y: at.y, radius, lines, written, textSize: TEXT_SIZE });
  }
  return placed;
}

/** The window overhead: where it is, how wide (it starts 5.5 times its size and shrinks as you watch it fall away) and how seen. */
export interface WayOut {
  readonly x: number;
  readonly y: number;
  readonly radius: number;
}

/** Null when you are looking too far down to see it. */
export function wayOutAt(
  look: { readonly yaw: number; readonly pitch: number },
  view: FieldView,
  seconds: number,
): WayOut | null {
  const at = seen(OVERHEAD, look, view);
  if (at === null) return null;
  const shrink = Math.pow(1 - clamp(seconds / 2.8), 2);
  return { x: at.x, y: at.y, radius: clamp(70 / at.depth, 40, 150) * (1 + 4.5 * shrink) };
}

/** How seen the questions and the window are: they come up as the disc unfolds past half, and go as the jet starts. */
export const insideVisibility = (unfold: number, jetSeconds: number | null): number =>
  smooth(0.5, 1, unfold) * (jetSeconds === null ? 1 : 1 - smooth(0, 0.5, jetSeconds));
