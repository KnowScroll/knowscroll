/**
 * The ladder of stops one camera moves along, and the pure rules that read a place on it. The voyage reads the stop
 * from the stored camera (`stopOf`), names where it is going (`targetOf`, `targetKey`), looks up what each stop shows
 * (`STOPS`) and says which way the Back pill climbs (`climbOneStop`). Kept free of three.js, so the controller and the
 * header, which reach the main bundle, may import it.
 */
import type { SpaceAnchor } from '../space/space-surface';
import type { UniverseView } from '../universe-layout';
import type { UniverseMapSession, UniverseViewSession } from '../universe-session';
/**
 * The stops of the ladder that today's places fill, outermost first. One camera moves between them: each stop is a
 * distance from what you are in, not a separate screen. The prototype's names for `star` and `ground` are `system` and
 * `surface`. A level above a star (a galaxy, a cluster) is one more member here and one more row of {@link STOPS},
 * between `universe` and `star`; the camera's chain of places (`voyage-chains.ts`) then gains its link after the star's,
 * and the session the kind of place that opens it. `outer` is above the universe and is no place: it is the same
 * universe seen from farther, with your friends' universes round it (`outer/`), reached only by the device-only flag of
 * `outer/outer-stop.ts`, so `stopOf` and `targetOf` say it only when told the flag is set. `web` is the same kind of
 * stop, between `outer` and `universe`: your universe as the whole web (`web/`), with "You are here" where your stars
 * are. It is for your own universe with at least one star, and it is no place either.
 *
 * `supercluster` and `cluster` (#871) stand between `web` and `star` for a universe whose stars have groups (the
 * server's `universe-place-groups.v1`). They are device-only like `web`: the stored camera still says "the whole
 * universe", and which group is in view is a {@link GroupStop} held beside the outer flags. For such a universe they
 * take the place of `universe` ("First stars"), which leaves the ladder; its distance stays the reference the web, the
 * outer stop and the fades are measured from. A universe without groups keeps `universe`, as before.
 *
 * `galaxy` (#928) is a star that outgrew itself: its topics became stars round a black hole. It stands between where its
 * star stood (a cluster, or your first stars) and one of its stars. It is for your own Universe, where the groups read
 * says a system is a galaxy (`GalaxyAt`): the view of that system is the galaxy stop (`stopOf` gives it only when told which
 * systems are galaxies, so a universe with none is as it was), a topic of it (the planet view) is one of its stars, and a
 * facet of that topic (a region) is the star's planet (`galaxy/`). The black hole ("the heart") is a stop of the galaxy, not a
 * level: the same view with the device-only flag {@link GalaxyAt.heart}, which is {@link VoyageTarget.heart}.
 */
export type Stop = 'outer' | 'web' | 'supercluster' | 'cluster' | 'universe' | 'galaxy' | 'star' | 'planet' | 'ground';

/** Which supercluster or cluster the camera is at, by the group's id from the groups read. Never stored. */
export interface GroupStop {
  readonly level: 'supercluster' | 'cluster';
  readonly id: string;
}

/**
 * Which systems of the map are galaxies (#928), and whether the person is at the heart of the one they are in. Absent
 * (null) for a universe with no galaxy, for a friend's Universe and for the gallery: every function that takes it then
 * answers exactly as it did before galaxies.
 */
export interface GalaxyAt {
  /** The galaxy systems' ids (`GroupIndex.galaxies`). */
  readonly galaxies: ReadonlySet<string>;
  /** At the black hole of the galaxy in view: the device-only flag, never stored. */
  readonly heart: boolean;
}

/**
 * Whether the person is at the heart of a galaxy: the device-only flag is set, and the place in focus is a galaxy of the groups
 * read in hand (a flag left set, or a read that went, as when Simple drawing is chosen, is no heart: nothing about it is shown).
 */
export const atHeart = (heart: boolean, focusId: string | null, galaxies: ReadonlySet<string> | null): boolean =>
  heart && focusId !== null && galaxies?.has(focusId) === true;

/** What a stop shows, wherever it is drawn. */
export interface StopSpec {
  /**
   * Where the stop holds what it looks at, as a share of the view's height from the top (the prototype's `anchorY`):
   * above the middle on a phone, so the chips at the bottom never cover it.
   */
  readonly heldAt: number;
  /** The kinds of place the stop gives a named button: the systems from afar, a star's planets, a planet's regions. */
  readonly names: readonly SpaceAnchor['kind'][];
  /**
   * The kinds whose name is also written beside them. From afar a room's name would crowd its star's, so there it is
   * only its button's, for a screen reader.
   */
  readonly written: readonly SpaceAnchor['kind'][];
  /**
   * A star's name is written however small its sun is (from 2 points across, not 8; `nameOpacity`): at a cluster a sun is
   * a few points across on a phone, and the mock names every star there.
   */
  readonly smallStarsNamed?: boolean;
}

/** The ladder as data: one row per stop. Stations and dust are named where they are, beside their star. */
export const STOPS: Readonly<Record<Stop, StopSpec>> = {
  // Nothing in the 3D scene is named here: the friends are the outer layer's own buttons.
  outer: { heldAt: 0.486, names: [], written: [] },
  // Nor here: your universe is the web, and "You are here" is the web layer's own button.
  web: { heldAt: 0.455, names: [], written: [] },
  // A supercluster's clusters are the groups layer's own buttons, so no star is named from this far. Forming dust is no group's:
  // it stays a button wherever it is on screen, as at the universe stop.
  supercluster: { heldAt: 0.455, names: ['dust'], written: [] },
  // A cluster names its stars as the universe stop does, and writes every star's name, however small its sun.
  cluster: { heldAt: 0.455, names: ['system', 'station', 'dust'], written: ['system'], smallStarsNamed: true },
  universe: { heldAt: 0.455, names: ['system', 'station', 'dust'], written: ['system'] },
  // A galaxy names its stars, however small, and its black hole (the gallery's own buttons for now).
  galaxy: { heldAt: 0.455, names: ['system', 'station'], written: ['system'], smallStarsNamed: true },
  star: { heldAt: 0.5, names: ['planet', 'station', 'dust'], written: ['planet', 'station'] },
  planet: { heldAt: 0.415, names: ['region', 'landmark'], written: ['region'] },
  ground: { heldAt: 0.45, names: ['region', 'landmark'], written: ['region'] },
};

/** Where the person is going: a stop of the ladder and the places that make it. */
export interface VoyageTarget {
  readonly stop: Stop;
  /** The supercluster or cluster in view at those stops (its id); absent or null at every other stop. */
  readonly groupId?: string | null;
  /** At the black hole of the galaxy `systemId` (the `galaxy` stop only); absent everywhere else. */
  readonly heart?: boolean;
  /** The star the place is at or in; null for the whole universe. */
  readonly systemId: string | null;
  /** The planet the place is at or in; null at a star or the whole universe. */
  readonly planetId: string | null;
  /** A chosen region on the ground: the camera comes down over it. */
  readonly regionId: string | null;
}

/**
 * The stop a view is at. The stored camera is the one the Universe had before the voyage: no focus is the whole
 * universe, a system is its star, a planet is the planet, and a landed planet or a chosen region is the ground. The
 * whole universe is `outer` instead when `outer` says the person has gone past its rim, or `web` when `web` says they are at
 * the whole web (`outer` wins): neither is stored anywhere.
 */
export function stopOf(
  view: UniverseView,
  outer = false,
  web = false,
  group: GroupStop | null = null,
  galaxy: GalaxyAt | null = null,
): Stop {
  if (view.kind === 'universe') return outer ? 'outer' : web ? 'web' : (group?.level ?? 'universe');
  if (view.kind === 'system') return galaxy?.galaxies.has(view.system.objectId) === true ? 'galaxy' : 'star';
  // A topic of a galaxy is one of its stars and has no ground: a facet (a region) of it is the star's planet.
  if (galaxy?.galaxies.has(view.planet.parentId) === true) return view.selectedRegion ? 'planet' : 'star';
  return view.landed ? 'ground' : 'planet';
}

/**
 * Where a view of the map is on the ladder: the stop, and the group, star, planet and region that make it. `group` is
 * the supercluster or cluster in view for a universe with groups (the caller falls back to the home supercluster), and
 * null for one without.
 */
export function targetOf(
  view: UniverseView,
  outer = false,
  web = false,
  group: GroupStop | null = null,
  galaxy: GalaxyAt | null = null,
): VoyageTarget {
  if (view.kind === 'universe') {
    const stop = stopOf(view, outer, web, group);
    const groupId = stop === 'supercluster' || stop === 'cluster' ? group?.id : undefined;
    return { stop, ...(groupId === undefined ? {} : { groupId }), systemId: null, planetId: null, regionId: null };
  }
  if (view.kind === 'system') {
    const stop = stopOf(view, false, false, null, galaxy);
    return {
      stop,
      ...(stop === 'galaxy' && galaxy?.heart === true ? { heart: true } : {}),
      systemId: view.system.objectId,
      planetId: null,
      regionId: null,
    };
  }
  return {
    stop: stopOf(view, false, false, null, galaxy),
    systemId: view.planet.parentId,
    planetId: view.planet.objectId,
    regionId: view.selectedRegion?.objectId ?? null,
  };
}

/**
 * A string that is the same for two targets that are the same place and differs for any two that are not. Lets a
 * caller notice "the target changed" without comparing four fields.
 */
export function targetKey(target: VoyageTarget): string {
  const place = `${target.stop}|${target.systemId ?? ''}|${target.planetId ?? ''}|${target.regionId ?? ''}`;
  // Only a supercluster or cluster stop has a group, and only a galaxy's heart a flag; every other key is as it always was.
  const grouped = target.groupId ? `${place}|${target.groupId}` : place;
  return target.heart === true ? `${grouped}|heart` : grouped;
}

/**
 * True on the ground of a whole planet, with no region chosen: one step up is that planet's globe, not its star. A
 * chosen region climbs to the ground first (`selectedRegion`), so this is false for it. A topic of a galaxy has no globe
 * to climb to (it is one of the galaxy's stars), so for it this is false and one step up is the galaxy.
 */
export function climbsToGlobe(view: UniverseView, galaxies: ReadonlySet<string> | null = null): boolean {
  return (
    view.kind === 'planet' &&
    view.landed &&
    view.selectedRegion === undefined &&
    galaxies?.has(view.planet.parentId) !== true
  );
}

/**
 * One stop up the ladder: the ground climbs to its planet's globe, everything else to its parent. The Back pill's
 * `up` goes from a landed planet straight to its system, which would skip the planet stop. Returns whether it moved.
 */
export function climbOneStop(
  session: UniverseMapSession,
  view: UniverseView,
  galaxies: ReadonlySet<string> | null = null,
): boolean {
  if (view.kind === 'planet' && climbsToGlobe(view, galaxies)) return session.focus(view.planet.objectId);
  return session.up();
}

/**
 * Escape in the new look. The Universe's own Escape closes what is open (the formation story, a sheet, a card, a pick)
 * and otherwise goes up a level; on the ground with nothing open the new look climbs to the planet's globe instead, as
 * its Back pill does, where going up would skip that stop. Like the session's own `escape`, it does nothing while the
 * Universe is not in front, and returns whether the key did something.
 */
export function escapeOneStop(
  session: Pick<UniverseViewSession, 'escape' | 'focus' | 'formation' | 'getState' | 'places'>,
  galaxies: ReadonlySet<string> | null = null,
): boolean {
  const state = session.getState();
  const open = Boolean(session.formation.getState().fact) || state.overlay !== null || state.selectedId !== null;
  const focused = state.focusId === null ? undefined : session.places().find((place) => place.id === state.focusId);
  // A topic of a galaxy has no globe: Escape goes up to the galaxy, as the session's own does.
  if (open || !state.landed || focused?.kind !== 'planet' || galaxies?.has(focused.parentId) === true)
    return session.escape();
  return session.focus(focused.id);
}
