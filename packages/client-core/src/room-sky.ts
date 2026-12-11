import {
  ROOM_STARS_PER_CONSTELLATION,
  type RoomSky,
  type RoomSkyView,
  type RoomStar,
  type RoomStation,
} from '@knowscroll/contracts';
import type { AccountScope } from './account-scope';
import { intentRunner } from './intent-runner';
import { talkFailure } from './talk-failure';

const VERSION = 'rooms.v1' as const;

type SkyReady = Extract<RoomSkyView, { status: 'ready' }>;

// --- Words and shape (pure) -----------------------------------------------------------------

/**
 * The seven points of a constellation, in the order the stars are earned, in a unit box (x right, y down). An arch, so on a
 * station it rises over the emblem. One fixed shape for every room, so a star keeps its place as the sky fills; the sheet and the station draw the same points.
 */
export const CONSTELLATION_POINTS: readonly (readonly [number, number])[] = [
  [0.06, 0.78],
  [0.14, 0.5],
  [0.3, 0.34],
  [0.5, 0.14],
  [0.7, 0.3],
  [0.86, 0.44],
  [0.94, 0.74],
];

/** The stars of the constellation being made, in words: "3 of 7". A room never says how many people did anything. */
export const skyLine = (sky: Pick<RoomSky, 'lit'>): string =>
  `${String(sky.lit)} of ${String(ROOM_STARS_PER_CONSTELLATION)}`;

/**
 * A station's line under its name: the count, and the name the room earned (kept while the next constellation forms, so a
 * room that has named one never loses it). A constellation waiting for its name is "Lit".
 */
export function stationSkyLine(sky: Pick<RoomSky, 'lit' | 'state' | 'constellationName'>): string {
  const base = skyLine(sky);
  if (sky.state === 'naming') return `${base} · Lit`;
  return sky.constellationName === undefined ? base : `${base} · ${sky.constellationName}`;
}

/** What is on in a room, in the words a station uses (D-268). */
const liveWords = (live: RoomStation['live']): string | undefined => (live === undefined ? undefined : 'Reel live');

/**
 * A station's caption on the map: its sky line, and what is live while the room is watching a Reel (R3 E, D-178,
 * D-268). The room's activity is shown to its members only, on their own map; a station that carries no `live` says nothing of it.
 */
export function stationCaption(
  sky: Pick<RoomSky, 'lit' | 'state' | 'constellationName'>,
  live: RoomStation['live'],
): string {
  const words = liveWords(live);
  return words === undefined ? stationSkyLine(sky) : `${stationSkyLine(sky)} · ${words}`;
}

/**
 * A station's label on the map: the count and, while one is on, what is live (D-268). The constellation's name stays in the
 * spoken name and the lists, so a label stays short enough to find room.
 */
export function stationMapCaption(sky: Pick<RoomSky, 'lit'>, live: RoomStation['live']): string {
  const words = liveWords(live);
  return words === undefined ? skyLine(sky) : `${skyLine(sky)} · ${words}`;
}

/** A UTC day as the sky's list says it: "25 Oct" (a star's day is a UTC day, so it is read in UTC). */
const shortDay = (day: string): string =>
  new Date(`${day}T12:00:00.000Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });

/**
 * What earned a star, in the words R3 E5 uses under the sky ("Asha’s answer marked useful · 25 Oct"). A person is named only
 * where the server named one for this reader; a debate by its title; a Launch by how many played and nobody by name. Without a
 * moment the act's own words stand in, so an answer that was removed or whose author the reader blocked still reads as one found
 * useful.
 */
export function starMomentWords(star: RoomStar): string {
  const day = shortDay(star.day);
  switch (star.act) {
    case 'answer_useful':
      return `${star.by === undefined ? 'An answer' : `${star.by.displayName}’s answer`} marked useful · ${day}`;
    case 'debate_closed':
      return `${star.title === undefined ? 'Debate closed' : `Debate closed: ${star.title}`} · ${day}`;
    // The next two acts earned stars before Today and the Launch were removed; those stars stay readable.
    case 'daily_solved':
      return `Spot the flaw found · ${day}`;
    case 'launch_finished':
      return star.played === undefined ? `Launch, ${day}` : `Launch, ${day} · ${String(star.played)} played`;
  }
}

/**
 * The constellation being made now: the finished one while it is at seven (it stays full until the next star), the next
 * one otherwise.
 */
export const currentConstellation = (sky: RoomSky): number =>
  sky.lit === ROOM_STARS_PER_CONSTELLATION ? sky.finished : sky.finished + 1;

/** The stars of the constellation being made, oldest first: star `i` is drawn at `CONSTELLATION_POINTS[i]`. */
export function starsOfCurrent(view: Pick<SkyReady, 'sky' | 'stars'>): readonly RoomStar[] {
  const number = currentConstellation(view.sky);
  return view.stars
    .filter((star) => star.constellation === number)
    .reverse()
    .slice(0, ROOM_STARS_PER_CONSTELLATION);
}

/**
 * The stars of the constellation being made, newest first, for the list under the art ("How each star was earned"). Each is
 * the moment as the server read it for this reader, so the sheet never builds a name or a title of its own.
 */
export const momentsOfCurrent = (view: Pick<SkyReady, 'sky' | 'stars'>): readonly RoomStar[] =>
  [...starsOfCurrent(view)].reverse();

export interface RoomSkyOptions {
  readonly scope: AccountScope;
  readonly roomId: string;
  readonly newId: () => string;
}

// --- The sky --------------------------------------------------------------------------------

export interface RoomSkyState {
  readonly phase: 'loading' | 'ready' | 'unavailable' | 'failed';
  readonly view: SkyReady | undefined;
  readonly offline: boolean;
  readonly working: boolean;
  readonly refused: boolean;
}

export interface RoomSkyController {
  readonly getState: () => RoomSkyState;
  readonly subscribe: (listener: () => void) => () => void;
  readonly load: () => Promise<void>;
  /**
   * Chooses one of the three names offered for `constellation` (the number the sheet shows); the member may change it until
   * it closes. The server refuses a vote for any other constellation than the one open, so a sheet that is out of date counts
   * for nothing and the sky is read again.
   */
  readonly name: (constellation: number, candidate: number) => Promise<boolean>;
}

const initialSky: RoomSkyState = {
  phase: 'loading',
  view: undefined,
  offline: false,
  working: false,
  refused: false,
};

/** One room's sky for a member: its stars, its constellation, and the name vote while one is open. */
export function createRoomSky(options: RoomSkyOptions): RoomSkyController {
  const { scope, roomId, newId } = options;
  const listeners = new Set<() => void>();
  const run = intentRunner(newId);
  let state = initialSky;
  const publish = (patch: Partial<RoomSkyState>): void => {
    if (!scope.active) return;
    state = { ...state, ...patch };
    for (const listener of [...listeners]) listener();
  };

  async function load(): Promise<void> {
    try {
      const answer = await scope.api.rooms.sky({ version: VERSION, readId: newId(), roomId });
      if (answer.status === 'unavailable') publish({ phase: 'unavailable', view: undefined, offline: false });
      else publish({ phase: 'ready', view: answer, offline: false });
    } catch (error) {
      const failure = talkFailure(error);
      if (failure === 'ended') return;
      if (failure === 'unavailable') publish({ phase: 'unavailable', view: undefined });
      else if (state.phase === 'loading') publish({ phase: 'failed', offline: failure === 'offline' });
      else publish({ offline: true });
    }
  }

  return {
    getState: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    load,
    async name(constellation, candidate) {
      if (state.working) return false;
      publish({ working: true, refused: false });
      const outcome = await run(`name:${String(constellation)}:${String(candidate)}`, (commandId) =>
        scope.api.rooms.nameConstellation({ version: VERSION, commandId, roomId, constellation, candidate }),
      );
      publish({ working: false });
      if (outcome.kind === 'ended') return false;
      if (outcome.kind === 'offline') {
        publish({ offline: true });
        return false;
      }
      if (outcome.kind === 'refused') publish({ refused: true });
      await load();
      return outcome.kind === 'ok';
    },
  };
}
