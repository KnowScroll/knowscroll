/**
 * Paints the fall and the inside on a 2D canvas (#983): the prototype's own drawing code, with every number and every
 * choice made by the pure modules (`fall-marks.ts`, `inside-field.ts`, `fall-shader.ts`). Web only: it needs
 * `CanvasRenderingContext2D` and `Path2D`. It holds no state but two pictures made once (`makeInsideAssets`).
 *
 * The plunge and the jet are not here: they are the crossing's fragment shader (`fall-shader.ts`), on a canvas of its
 * own. Here are what goes over and under it: the matter spiralling in, the ship, the field of questions, the glow of
 * the jet and the dark and the flash.
 */
import { galaxyHaze, HAZE_REACH, HAZE_SIZE } from './galaxy-haze';
import { SPIRAL_COLOURS, type SpiralPoints } from './galaxy-shape';
import type { GalaxyShape } from './galaxy-shape';
import { fallRings, fallSmear, fallStreaks, fallVignette, reddened, type ShipMark, type StreakArc } from './fall-marks';
import type { FallMoment } from './fall-run';
import { shipSolid, type SolidFace } from './ship-solid';
import {
  fieldCamera,
  TWINKLE_LEVELS,
  type Cloud,
  type FieldView,
  type PlacedQuestion,
  type ProjectedField,
  type WayOut,
} from './inside-field';

const FULL_TURN = Math.PI * 2;

/** The black hole on the screen: its centre, its radius and how its disc is turned (`GalaxyDrawn`). */
export interface HolePaint {
  readonly x: number;
  readonly y: number;
  readonly radius: number;
  readonly axisX: number;
  readonly axisY: number;
  readonly axisLength: number;
}

interface Stop {
  readonly at: number;
  readonly colour: string;
}

function glow(ctx: CanvasRenderingContext2D, x: number, y: number, radius: number, stops: readonly Stop[]): void {
  const gradient = ctx.createRadialGradient(x, y, 0, x, y, radius);
  for (const stop of stops) gradient.addColorStop(stop.at, stop.colour);
  ctx.fillStyle = gradient;
  ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
}

/** A flat dark over the whole screen: the dive's, and the plunge's first moments. */
export function paintDark(ctx: CanvasRenderingContext2D, width: number, height: number, alpha: number): void {
  if (alpha <= 0.002) return;
  ctx.fillStyle = `rgba(2,0,5,${alpha})`;
  ctx.fillRect(0, 0, width, height);
}

/** The jet's white glow, over the shader (and alone where there is none): `halo` is its blue edge. */
export function paintJetGlow(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  glowSpec: { readonly radius: number; readonly alpha: number; readonly halo: number },
): void {
  glow(ctx, x, y, glowSpec.radius, [
    { at: 0, colour: `rgba(255,255,255,${glowSpec.alpha})` },
    { at: 0.5, colour: `rgba(190,220,255,${glowSpec.halo})` },
    { at: 1, colour: 'rgba(150,190,255,0)' },
  ]);
}

/** The flat stand-in for the plunge: a dark fill with a ring of light round the middle, closing to a point. */
export function paintFlatPlunge(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  centre: { readonly x: number; readonly y: number },
  ring: { readonly ringShare: number; readonly ringAlpha: number },
): void {
  ctx.fillStyle = '#020005';
  ctx.fillRect(0, 0, width, height);
  const radius = Math.hypot(width, height) * 0.6 * ring.ringShare;
  if (radius < 1) return;
  glow(ctx, centre.x, centre.y, radius, [
    { at: 0.5, colour: 'rgba(255,120,60,0)' },
    { at: 0.8, colour: `rgba(255,120,60,${ring.ringAlpha})` },
    { at: 1, colour: 'rgba(120,60,255,0)' },
  ]);
}

/**
 * Whether the galaxy's canvas still holds its picture. The smear copies the canvas, which is only possible when its host
 * kept the drawing buffer (`preserveDrawingBuffer`, set by `GalaxyStage`): a canvas that did not reads as nothing at
 * all (every byte 0), and copying it would draw a blank. So a few pixels of it are read first, on a small 2D canvas.
 * The answer is kept per source (asked again after 200 ms while it is "no", after 2 s while it is "yes"), because
 * reading a GPU canvas back is not free. Where it cannot be asked (no 2D canvas), the smear goes ahead.
 */
const PROBE_SIDE = 4;
let probe: CanvasRenderingContext2D | null | undefined;
const probed = new WeakMap<object, { readonly atMs: number; readonly holds: boolean }>();
export function holdsPicture(source: CanvasImageSource, nowMs: number): boolean {
  const known = probed.get(source);
  if (known !== undefined && nowMs - known.atMs < (known.holds ? 2000 : 200)) return known.holds;
  if (probe === undefined) {
    const canvas = document.createElement('canvas');
    canvas.width = PROBE_SIDE;
    canvas.height = PROBE_SIDE;
    probe = canvas.getContext('2d', { willReadFrequently: true });
  }
  if (probe === null) return true;
  probe.clearRect(0, 0, PROBE_SIDE, PROBE_SIDE);
  probe.drawImage(source, 0, 0, PROBE_SIDE, PROBE_SIDE);
  const { data } = probe.getImageData(0, 0, PROBE_SIDE, PROBE_SIDE);
  let holds = false;
  for (let at = 0; at < data.length && !holds; at += 1) holds = data[at] !== 0;
  probed.set(source, { atMs: nowMs, holds });
  return holds;
}

/** Copies of what is under (the galaxy's own canvas), each larger about the hole's centre and faint: the frame smeared toward it. */
function paintSmear(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  hole: HolePaint,
  source: CanvasImageSource,
  smear: { readonly scales: readonly number[]; readonly alpha: number },
): void {
  ctx.globalAlpha = smear.alpha;
  for (const scale of smear.scales)
    ctx.drawImage(source, hole.x * (1 - scale), hole.y * (1 - scale), width * scale, height * scale);
  ctx.globalAlpha = 1;
}

/** Moves the canvas's drawing onto the hole's disc: its centre, its turn and its squash, so arcs go round it as the gas does. */
function onDisc(ctx: CanvasRenderingContext2D, hole: HolePaint): void {
  const squash = Math.max(0.06, Math.sqrt(Math.max(0, 1 - hole.axisLength * hole.axisLength)));
  ctx.translate(hole.x, hole.y);
  // The disc's wide axis is across its own axis; its narrow one is along it, squashed.
  ctx.transform(-hole.axisY, hole.axisX, hole.axisX * squash, hole.axisY * squash, 0, 0);
}

function paintStreaks(
  ctx: CanvasRenderingContext2D,
  hole: HolePaint,
  arcs: readonly StreakArc[],
  front: boolean,
): void {
  ctx.save();
  onDisc(ctx, hole);
  ctx.lineCap = 'round';
  ctx.globalCompositeOperation = 'lighter';
  for (const arc of arcs) {
    if (arc.front !== front) continue;
    ctx.globalAlpha = arc.alpha;
    ctx.strokeStyle = arc.colour;
    ctx.lineWidth = arc.width;
    ctx.beginPath();
    ctx.arc(0, 0, arc.radius, arc.from, arc.to);
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * Draws the solid's polygons at `(x, y)` on `ctx`: the pull's stretch along the way to the hole (this canvas's own
 * transform, over the solid), then the ship's heading and size. Reddening is each face's colour pulled toward dark red.
 */
function drawFaces(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  mark: ShipMark,
  faces: readonly SolidFace[],
): void {
  ctx.save();
  ctx.translate(x, y);
  if (mark.stretch !== 1 || mark.squeeze !== 1) {
    // Stretched along the way to the hole, squeezed across it: the ship only; nothing else is bent.
    ctx.rotate(mark.radial);
    ctx.scale(mark.stretch, mark.squeeze);
    ctx.rotate(-mark.radial);
  }
  ctx.rotate(mark.heading);
  ctx.scale(mark.size / 60, mark.size / 60);
  ctx.lineJoin = 'round';
  for (const face of faces) {
    ctx.beginPath();
    ctx.moveTo(face.points[0]!, face.points[1]!);
    for (let at = 2; at < face.points.length; at += 2) ctx.lineTo(face.points[at]!, face.points[at + 1]!);
    ctx.closePath();
    const fill = reddened(face.fill, mark.redden);
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.lineWidth = face.rimWidth;
    // Most faces' rim is their own colour: reddened once.
    ctx.strokeStyle = face.rim === face.fill ? fill : reddened(face.rim, mark.redden);
    ctx.stroke();
  }
  ctx.restore();
}

/** A canvas a faint ship is drawn whole on and then laid over the picture, so its overlapping faces do not show through each other. */
let scratch: HTMLCanvasElement | null = null;

/**
 * The ship, as a solid (`ship-solid.ts`): turned, tipped and lit by the hole, `size` points across its board, its flame
 * breathing. A faint ship (the pull's copies) is drawn whole at full strength on a scratch canvas, then laid over at its
 * own strength: faces drawn translucent one by one would show their seams and the faces behind them.
 */
function paintShip(ctx: CanvasRenderingContext2D, hole: HolePaint, mark: ShipMark, time: number): void {
  // The way to the hole, from the ship, in the ship's own frame (the canvas turns it by its heading).
  const toX = -mark.dx;
  const toY = -mark.dy;
  const cos = Math.cos(mark.heading);
  const sin = Math.sin(mark.heading);
  const faces = shipSolid({
    pitch: mark.pitch,
    roll: mark.roll,
    light: { x: toX * cos + toY * sin, y: -toX * sin + toY * cos },
    lit: mark.lit,
    flame: mark.flame > 0.02 ? 0.4 + mark.flame * (0.9 + 0.2 * Math.sin(time * 40)) : 0,
  });
  const x = hole.x + mark.dx;
  const y = hole.y + mark.dy;
  if (mark.alpha >= 0.98) {
    drawFaces(ctx, x, y, mark, faces);
    return;
  }
  // The stretched ship is at most about 2.5 times its size long, and its flame a little more.
  const side = Math.ceil(mark.size * 5);
  scratch ??= document.createElement('canvas');
  if (scratch.width < side || scratch.height < side) {
    scratch.width = side;
    scratch.height = side;
  }
  const inner = scratch.getContext('2d');
  if (inner === null) return;
  inner.clearRect(0, 0, scratch.width, scratch.height);
  drawFaces(inner, side / 2, side / 2, mark, faces);
  ctx.globalAlpha = mark.alpha;
  ctx.drawImage(scratch, 0, 0, side, side, x - side / 2, y - side / 2, side, side);
  ctx.globalAlpha = 1;
}

/** What the marks over the galaxy are drawn from, for the steps from the flight in to the dive. */
export interface FallPaint {
  readonly width: number;
  readonly height: number;
  readonly moment: FallMoment;
  /** Scene time, seconds. */
  readonly time: number;
  readonly hole: HolePaint;
  readonly ships: readonly ShipMark[];
  /** The galaxy's own canvas, to smear; null where it cannot be read. It must keep its drawing buffer, or the smear skips itself. */
  readonly smearFrom: CanvasImageSource | null;
  readonly smear: boolean;
}

/**
 * The marks over the galaxy: in the flight in, matter spiralling round the hole (the far half behind it, the near half
 * over it), three arcs of bent sky, the frame smeared toward it and the screen's edges going red; at the edge and the
 * pull, the ship; in the dive, the smear. (The words are the screen's own text, not drawn here.)
 */
export function paintFall(ctx: CanvasRenderingContext2D, input: FallPaint): void {
  const { width, height, moment, hole, time } = input;
  ctx.clearRect(0, 0, width, height);
  const smear =
    input.smear && input.smearFrom !== null && holdsPicture(input.smearFrom, performance.now())
      ? fallSmear(moment)
      : null;
  if (smear !== null && input.smearFrom !== null) paintSmear(ctx, width, height, hole, input.smearFrom, smear);
  if (moment.step === 'in') {
    const arcs = fallStreaks(moment.q, time, hole.radius);
    paintStreaks(ctx, hole, arcs, false);
    ctx.fillStyle = '#000';
    ctx.beginPath();
    ctx.arc(hole.x, hole.y, hole.radius, 0, FULL_TURN);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,244,214,0.95)';
    ctx.lineWidth = Math.max(1, hole.radius * 0.06);
    ctx.beginPath();
    ctx.arc(hole.x, hole.y, hole.radius * 1.04, 0, FULL_TURN);
    ctx.stroke();
    paintStreaks(ctx, hole, arcs, true);
    ctx.strokeStyle = '#FFFDF2';
    ctx.lineCap = 'round';
    for (const ring of fallRings(moment.q, time, hole.radius)) {
      ctx.globalAlpha = ring.alpha;
      ctx.lineWidth = ring.width;
      ctx.beginPath();
      ctx.arc(hole.x, hole.y, ring.radius, ring.from, ring.to);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    const red = fallVignette(moment.q, time);
    const gradient = ctx.createRadialGradient(
      hole.x,
      hole.y,
      Math.min(width, height * 0.62) * 0.2,
      hole.x,
      hole.y,
      Math.hypot(width, height) * 0.6,
    );
    gradient.addColorStop(0, `rgba(255,60,20,${red.glow})`);
    gradient.addColorStop(1, `rgba(120,8,0,${red.dark})`);
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, width, height);
  }
  for (const ship of input.ships) {
    if (ship.glow !== null) {
      ctx.globalCompositeOperation = 'lighter';
      glow(ctx, hole.x + ship.glow.dx, hole.y + ship.glow.dy, ship.glow.radius, [
        { at: 0, colour: `rgba(255,170,80,${ship.glow.alpha})` },
        { at: 1, colour: 'rgba(255,120,40,0)' },
      ]);
      ctx.globalCompositeOperation = 'source-over';
    }
    paintShip(ctx, hole, ship, time);
  }
}

/** The two pictures the inside needs, made once for a galaxy: a soft cloud, and the galaxy as seen from inside, for the window. */
export interface InsideAssets {
  readonly cloud: HTMLCanvasElement;
  readonly window: HTMLCanvasElement;
}

function newCanvas(size: number): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx === null) throw new Error('A 2D canvas could not be made.');
  return { canvas, ctx };
}

/**
 * The cloud (violet, as a galaxy's own glow) and the window's picture: the galaxy's glow (`galaxyHaze`, turned from
 * premultiplied to plain alpha for a canvas) with every third point on it, as the prototype's sprite.
 */
export function makeInsideAssets(shape: Pick<GalaxyShape, 'arms' | 'wind'>, spiral: SpiralPoints): InsideAssets {
  const cloud = newCanvas(128);
  glow(cloud.ctx, 64, 64, 64, [
    { at: 0, colour: 'rgba(200,168,255,0.9)' },
    { at: 0.5, colour: 'rgba(120,90,230,0.35)' },
    { at: 1, colour: 'rgba(59,43,208,0)' },
  ]);
  const view = newCanvas(HAZE_SIZE);
  const haze = galaxyHaze(shape);
  const pixels = new Uint8ClampedArray(haze.data.length);
  for (let at = 0; at < haze.data.length; at += 4) {
    const alpha = haze.data[at + 3]!;
    for (let channel = 0; channel < 3; channel += 1)
      pixels[at + channel] = alpha === 0 ? 0 : Math.round((haze.data[at + channel]! * 255) / alpha);
    pixels[at + 3] = alpha;
  }
  view.ctx.putImageData(new ImageData(pixels, HAZE_SIZE, HAZE_SIZE), 0, 0);
  const unit = HAZE_SIZE / 2 / HAZE_REACH;
  view.ctx.globalAlpha = 0.85;
  for (let index = 0; index < spiral.sizes.length; index += 3) {
    view.ctx.fillStyle = SPIRAL_COLOURS[spiral.colours[index]!]!;
    view.ctx.beginPath();
    view.ctx.arc(
      HAZE_SIZE / 2 + spiral.positions[index * 3]! * unit,
      HAZE_SIZE / 2 - spiral.positions[index * 3 + 2]! * unit,
      Math.max(0.5, (spiral.sizes[index]! * HAZE_SIZE) / 420),
      0,
      FULL_TURN,
    );
    view.ctx.fill();
  }
  return { cloud: cloud.canvas, window: view.canvas };
}

/** What the inside is drawn from. */
export interface InsidePaint {
  readonly view: FieldView;
  readonly field: ProjectedField;
  readonly clouds: readonly Cloud[];
  readonly questions: readonly PlacedQuestion[];
  readonly wayOut: WayOut | null;
  /** Where the overhead light is: the point straight up, or high above the screen if you look down. */
  readonly overhead: { readonly x: number; readonly y: number };
  /** 0 to 1: how seen the questions and the window are. */
  readonly visibility: number;
  /** Scene time for the window's turn; null under reduced motion. */
  readonly time: number | null;
}

const TWINKLE_ALPHA = Array.from(
  { length: TWINKLE_LEVELS },
  (_, level) => 0.1 + (0.8 * (level + 0.5)) / TWINKLE_LEVELS,
);

/** The field inside: the dark, the light from overhead, the points, the clouds, the questions' marks and the way out. */
export function paintInside(ctx: CanvasRenderingContext2D, input: InsidePaint, assets: InsideAssets): void {
  const { width, height } = input.view;
  ctx.fillStyle = '#030108';
  ctx.fillRect(0, 0, width, height);
  glow(ctx, input.overhead.x, input.overhead.y, height * 1.1, [
    { at: 0, colour: 'rgba(255,214,160,0.34)' },
    { at: 0.35, colour: 'rgba(190,120,255,0.12)' },
    { at: 1, colour: 'rgba(60,20,120,0)' },
  ]);
  // The points: one path for each colour and brightness, so a few thousand squares cost a dozen fills.
  const { field } = input;
  for (let colour = 0; colour < SPIRAL_COLOURS.length; colour += 1)
    for (let level = 0; level < TWINKLE_LEVELS; level += 1) {
      ctx.beginPath();
      for (let index = 0; index < field.count; index += 1) {
        if (field.colour[index] !== colour || field.level[index] !== level) continue;
        const side = field.side[index]!;
        ctx.rect(field.x[index]! - side / 2, field.y[index]! - side / 2, side, side);
      }
      ctx.globalAlpha = TWINKLE_ALPHA[level]!;
      ctx.fillStyle = SPIRAL_COLOURS[colour]!;
      ctx.fill();
    }
  ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha = 0.085;
  for (const cloud of input.clouds)
    ctx.drawImage(assets.cloud, cloud.x - cloud.side / 2, cloud.y - cloud.side / 2, cloud.side, cloud.side);
  ctx.globalCompositeOperation = 'source-over';
  ctx.globalAlpha = 1;
  for (const placed of input.questions) {
    ctx.globalAlpha = input.visibility * 0.8;
    glow(ctx, placed.x, placed.y, placed.radius * 2.4, [
      { at: 0, colour: 'rgba(200,170,255,0.5)' },
      { at: 1, colour: 'rgba(150,120,255,0)' },
    ]);
    ctx.strokeStyle = '#FFFDF2';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(placed.x, placed.y, placed.radius, 0, FULL_TURN);
    ctx.stroke();
    ctx.fillStyle = '#FFFDF2';
    ctx.font = '800 14px "Bricolage Grotesque", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('?', placed.x, placed.y + 1);
  }
  ctx.globalAlpha = 1;
  const way = input.wayOut;
  if (way !== null) {
    ctx.save();
    ctx.globalAlpha = input.visibility;
    glow(ctx, way.x, way.y, way.radius * 2.4, [
      { at: 0.2, colour: 'rgba(255,236,200,0.5)' },
      { at: 1, colour: 'rgba(255,190,120,0)' },
    ]);
    ctx.beginPath();
    ctx.arc(way.x, way.y, way.radius, 0, FULL_TURN);
    ctx.clip();
    ctx.fillStyle = '#0A0612';
    ctx.fill();
    ctx.translate(way.x, way.y);
    ctx.rotate(input.time === null ? 0 : input.time * 0.9);
    ctx.drawImage(assets.window, -way.radius * 1.3, -way.radius * 1.3, way.radius * 2.6, way.radius * 2.6);
    ctx.restore();
    ctx.globalAlpha = input.visibility;
    ctx.strokeStyle = 'rgba(255,244,214,0.9)';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(way.x, way.y, way.radius, 0, FULL_TURN);
    ctx.stroke();
    ctx.globalAlpha = 1;
  }
  if (!input.view.desktop) {
    // A dark at the top and the bottom of a phone, under the header and the buttons.
    const top = ctx.createLinearGradient(0, 0, 0, 200);
    top.addColorStop(0, 'rgba(3,1,8,0.72)');
    top.addColorStop(1, 'rgba(3,1,8,0)');
    ctx.fillStyle = top;
    ctx.fillRect(0, 0, width, 200);
    const bottom = ctx.createLinearGradient(0, height - 200, 0, height);
    bottom.addColorStop(0, 'rgba(3,1,8,0)');
    bottom.addColorStop(1, 'rgba(3,1,8,0.7)');
    ctx.fillStyle = bottom;
    ctx.fillRect(0, height - 200, width, 200);
  }
}

/** The point the overhead light is centred on: straight up, or well above the screen when you look down. */
export function overheadLight(
  at: { readonly x: number; readonly y: number } | null,
  view: FieldView,
): { readonly x: number; readonly y: number } {
  const camera = fieldCamera(view);
  return at ?? { x: camera.cx, y: camera.cy - camera.focal * 3 };
}
