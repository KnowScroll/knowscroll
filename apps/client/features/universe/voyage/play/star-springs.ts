/**
 * The physics of playing with a star at a star stop: the sun can be dragged and a planet pulled on a rubber band, and
 * everything else follows on springs. Every number is a screen-aligned offset in layout points (x right, y down) from
 * where the body is drawn, and the functions are pure over immutable state: no clock, no framework, no globals.
 *
 * It moves nothing for good. The caller keeps a `StarPlay` only while something is held or still settling, and drops it
 * once `starPlayAtRest` says so; the next frame then draws every body where the layout built it.
 */

/** A screen-aligned offset in layout points. */
export interface PlayOffset {
  readonly x: number;
  readonly y: number;
}

/** A damped spring's stiffness `k` and damping ratio `z`. */
export interface SpringSpec {
  readonly k: number;
  readonly z: number;
}

/** The sun as drawn follows the hand on this spring; the prototype's (`Universe.dc.html`, rule K). */
export const SUN_SPRING: SpringSpec = { k: 70, z: 0.55 };
/** Stiffness of the innermost planet's follower; the prototype's. */
export const PLANET_STIFFNESS = 55;
/** How much softer each further planet's spring is, as `k = PLANET_STIFFNESS / (1 + falloff * index)`; the prototype's. */
export const PLANET_STIFFNESS_FALLOFF = 0.7;
/** Damping ratio of every planet follower, low so outer planets wobble; the prototype's. */
export const PLANET_DAMPING = 0.3;
/** The spring a let-go rubber band snaps back on; the prototype's. */
export const BAND_SPRING: SpringSpec = { k: 95, z: 0.2 };
/** A pull this long (pt) already gives half as much: the band resists harder the further it is pulled; the prototype's. */
export const BAND_GIVE_DISTANCE = 50;
/** Per second, a let-go sun's hand offset keeps this share of itself (`0.02 ** dt`); the prototype's glide, not its chip. */
export const HOME_RATE = 0.02;
/** A gliding hand offset shorter than this (pt) is exactly home; the prototype's. */
export const HOME_SNAP = 0.4;
/** A follower or band nearer than this (pt) to home counts as settled; the prototype's. */
export const REST_OFFSET = 0.05;
/** A follower or band slower than this (pt/s) counts as settled; the prototype's. */
export const REST_SPEED = 0.6;
/** The longest step (s) the springs take at once; longer frames are cut into pieces so they stay stable at low fps. */
export const SUB_STEP = 1 / 60;
/** The longest frame (s) that counts; a stall is clamped to it so the springs cannot blow up. */
export const MAX_DT = 0.1;

/** One body of a spring: where it is and how fast it moves. */
interface Spring {
  readonly x: number;
  readonly y: number;
  readonly vx: number;
  readonly vy: number;
}

type Held = { readonly kind: 'none' } | { readonly kind: 'sun' } | { readonly kind: 'planet'; readonly id: string };

/** The whole state of the play at one star. Opaque to callers: read it through the functions below. */
export interface StarPlay {
  readonly systemId: string;
  /** The planets in the order given at creation, innermost first. */
  readonly planetIds: readonly string[];
  readonly held: Held;
  /** How far the person has dragged the sun. */
  readonly hand: PlayOffset;
  /** The sun as drawn. */
  readonly sun: Spring;
  /** One follower of the hand per planet, in `planetIds` order. */
  readonly follow: readonly Spring[];
  /** The rubber bands, by planet id: the held one and any still snapping back. */
  readonly bands: ReadonlyMap<string, Spring>;
}

const HOME: PlayOffset = { x: 0, y: 0 };
const STILL: Spring = { x: 0, y: 0, vx: 0, vy: 0 };
const NOT_HELD: Held = { kind: 'none' };

const length = (p: PlayOffset): number => Math.hypot(p.x, p.y);
const isHome = (p: PlayOffset): boolean => p.x === 0 && p.y === 0;
const stuckTo = (p: PlayOffset): Spring => ({ x: p.x, y: p.y, vx: 0, vy: 0 });
const plus = (p: PlayOffset, dx: number, dy: number): PlayOffset => ({ x: p.x + dx, y: p.y + dy });

/** The stiffness of the follower of the planet at `index`: outer planets are softer, so they lag more. */
const planetStiffness = (index: number): number => PLANET_STIFFNESS / (1 + PLANET_STIFFNESS_FALLOFF * index);

/** One semi-implicit Euler step of a spring toward `target`: velocity first, then position from the new velocity. */
function springStep(body: Spring, target: PlayOffset, spec: SpringSpec, dt: number): Spring {
  const c = 2 * spec.z * Math.sqrt(spec.k);
  const vx = body.vx + (spec.k * (target.x - body.x) - c * body.vx) * dt;
  const vy = body.vy + (spec.k * (target.y - body.y) - c * body.vy) * dt;
  return { x: body.x + vx * dt, y: body.y + vy * dt, vx, vy };
}

const isSettled = (body: Spring): boolean => length(body) < REST_OFFSET && Math.hypot(body.vx, body.vy) < REST_SPEED;

/** A let-go hand offset glides home, and is exactly home once it is short enough that the eye cannot tell. */
function glideHome(hand: PlayOffset, dt: number): PlayOffset {
  if (isHome(hand)) return hand;
  const share = HOME_RATE ** dt;
  const next = { x: hand.x * share, y: hand.y * share };
  return length(next) < HOME_SNAP ? HOME : next;
}

/** The play at a star with the given planets (innermost first): nothing held, everything at home. */
export function createStarPlay(systemId: string, planetIds: readonly string[]): StarPlay {
  return {
    systemId,
    planetIds,
    held: NOT_HELD,
    hand: HOME,
    sun: STILL,
    follow: planetIds.map(() => STILL),
    bands: new Map(),
  };
}

/** What is held: the sun, a planet, or nothing. */
export function holding(play: StarPlay): 'sun' | 'planet' | null {
  return play.held.kind === 'none' ? null : play.held.kind;
}

/** Take hold of the sun. A planet that was held is let go: one thing is held at a time. */
export function grabSun(play: StarPlay): StarPlay {
  return play.held.kind === 'sun' ? play : { ...play, held: { kind: 'sun' } };
}

/** Drag the sun by `(dx, dy)`, one to one. Nothing happens unless the sun is held. */
export function moveSun(play: StarPlay, dx: number, dy: number): StarPlay {
  return play.held.kind === 'sun' ? { ...play, hand: plus(play.hand, dx, dy) } : play;
}

/** Let go of the sun: its hand offset glides home as time passes. */
export function letGoSun(play: StarPlay): StarPlay {
  return play.held.kind === 'sun' ? { ...play, held: NOT_HELD } : play;
}

/** Take hold of a planet, letting go of the sun if it was held. An id that was not given at creation is ignored. */
export function grabPlanet(play: StarPlay, planetId: string): StarPlay {
  if (!play.planetIds.includes(planetId)) return play;
  return play.held.kind === 'planet' && play.held.id === planetId
    ? play
    : { ...play, held: { kind: 'planet', id: planetId } };
}

/**
 * Pull the held planet by `(dx, dy)`. The band gives less the further it is already pulled, and a pull stops whatever
 * motion the band had. Nothing happens unless a planet is held.
 */
export function pullPlanet(play: StarPlay, dx: number, dy: number): StarPlay {
  if (play.held.kind !== 'planet') return play;
  const band = play.bands.get(play.held.id) ?? STILL;
  const give = 1 / (1 + length(band) / BAND_GIVE_DISTANCE);
  const bands = new Map(play.bands).set(play.held.id, stuckTo(plus(band, dx * give, dy * give)));
  return { ...play, bands };
}

/** Let go of the held planet: its band snaps back as time passes. */
export function letGoPlanet(play: StarPlay): StarPlay {
  return play.held.kind === 'planet' ? { ...play, held: NOT_HELD } : play;
}

/** Without springs, every body sits where its hand puts it: under a held hand, home once let go. */
function stepReduced(play: StarPlay): StarPlay {
  const hand = play.held.kind === 'sun' ? play.hand : HOME;
  const heldId = play.held.kind === 'planet' ? play.held.id : null;
  const kept = heldId === null ? undefined : play.bands.get(heldId);
  const bands = new Map<string, Spring>();
  if (heldId !== null && kept !== undefined) bands.set(heldId, kept);
  return { ...play, hand, sun: stuckTo(hand), follow: play.follow.map(() => stuckTo(hand)), bands };
}

/** The bands one step on: the held one stays in the hand, the rest snap back and are removed once they are gone. */
function stepBands(play: StarPlay, dt: number): ReadonlyMap<string, Spring> {
  if (play.bands.size === 0) return play.bands;
  const heldId = play.held.kind === 'planet' ? play.held.id : null;
  const next = new Map<string, Spring>();
  for (const [id, band] of play.bands) {
    if (id === heldId) {
      next.set(id, band);
      continue;
    }
    const moved = springStep(band, HOME, BAND_SPRING, dt);
    if (!isSettled(moved)) next.set(id, moved);
  }
  return next;
}

function stepOnce(play: StarPlay, dt: number): StarPlay {
  const hand = play.held.kind === 'sun' ? play.hand : glideHome(play.hand, dt);
  return {
    ...play,
    hand,
    sun: springStep(play.sun, hand, SUN_SPRING, dt),
    follow: play.follow.map((body, i) => springStep(body, hand, { k: planetStiffness(i), z: PLANET_DAMPING }, dt)),
    bands: stepBands(play, dt),
  };
}

/**
 * Advance by `dt` seconds. A long frame is cut into pieces of at most `SUB_STEP` so the springs stay stable at low
 * frame rates, and a stall is clamped to `MAX_DT`. With reduced motion there are no springs and `dt` does not matter,
 * so the caller can step with 0 after each input.
 */
export function stepStarPlay(play: StarPlay, dt: number, reducedMotion: boolean): StarPlay {
  if (reducedMotion) return stepReduced(play);
  const span = Number.isFinite(dt) ? Math.min(Math.max(dt, 0), MAX_DT) : 0;
  if (span === 0) return play;
  const pieces = Math.max(1, Math.ceil(span / SUB_STEP - 1e-9));
  let next = play;
  for (let i = 0; i < pieces; i += 1) next = stepOnce(next, span / pieces);
  return next;
}

/** What to draw: the sun's offset and each planet's (its follower plus its band). Planets at exactly 0 are left out. */
export function starPlayOffsets(play: StarPlay): {
  readonly sun: PlayOffset;
  readonly planets: ReadonlyMap<string, PlayOffset>;
} {
  const planets = new Map<string, PlayOffset>();
  play.planetIds.forEach((id, i) => {
    const follower = play.follow[i] ?? STILL;
    const band = play.bands.get(id) ?? STILL;
    const x = follower.x + band.x;
    const y = follower.y + band.y;
    if (x !== 0 || y !== 0) planets.set(id, { x, y });
  });
  return { sun: { x: play.sun.x, y: play.sun.y }, planets };
}

/** Nothing is held, the hand is home and every follower and band has settled, so the caller can drop the state. */
export function starPlayAtRest(play: StarPlay): boolean {
  if (play.held.kind !== 'none' || !isHome(play.hand)) return false;
  return isSettled(play.sun) && play.follow.every(isSettled) && [...play.bands.values()].every(isSettled);
}
