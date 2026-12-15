/**
 * The level rail: the column of stops at the right edge that says where you are on the ladder and goes to any stop you
 * can reach from here (the design prototype's `rail`, `Universe.dc.html`). Pure: which stops it lists, and what going
 * to one asks of the session. The picture is `level-rail.tsx`.
 */
import { separateTargets, type TargetBox } from '../space/separate-targets';
import type { UniverseView } from '../universe-layout';
import type { UniverseMapSession } from '../universe-session';
import type { GalaxyAt, Stop } from './ladder';

/** A stop the rail lists, outermost first. */
export interface RailStop {
  readonly stop: Stop;
  /** Its name: written beside the current stop's dot, and in every button's label ("Go to Planet"). */
  readonly name: string;
  readonly current: boolean;
}

/**
 * The prototype's names for the stops. Where there is a web stop (your own Universe, with a star), "Universe" is the web
 * and your stars are "First stars"; where your stars have groups (#871), the supercluster and the cluster take the place
 * of "First stars".
 */
const NAMES: Readonly<Record<Stop, string>> = {
  outer: 'Other universes',
  web: 'Universe',
  supercluster: 'Supercluster',
  cluster: 'Cluster',
  universe: 'Universe',
  galaxy: 'Galaxy',
  star: 'Star',
  planet: 'Planet',
  ground: 'Ground',
};
const FIRST_STARS = 'First stars';

const ORDER: readonly Stop[] = [
  'outer',
  'web',
  'supercluster',
  'cluster',
  'universe',
  'galaxy',
  'star',
  'planet',
  'ground',
];

/** What the screen allows beyond the ladder itself. */
export interface RailReach {
  /** Your own Universe has friends' universes past its rim (the outer stop); a friend's never does. */
  readonly otherUniverses: boolean;
  /** A planet you are at can be landed on: your own; a visitor never lands on a friend's planet. */
  readonly ground: boolean;
  /** Your own Universe has a web stop (3D, at least one star): the whole web is "Universe" and your stars are "First stars". */
  readonly web?: boolean;
  /** Your stars have groups (#871): the supercluster and the cluster stand where "First stars" was. */
  readonly groups?: boolean;
  /**
   * You are in a galaxy of your own universe (#928): at it, at its black hole, at one of its stars or at a planet of one.
   * "Galaxy" is listed only then (a universe with no galaxy never lists it), and a star of a galaxy has no ground.
   */
  readonly galaxy?: boolean;
}

/**
 * The stops the rail lists at `at`: other universes (your own Universe only), the web where it has one, and the whole
 * universe (your stars, where there is a web) always; the star
 * once you are at it or below; the planet once you are at it or below; the ground once you are at a planet you may land
 * on, or on it. Nothing above a star until there are levels there to go to.
 */
export function railOf(at: Stop, reach: RailReach): RailStop[] {
  const depth = ORDER.indexOf(at);
  const listed = (stop: Stop): boolean => {
    switch (stop) {
      case 'outer':
        return reach.otherUniverses;
      case 'web':
        return reach.web === true;
      case 'supercluster':
        return reach.groups === true;
      case 'cluster':
        // Like a star: listed once you are in one.
        return reach.groups === true && depth >= ORDER.indexOf('cluster');
      case 'universe':
        return reach.groups !== true;
      case 'galaxy':
        return reach.galaxy === true && depth >= ORDER.indexOf('galaxy');
      case 'star':
        return depth >= ORDER.indexOf('star');
      case 'planet':
        return depth >= ORDER.indexOf('planet');
      case 'ground':
        return at === 'ground' || (at === 'planet' && reach.ground);
    }
  };
  return ORDER.filter(listed).map((stop) => ({
    stop,
    name: stop === 'universe' && reach.web === true ? FIRST_STARS : NAMES[stop],
    current: stop === at,
  }));
}

/** The outer stop's own switch, as the rail needs it. */
export interface OuterSwitch {
  readonly enter: () => void;
  readonly leave: () => void;
  /** Out to the web stop; absent where the screen has none. */
  readonly enterWeb?: () => void;
  /**
   * To the supercluster or the cluster of where you are (the star you are at or in, else the group in view); absent where
   * your stars have no groups.
   */
  readonly enterGroup?: (level: 'supercluster' | 'cluster') => void;
  /** Out of the black hole's stop to its galaxy; absent where there is no galaxy. */
  readonly leaveHeart?: () => void;
}

/**
 * Goes to `stop` from `view`, as one flight: the camera flies from where it is to there. Up the ladder it climbs a
 * level at a time in the session, so Back comes down the way the rail went up; down it goes straight to the star or
 * the planet the view is in, and lands on a planet for the ground. Returns whether anything moved.
 */
export function goToStop(
  session: Pick<UniverseMapSession, 'focus' | 'land' | 'up'>,
  view: UniverseView,
  at: Stop,
  stop: Stop,
  outer: OuterSwitch | null,
  galaxy: GalaxyAt | null = null,
): boolean {
  // At the heart of a galaxy the rail's "Galaxy" is current too, and is the way out of it: the stop is the same, the camera is not.
  if (stop === 'galaxy' && at === 'galaxy' && galaxy?.heart === true && view.kind === 'system') {
    if (!galaxy.galaxies.has(view.system.objectId) || outer?.leaveHeart === undefined) return false;
    outer.leaveHeart();
    return true;
  }
  if (stop === at) return false;
  // A topic of a galaxy is one of its stars: the rail's "Star" is that topic, "Galaxy" is the system it is a star of.
  const inGalaxy = view.kind === 'planet' && galaxy?.galaxies.has(view.planet.parentId) === true;
  switch (stop) {
    case 'outer': {
      if (outer === null) return false;
      climbToUniverse(session, view);
      outer.enter();
      return true;
    }
    case 'web': {
      if (outer?.enterWeb === undefined) return false;
      climbToUniverse(session, view);
      outer.enterWeb();
      return true;
    }
    case 'supercluster':
    case 'cluster': {
      if (outer?.enterGroup === undefined) return false;
      climbToUniverse(session, view);
      outer.enterGroup(stop);
      return true;
    }
    case 'universe':
      if (at === 'outer' || at === 'web') {
        outer?.leave();
        return outer !== null;
      }
      return climbToUniverse(session, view);
    case 'galaxy':
      // From a topic or a facet of a galaxy up to the galaxy; from its heart out of the heart.
      if (view.kind === 'planet' && inGalaxy) return session.focus(view.planet.parentId);
      return false;
    case 'star':
      if (view.kind === 'planet' && inGalaxy) return session.focus(view.planet.objectId);
      return view.kind === 'planet' ? session.focus(view.planet.parentId) : false;
    case 'planet':
      // A facet is chosen by tapping it: the rail does not know which one.
      return view.kind === 'planet' && !inGalaxy ? session.focus(view.planet.objectId) : false;
    case 'ground':
      return view.kind === 'planet' && !view.landed ? session.land() : false;
  }
}

/** Climbs the session to the whole universe, a level at a time. Returns whether it moved. */
function climbToUniverse(session: Pick<UniverseMapSession, 'up'>, view: UniverseView): boolean {
  // A region climbs to its planet's ground, the ground to its star, a star to the universe: three at most.
  const levels = view.kind === 'universe' ? 0 : view.kind === 'system' ? 1 : view.selectedRegion ? 3 : 2;
  let moved = false;
  for (let level = 0; level < levels; level += 1) moved = session.up() || moved;
  return moved;
}

/** A box on screen, in layout points. */
export interface Box {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/**
 * Whether any part of a square target of side `size` centred on `at` is on a stage of `room`: a button wholly off it is no
 * tab stop (#995), one the stage's edge only cuts still is.
 */
export const onStage = (
  at: { readonly x: number; readonly y: number; readonly size: number },
  room: { readonly width: number; readonly height: number },
): boolean => {
  const half = at.size / 2;
  return at.x + half >= 0 && at.x - half <= room.width && at.y + half >= 0 && at.y - half <= room.height;
};

/** A target keeps this much clear of a box it has been moved off, so the two edges never touch. */
const CLEAR_GAP = 1;

/**
 * Where a square target of side `size` centred on `at` may stand so that it overlaps none of `boxes`, and stays inside
 * a stage of `room`: where it already is, else the nearest spot beside, above or below a box. A target that fits
 * nowhere stays where it is. Only the target's hit area moves; the place it is for is drawn where it was.
 *
 * `avoid` are boxes it is not asked to leave but must not be moved onto, such as another place's target: a spot clear of
 * them as well is chosen when there is one, and only when there is none the nearest spot clear of `boxes` alone.
 */
export function standClearOf(
  at: { readonly x: number; readonly y: number },
  size: number,
  boxes: readonly Box[],
  room: { readonly width: number; readonly height: number },
  avoid: readonly Box[] = [],
): { readonly x: number; readonly y: number } {
  const half = size / 2;
  const overlaps = (list: readonly Box[], x: number, y: number) =>
    list.some(
      (box) => x - half < box.x + box.width && x + half > box.x && y - half < box.y + box.height && y + half > box.y,
    );
  if (!overlaps(boxes, at.x, at.y)) return at;
  const nearest = (clear: (x: number, y: number) => boolean): { x: number; y: number } | null => {
    let best: { x: number; y: number } | null = null;
    let bestMove = Infinity;
    const consider = (x: number, y: number) => {
      if (x < half || x > room.width - half || y < half || y > room.height - half || !clear(x, y)) return;
      const move = Math.hypot(x - at.x, y - at.y);
      if (move >= bestMove) return;
      best = { x, y };
      bestMove = move;
    };
    // A spot beside a neighbour counts too: the spots beside the rail's boxes may all be taken by it.
    for (const box of [...boxes, ...avoid]) {
      consider(box.x - half - CLEAR_GAP, at.y);
      consider(box.x + box.width + half + CLEAR_GAP, at.y);
      consider(at.x, box.y - half - CLEAR_GAP);
      consider(at.x, box.y + box.height + half + CLEAR_GAP);
    }
    return best;
  };
  return (
    nearest((x, y) => !overlaps(boxes, x, y) && !overlaps(avoid, x, y)) ??
    nearest((x, y) => !overlaps(boxes, x, y)) ??
    at
  );
}

/** The square a target covers. */
const squareOf = (box: TargetBox): Box => ({
  x: box.x - box.size / 2,
  y: box.y - box.size / 2,
  width: box.size,
  height: box.size,
});

/**
 * The tap targets of the places on screen: kept from covering each other (`separateTargets`) and from standing under
 * the rail's buttons (`rail`: the boxes its dots and the current stop's pill answer touches in), which sit over the
 * names at the right edge. The rail wins a spot they both want, so the targets are moved off it last.
 */
export function placeTargets(
  targets: readonly TargetBox[],
  rail: readonly Box[],
  room: { readonly width: number; readonly height: number },
): readonly TargetBox[] {
  const offRail = (boxes: readonly TargetBox[]): TargetBox[] =>
    boxes.map((box) => ({ ...box, ...standClearOf(box, box.size, rail, room) }));
  // The last move off the rail looks at the neighbours too: it must not put a target on one the passes had just set apart.
  const offRailBesideOthers = (boxes: readonly TargetBox[]): TargetBox[] => {
    const placed = boxes.map((box) => ({ ...box }));
    placed.forEach((box, at) => {
      const others = placed.filter((_, other) => other !== at).map(squareOf);
      Object.assign(box, standClearOf(box, box.size, rail, room, others));
    });
    return placed;
  };
  return offRailBesideOthers(separateTargets(offRail(separateTargets(targets))));
}
