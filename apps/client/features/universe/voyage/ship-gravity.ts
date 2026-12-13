/**
 * How the places on screen pull the ship. A star pulls harder and from farther than a planet, a planet more than the
 * small things the ship can only be dropped on (a region, a room's station), and every pull fades with distance, so a
 * ship dragged past a body curves toward it and one let go near it is drawn in. The prototype had one pull for
 * everything (a bend of 0.45 within 64 points of the finger, `Universe.dc.html` line 1904); the owner asked for a pull
 * that is felt "as we move around" planets, stars and galaxies, so bodies reach farther, and that law is
 * kept for the rest.
 *
 * The pull is a transform, not a simulation: it bends where the ship is going (the spring's goal), by a share of the
 * way toward each body that depends only on distances this frame. The shares never add up to the whole way, so the
 * finger always wins. Pure, three-free and allocation-light: the controller calls it every frame.
 */

/** How one place pulls the ship, in layout points. */
export interface Pull {
  /** Beyond this distance from the finger the place does not pull. */
  readonly reach: number;
  /** The share of the way toward the place the ship's goal bends when the finger is on it (0..1). */
  readonly bend: number;
  /**
   * How the bend fades with the finger's distance `d`, as `u = d / reach`: `even` is `1 - u`, the prototype's; `well`
   * is `(1 - u²)²`, which holds near the body and is still felt far out, and enters from nothing with no jolt.
   */
  readonly shape: 'even' | 'well';
  /** A ship let go nearer than this goes to the place. */
  readonly capture: number;
  /** A ship let go nearer than this, but not within `capture`, is drawn in and then goes (0: never). */
  readonly fall: number;
  /** A ship being drawn in has reached the body when it is this near: the body's edge on screen and a little more. */
  readonly core: number;
  /** The body's own radius on screen (0 for a place that is not a body): a finger on its disc is on it. */
  readonly size: number;
}

/** Something on screen the ship could go to. */
export interface PullingPlace {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly pull: Pull;
}

/**
 * The prototype's one pull, kept for places that are not bodies: the bend `0.45 * (1 - d / 64)` while held (line 1904)
 * and the catch within 70 points on letting go (line 2075). A room is opened by dropping the ship on it, so it must
 * never draw the ship in by itself.
 */
export const PLACE_PULL: Pull = { reach: 64, bend: 0.45, shape: 'even', capture: 70, fall: 0, core: 0, size: 0 };

/**
 * The kinds of place that are bodies: they pull with their size. A galaxy is a system (a star of the map that outgrew one
 * star) and pulls as one. A `group` is a supercluster at the web or a cluster at a supercluster (`groups/group-pull.ts`): a
 * place the ship can be drawn into that is no anchor of the scene, so it has no body of its own to read a size from.
 */
type Body = 'system' | 'planet' | 'group';

/**
 * A body's pull: its reach and its catch grow with its size on screen, so the sun filling a star's stop pulls from
 * across it while a far star is a point with a pull round it. `reach` and `capture` are the pull's own, before the
 * body's radius on screen is added.
 */
const BODY_PULLS: Readonly<Record<Body, Pull>> = {
  system: { reach: 170, bend: 0.6, shape: 'well', capture: 70, fall: 125, core: 20, size: 0 },
  planet: { reach: 150, bend: 0.55, shape: 'well', capture: 70, fall: 110, core: 18, size: 0 },
  // The one rule of the places above a star (#1014): a thumb let go within 70 points of a group's edge sends the ship there,
  // within 125 it is drawn in first, as a star's is, so a supercluster, a cluster, a galaxy and a star are caught alike.
  group: { reach: 170, bend: 0.6, shape: 'well', capture: 70, fall: 125, core: 20, size: 0 },
};

/**
 * The most a group's disc on screen counts toward its catch, in points. A supercluster's nominal disc can be wider than the
 * screen; its edge is not a place to let go, so past this the catch stands round a disc this size.
 */
export const GROUP_SIZE_MAX = 36;

/** The most the goal may bend toward all the places together: always short of the whole way, so the finger wins. */
export const MAX_TOTAL_BEND = 0.62;
/**
 * A new place takes over as the candidate only when the finger is this much nearer it (in points) than the one the
 * ship is bending to, so two places in reach do not make the glow flicker.
 */
const SWITCH_MARGIN = 12;

const isBody = (kind: string): kind is Body => kind in BODY_PULLS;

/** How a place of `kind`, `radiusPx` round on screen, pulls the ship. */
export function pullOf(kind: string, radiusPx: number): Pull {
  if (!isBody(kind)) return PLACE_PULL;
  const pull = BODY_PULLS[kind];
  const radius = Math.min(kind === 'group' ? GROUP_SIZE_MAX : Infinity, Math.max(0, radiusPx));
  return {
    ...pull,
    reach: pull.reach + radius,
    capture: pull.capture + radius,
    fall: pull.fall + radius,
    core: pull.core + radius,
    size: radius,
  };
}

/** The share of the way toward `place` its pull bends a goal at `at` (0 out of reach). */
export function bendAt(place: PullingPlace, at: { readonly x: number; readonly y: number }): number {
  const distance = Math.hypot(place.x - at.x, place.y - at.y);
  const { reach, bend, shape } = place.pull;
  if (distance >= reach) return 0;
  const u = distance / reach;
  if (shape === 'even') return bend * (1 - u);
  const well = 1 - u * u;
  return bend * well * well;
}

/** Where the finger's goal bends to, which place pulls it most (the candidate), and how strongly (0..1). */
export interface Pulled {
  readonly x: number;
  readonly y: number;
  readonly candidate: string | null;
  /** The candidate's bend as a share of its strongest: 1 with the finger on it, 0 at the edge of its reach. */
  readonly strength: number;
}

/**
 * Bends the goal of a held ship toward every place in reach of the finger, each by its own share, the shares together
 * capped at {@link MAX_TOTAL_BEND}. The candidate, where letting go would go, is the place the finger is nearest (to
 * a body's edge, not its middle), as it was when only near places pulled: a star's wide pull bends the ship, but a
 * room beside it under the finger is still the room. The one already chosen stays chosen until the finger is
 * {@link SWITCH_MARGIN} nearer another.
 */
export function pullGoal(
  finger: { readonly x: number; readonly y: number },
  places: readonly PullingPlace[],
  current: string | null,
): Pulled {
  let total = 0;
  let dx = 0;
  let dy = 0;
  let best: { place: PullingPlace; share: number; gap: number } | null = null;
  let kept: { place: PullingPlace; share: number; gap: number } | null = null;
  for (const place of places) {
    const share = bendAt(place, finger);
    if (share <= 0) continue;
    total += share;
    dx += (place.x - finger.x) * share;
    dy += (place.y - finger.y) * share;
    const gap = Math.max(0, Math.hypot(place.x - finger.x, place.y - finger.y) - place.pull.size);
    if (best === null || gap < best.gap) best = { place, share, gap };
    if (place.id === current) kept = { place, share, gap };
  }
  if (total === 0 || best === null) return { x: finger.x, y: finger.y, candidate: null, strength: 0 };
  const scale = total > MAX_TOTAL_BEND ? MAX_TOTAL_BEND / total : 1;
  const chosen = kept !== null && kept.gap <= best.gap + SWITCH_MARGIN ? kept : best;
  return {
    x: finger.x + dx * scale,
    y: finger.y + dy * scale,
    candidate: chosen.place.id,
    strength: chosen.share / chosen.place.pull.bend,
  };
}

/** What letting go at a distance `distance` from the candidate does: go there now, be drawn in first, or nothing. */
export function onLettingGo(pull: Pull, distance: number): 'go' | 'fall' | 'stay' {
  if (distance < pull.capture) return 'go';
  if (distance < pull.fall) return 'fall';
  return 'stay';
}
