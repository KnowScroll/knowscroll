/**
 * The shape of a galaxy, after the prototype (`Universe.dc.html`: `addGal`, `DEEPW.spiral`, `layout`'s `arm`; the map in
 * `universe74_galaxy_mock_map.md` sections 1.1 and 2.1). Pure and three-free: the same name always gives the same
 * galaxy, on every device, and where its stars sit is a function of their order alone, so a new star takes the next
 * place along an arm and nothing already placed moves.
 *
 * Everything here is on a flat unit disc: `x` and `z` across it (radius 1 is the galaxy's rim), `y` its thickness. The
 * caller tilts, turns and scales it.
 */
import { TAU, frac, seededRandom } from '../../space/paint';

/** The prototype's golden angle (`GA`) and golden ratio (`PHI`): the steps that spread stars round a disc evenly. */
const GOLDEN_ANGLE = (137.50776405 * Math.PI) / 180;
const GOLDEN_RATIO = 0.6180339887;

/** Points in a galaxy's spiral (the prototype's 3,600 for a galaxy in your universe). */
export const GALAXY_POINTS = 3600;
/** How fast a galaxy turns by itself, radians a second (one turn in about five minutes). None under reduced motion. */
export const GALAXY_TURN_RATE = 0.02;
/** How far a finger's drag turns a galaxy, radians per point (the prototype's `ph += dx * 0.006`). */
export const GALAXY_TURN_PER_POINT = 0.006;
/** The spiral's three colours: plain starlight, a warm sun, a little of the dust pink (`COLS`). */
export const SPIRAL_COLOURS = ['#FFFDF2', '#FFC98A', '#F3B4F0'] as const;
/** A star of a galaxy sits between these shares of its radius (a third to four fifths of the way out). */
export const STAR_RING = { inner: 0.3, outer: 0.86 } as const;

/** What a galaxy's name and its place among your galaxies decide. */
export interface GalaxyShape {
  /** 3, 4 or 5. */
  readonly arms: number;
  /** How far an arm winds from the middle to the rim, radians (3.4 to 5.3: about half a turn to most of one). */
  readonly wind: number;
  /** How far the disc is tipped from face on, radians (48 to 59 degrees: seen as an ellipse half to two thirds as tall). */
  readonly tilt: number;
  /** Where it starts turned, radians. */
  readonly phase: number;
}

/** The prototype's 32-bit FNV-1a of a string (`hash`). */
export function nameHash(text: string): number {
  let hash = 2166136261;
  for (const char of text) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619);
  return hash >>> 0;
}

/**
 * A galaxy's shape: its arms and their winding from its name, its tilt and starting turn from its place among the
 * person's galaxies (`index`, 0 for the first), as the prototype's `addGal` does.
 */
export function galaxyShape(name: string, index = 0): GalaxyShape {
  return {
    arms: 3 + (nameHash(name) % 3),
    wind: 3.4 + (nameHash(`${name}w`) % 20) / 10,
    tilt: ((48 + ((index * 37) % 12)) * Math.PI) / 180,
    phase: index * 1.3,
  };
}

/** A galaxy's points on the unit disc, made once. */
export interface SpiralPoints {
  /** `x, y, z` for each point. */
  readonly positions: Float32Array;
  /** Which of {@link SPIRAL_COLOURS} each point is. */
  readonly colours: Uint8Array;
  /** Each point's size, 0.55 to 2.05 (a size of 1 is a speck). */
  readonly sizes: Float32Array;
}

/**
 * The prototype's spiral (`DEEPW.spiral`): 14 in 100 points in a round bulge at the middle, 20 loose in the disc, the
 * rest strung along the arms, more scattered near the middle; the disc thins toward the rim. Seeded by the name.
 */
export function spiralPoints(name: string, shape: Pick<GalaxyShape, 'arms' | 'wind'>): SpiralPoints {
  const random = seededRandom(`g${name}`);
  const gauss = (): number => (random() + random() + random() + random() - 2) * 0.87;
  const positions = new Float32Array(GALAXY_POINTS * 3);
  const colours = new Uint8Array(GALAXY_POINTS);
  const sizes = new Float32Array(GALAXY_POINTS);
  for (let index = 0; index < GALAXY_POINTS; index += 1) {
    const u = random();
    const bulge = u < 0.14;
    const loose = !bulge && u < 0.34;
    const rho = bulge ? Math.abs(gauss()) * 0.11 : 0.05 + Math.pow(random(), 0.72) * 0.95;
    const angle =
      loose || bulge
        ? random() * TAU
        : ((index % shape.arms) * TAU) / shape.arms + rho * shape.wind + gauss() * (0.16 + 0.2 * (1 - rho));
    const thickness = gauss() * (bulge ? 0.07 : 0.022 * (1.25 - rho));
    const hue = random();
    colours[index] = bulge ? (hue < 0.5 ? 1 : 0) : hue < 0.56 ? 0 : hue < 0.8 ? 1 : 2;
    sizes[index] = 0.55 + random() * random() * 1.5;
    positions[index * 3] = rho * Math.cos(angle);
    positions[index * 3 + 1] = thickness;
    positions[index * 3 + 2] = rho * Math.sin(angle);
  }
  return { positions, colours, sizes };
}

/** Points in a galaxy's crowded middle: the stars the black hole's lens bends when you are close to it (round 2 of #983). */
export const CORE_POINTS = 1100;
/** The middle's spread: a gaussian, as a share of the galaxy's radius (the black hole is 0.006 of it). */
export const CORE_SPREAD = 0.02;

/**
 * The galaxy's crowded middle, made once: {@link CORE_POINTS} (1,100) stars in a round ball a few black-hole radii wide, warm and
 * plain starlight, a little larger than the spiral's. From far off it is the bright knot of a galaxy's heart; close to
 * the hole it is the field of stars its lens bends into arcs. Seeded by the name; the same sizes and colour indices as
 * {@link spiralPoints}, so the same drawing code takes it.
 */
export function corePoints(name: string): SpiralPoints {
  const random = seededRandom(`core${name}`);
  const gauss = (): number => (random() + random() + random() + random() - 2) * 0.87;
  const positions = new Float32Array(CORE_POINTS * 3);
  const colours = new Uint8Array(CORE_POINTS);
  const sizes = new Float32Array(CORE_POINTS);
  for (let index = 0; index < CORE_POINTS; index += 1) {
    // Not nearer the middle than the hole's rim (0.006), so none sits behind it for good.
    const direction = [gauss(), gauss() * 0.7, gauss()];
    const length = Math.hypot(...direction) || 1;
    const reach = Math.max(0.007, Math.min(0.09, Math.abs(gauss()) * CORE_SPREAD * 1.5 + Math.abs(gauss()) * 0.004));
    positions[index * 3] = (direction[0]! / length) * reach;
    positions[index * 3 + 1] = (direction[1]! / length) * reach;
    positions[index * 3 + 2] = (direction[2]! / length) * reach;
    const hue = random();
    colours[index] = hue < 0.5 ? 0 : hue < 0.9 ? 1 : 2;
    sizes[index] = 0.8 + random() * random() * 2;
  }
  return { positions, colours, sizes };
}

/** A point on the unit disc. */
export interface DiscPoint {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

/**
 * Where the `ordinal`-th star of a galaxy sits (0 for the first that formed), the prototype's `arm(k)`: the golden
 * angle round, and as far out as the nearest arm passes that angle within the star ring, nearest a radius the golden
 * ratio spreads. A function of the ordinal and the shape alone: append-only.
 */
export function starSlot(ordinal: number, shape: Pick<GalaxyShape, 'arms' | 'wind'>): DiscPoint {
  const theta = (((ordinal * GOLDEN_ANGLE + 0.6) % TAU) + TAU) % TAU;
  const want = 0.36 + 0.46 * frac(ordinal * GOLDEN_RATIO + 0.2);
  let rho = want;
  let best = Infinity;
  for (let arm = 0; arm < shape.arms; arm += 1)
    for (let lap = -1; lap <= 2; lap += 1) {
      const onArm = (theta - (arm * TAU) / shape.arms + lap * TAU) / shape.wind;
      if (onArm < STAR_RING.inner || onArm > STAR_RING.outer) continue;
      const miss = Math.abs(onArm - want);
      if (miss < best) {
        best = miss;
        rho = onArm;
      }
    }
  return { x: rho * Math.cos(theta), y: (frac(ordinal * 0.37) - 0.5) * 0.012, z: rho * Math.sin(theta) };
}
