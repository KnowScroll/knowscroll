/**
 * The rocket as a solid (#983, round 2): the same ship as `ship-art.ts` (its body's outline turned about its length, the
 * orange nose and band, the porthole, the two fins and two more across them, the flame), turned, tilted and seen in
 * perspective, and lit by the hole's disc. Pure: a pose goes in, flat coloured polygons come out, back to front, for a
 * canvas to fill. It draws nothing itself and bends nothing; the pull's stretch is the canvas's own transform over it.
 *
 * Units are the art's board units, from the board's centre (x right, y down, nose up). The model is a body of revolution
 * about the long axis (`y`), so a roll turns the porthole round the body and the fins with it; a pitch tips the nose
 * toward the viewer (positive) or away (negative), which foreshortens the ship and, with the perspective, makes the near
 * end larger. Light comes from the hole: faces toward it glow warm, faces away stay a cold dark, and the body shines a
 * little where it turns to both.
 */
import { clamp, lerp } from '../../space/paint';
import { SHIP_BAND, SHIP_BOARD_CENTRE, SHIP_COLOURS, SHIP_FLAME_ROOT, SHIP_PATHS, SHIP_PORTHOLE } from '../ship-art';

/** How the ship is turned and lit. */
export interface SolidPose {
  /** Radians: positive tips the nose toward the viewer, negative away. */
  readonly pitch: number;
  /** Radians the ship has rolled about its long axis (0: the porthole faces the viewer). */
  readonly roll: number;
  /** The way to the hole in the ship's own frame (x right, y down, any length but not 0). */
  readonly light: { readonly x: number; readonly y: number };
  /** 0 to 1: how strongly the hole's light falls on it (0: only the cold ambient). */
  readonly lit: number;
  /** The flame's length as a share of its full length (0: none). */
  readonly flame: number;
}

/** One flat polygon: `points` are x, y pairs; `rim` is a hairline drawn round it, so neighbours leave no seam. */
export interface SolidFace {
  readonly points: readonly number[];
  readonly fill: string;
  readonly rim: string;
  readonly rimWidth: number;
}

/** Segments round the body, and the distance of the eye from the ship's middle, in board units (the ship is 39 long). */
const SEGMENTS = 14;
const EYE = 95;
/** The ship's colours as the cold ambient and the warm light of the hole's disc see them (`channel * tint`, per channel). */
const AMBIENT = [0.4, 0.37, 0.52] as const;
const WARM = [1.15, 0.86, 0.58] as const;

type Vec3 = readonly [number, number, number];

/** The body's right-hand outline: `(y, radius)` at the levels the colours change at, solved on the art's own curve. */
const LEVELS = [5, 8, 12, 16, 19, 24, 30, 34, 37, 40.2, 44] as const;

interface Cubic {
  readonly from: readonly [number, number];
  readonly a: readonly [number, number];
  readonly b: readonly [number, number];
  readonly to: readonly [number, number];
}

/** Reads the art's `M x y C ... ` (the body's first curve) so the outline is the art's, not a copy of its numbers. */
function firstCubic(path: string): Cubic {
  const numbers = (path.match(/-?\d+(?:\.\d+)?/g) ?? []).slice(0, 8).map(Number);
  const [x0, y0, x1, y1, x2, y2, x3, y3] = numbers as [number, number, number, number, number, number, number, number];
  return { from: [x0, y0], a: [x1, y1], b: [x2, y2], to: [x3, y3] };
}

function cubicAt(curve: Cubic, t: number): { x: number; y: number } {
  const u = 1 - t;
  const weight = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t];
  const points = [curve.from, curve.a, curve.b, curve.to];
  return {
    x: points.reduce((sum, point, index) => sum + point[0] * weight[index]!, 0),
    y: points.reduce((sum, point, index) => sum + point[1] * weight[index]!, 0),
  };
}

/** The radius of the body at board height `y`: the curve's x there, less the axis. The curve's y only increases. */
function radiusAt(curve: Cubic, y: number): number {
  let low = 0;
  let high = 1;
  for (let step = 0; step < 24; step += 1) {
    const middle = (low + high) / 2;
    if (cubicAt(curve, middle).y < y) low = middle;
    else high = middle;
  }
  return cubicAt(curve, (low + high) / 2).x - SHIP_BOARD_CENTRE.x;
}

/** The first fin of the art (`M L L Z`, the left one) as `(signed radius, y)`; four of it at the quarter turns are all four fins. */
function firstFin(): readonly (readonly [number, number])[] {
  const numbers = (SHIP_PATHS.fins.match(/-?\d+(?:\.\d+)?/g) ?? []).slice(0, 6).map(Number);
  const fin: [number, number][] = [];
  for (let at = 0; at < 6; at += 2) fin.push([numbers[at]! - SHIP_BOARD_CENTRE.x, numbers[at + 1]!]);
  return fin;
}

interface Quad {
  readonly corners: readonly [Vec3, Vec3, Vec3, Vec3];
  readonly colour: string;
  /** The facet's outward normal, before the pose. */
  readonly normal: Vec3;
}

interface Model {
  readonly body: readonly Quad[];
  readonly fin: readonly (readonly [number, number])[];
  readonly curve: Cubic;
}

let cached: Model | null = null;
function model(): Model {
  if (cached !== null) return cached;
  const curve = firstCubic(SHIP_PATHS.body);
  const radii = LEVELS.map((y) => radiusAt(curve, y));
  const colourOf = (y: number): string =>
    y < 19
      ? SHIP_COLOURS.nose
      : y >= SHIP_BAND.y && y < SHIP_BAND.y + SHIP_BAND.height
        ? SHIP_COLOURS.band
        : SHIP_COLOURS.body;
  const around = (radius: number, y: number, turn: number): Vec3 => [
    radius * Math.sin(turn),
    y - SHIP_BOARD_CENTRE.y,
    radius * Math.cos(turn),
  ];
  const body: Quad[] = [];
  for (let ring = 0; ring < LEVELS.length - 1; ring += 1) {
    const y0 = LEVELS[ring]!;
    const y1 = LEVELS[ring + 1]!;
    for (let segment = 0; segment < SEGMENTS; segment += 1) {
      const a = (segment / SEGMENTS) * Math.PI * 2;
      const b = ((segment + 1) / SEGMENTS) * Math.PI * 2;
      const middle = (a + b) / 2;
      // The facet leans outward by how fast the body widens, so the nose shades as a cone and the middle as a cylinder.
      const lean = (radii[ring + 1]! - radii[ring]!) / (y1 - y0);
      const length = Math.hypot(1, lean);
      body.push({
        corners: [
          around(radii[ring]!, y0, a),
          around(radii[ring]!, y0, b),
          around(radii[ring + 1]!, y1, b),
          around(radii[ring + 1]!, y1, a),
        ],
        colour: colourOf((y0 + y1) / 2),
        normal: [Math.sin(middle) / length, -lean / length, Math.cos(middle) / length],
      });
    }
  }
  cached = { body, fin: firstFin(), curve };
  return cached;
}

const hex = (value: number): string =>
  Math.round(clamp(value, 0, 255))
    .toString(16)
    .padStart(2, '0');
const channels = (colour: string): [number, number, number] => [
  parseInt(colour.slice(1, 3), 16),
  parseInt(colour.slice(3, 5), 16),
  parseInt(colour.slice(5, 7), 16),
];

/** A surface colour under the hole's light: ambient plus warm diffuse by `diffuse` (0 to 1), and a white shine by `shine`. */
function shaded(colour: string, diffuse: number, shine: number): string {
  const base = channels(colour);
  const out = base.map((value, at) => value * (AMBIENT[at]! + diffuse * WARM[at]!) + 255 * shine);
  return `#${out.map(hex).join('')}`;
}

/** A turn about the long axis, then a tip of the nose toward (+) or away from the viewer, then the eye's perspective. */
function turner(pose: SolidPose): {
  readonly place: (point: Vec3) => { x: number; y: number; z: number };
  readonly turn: (vector: Vec3) => Vec3;
} {
  const cr = Math.cos(pose.roll);
  const sr = Math.sin(pose.roll);
  const cp = Math.cos(pose.pitch);
  const sp = Math.sin(pose.pitch);
  const turn = ([x, y, z]: Vec3): Vec3 => {
    // About the long axis (y): x and z turn.
    const rx = x * cr + z * sr;
    const rz = -x * sr + z * cr;
    // About the cross axis (x): the nose (y negative) comes toward the viewer for a positive pitch.
    return [rx, y * cp + rz * sp, -y * sp + rz * cp];
  };
  return {
    turn,
    place: (point) => {
      const [x, y, z] = turn(point);
      const scale = EYE / Math.max(EYE * 0.2, EYE - z);
      return { x: x * scale, y: y * scale, z };
    },
  };
}

interface Drawn {
  readonly depth: number;
  readonly face: SolidFace;
}

/**
 * The ship's polygons for a pose, back to front. The body is a ring of facets (those turned away from the viewer are not
 * made), with the porthole on its surface, four fins and the flame behind; every colour is the art's, lit.
 */
export function shipSolid(pose: SolidPose): SolidFace[] {
  const { body, fin, curve } = model();
  const { place, turn } = turner(pose);
  const heading = Math.hypot(pose.light.x, pose.light.y) || 1;
  const light: Vec3 = [(pose.light.x / heading) * 0.8, (pose.light.y / heading) * 0.8, 0.45];
  const lightLength = Math.hypot(...light);
  const towards: Vec3 = [light[0] / lightLength, light[1] / lightLength, light[2] / lightLength];
  const half: Vec3 = (() => {
    // Half way between the light and the eye (0, 0, 1): where a shine is brightest.
    const x = towards[0];
    const y = towards[1];
    const z = towards[2] + 1;
    const length = Math.hypot(x, y, z);
    return [x / length, y / length, z / length];
  })();
  const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const lit = clamp(pose.lit);
  const drawn: Drawn[] = [];
  const hairline = 0.45;
  const push = (
    depth: number,
    points: readonly { x: number; y: number }[],
    fill: string,
    rimWidth = hairline,
  ): void => {
    drawn.push({ depth, face: { points: points.flatMap((point) => [point.x, point.y]), fill, rim: fill, rimWidth } });
  };

  // The flame, behind the tail: a cone, then a smaller brighter one in it. It glows by itself, so the light does not touch it.
  if (pose.flame > 0.02) {
    const root = SHIP_FLAME_ROOT.y - SHIP_BOARD_CENTRE.y;
    const cone = (radius: number, length: number, colour: string): void => {
      const ring: Vec3[] = [];
      for (let segment = 0; segment < SEGMENTS; segment += 1) {
        const a = (segment / SEGMENTS) * Math.PI * 2;
        ring.push([radius * Math.sin(a), root, radius * Math.cos(a)]);
      }
      const tip: Vec3 = [0, root + length * pose.flame, 0];
      const tipAt = place(tip);
      for (let segment = 0; segment < SEGMENTS; segment += 1) {
        const left = place(ring[segment]!);
        const right = place(ring[(segment + 1) % SEGMENTS]!);
        push((left.z + right.z + tipAt.z) / 3 - 0.2, [left, right, tipAt], colour, 0.3);
      }
    };
    const flame = SHIP_PATHS.flame.match(/-?\d+(?:\.\d+)?/g)!.map(Number);
    const inner = SHIP_PATHS.flame2.match(/-?\d+(?:\.\d+)?/g)!.map(Number);
    // A quadratic's tip is half way to its control point.
    cone((flame[4]! - flame[0]!) / 2, (flame[3]! - flame[1]!) / 2, SHIP_COLOURS.flame);
    cone((inner[4]! - inner[0]!) / 2, (inner[3]! - inner[1]!) / 2, SHIP_COLOURS.flame2);
  }

  // The fins: a flat fin at each quarter turn, lit on whichever face looks at the light.
  for (let quarter = 0; quarter < 4; quarter += 1) {
    const turnOf = (quarter * Math.PI) / 2;
    const placed = fin.map(([radius, y]) =>
      place([radius * Math.sin(turnOf), y - SHIP_BOARD_CENTRE.y, radius * Math.cos(turnOf)]),
    );
    const normal = turn([Math.cos(turnOf), 0, -Math.sin(turnOf)]);
    const diffuse = Math.abs(dot(normal, towards)) * lit;
    push(
      placed.reduce((sum, point) => sum + point.z, 0) / placed.length,
      placed,
      shaded(SHIP_COLOURS.fins, diffuse, 0),
    );
  }

  // The body: every facet that looks toward the viewer, lit by the hole.
  for (const quad of body) {
    const normal = turn(quad.normal);
    if (normal[2] < -0.12) continue;
    const corners = quad.corners.map(place);
    const diffuse = Math.max(0, dot(normal, towards)) * lit;
    const shine = quad.colour === SHIP_COLOURS.body ? 0.55 * lit * Math.pow(Math.max(0, dot(normal, half)), 18) : 0;
    push(corners.reduce((sum, corner) => sum + corner.z, 0) / 4, corners, shaded(quad.colour, diffuse, shine));
  }

  // The porthole: a disc laid on the body's side, facing the viewer at roll 0, seen only while it faces round enough.
  const hole = SHIP_PORTHOLE;
  const surface = radiusAt(curve, hole.y);
  const rim: { x: number; y: number; z: number }[] = [];
  for (let step = 0; step < 14; step += 1) {
    const angle = (step / 14) * Math.PI * 2;
    const turnOf = (hole.radius * Math.cos(angle)) / surface;
    rim.push(
      place([
        surface * 1.02 * Math.sin(turnOf),
        hole.y + hole.radius * Math.sin(angle) - SHIP_BOARD_CENTRE.y,
        surface * 1.02 * Math.cos(turnOf),
      ]),
    );
  }
  const facing = turn([0, 0, 1])[2];
  if (facing > 0.25) {
    const centre = place([0, hole.y - SHIP_BOARD_CENTRE.y, surface * 1.02]);
    const diffuse = Math.max(0, dot(turn([0, 0, 1]), towards)) * lit;
    drawn.push({
      depth: centre.z + 0.3,
      face: {
        points: rim.flatMap((point) => [point.x, point.y]),
        fill: shaded(SHIP_COLOURS.porthole, diffuse, 0.2 * lit * Math.pow(Math.max(0, dot(turn([0, 0, 1]), half)), 12)),
        rim: shaded(SHIP_COLOURS.portholeRim, diffuse * 0.5, 0),
        rimWidth: hole.rim * lerp(0.5, 1, facing),
      },
    });
  }

  drawn.sort((first, second) => first.depth - second.depth);
  return drawn.map((one) => one.face);
}
