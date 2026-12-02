import { useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import type { FormationPresentationFact } from '@knowscroll/contracts';
import type { UniverseSceneState } from '@knowscroll/client-core';
import type { GroupIndex } from '../groups/group-view';
import type { Stop } from '../ladder';
import { birthOf, NO_HELD, type Bodies } from './birth-hold';
import { createBirthHolder, type BirthHolder } from './birth-holder';
import { SkyBirthContext, type SkyBirthState } from './sky-birth';

/** Where the camera is, as a birth's place on screen needs it. */
interface Place {
  readonly stop: Stop;
  readonly systemId: string | null;
  /** The supercluster or cluster the camera is at, at those stops (#871). */
  readonly groupId?: string | null;
}

/**
 * Whether the star `systemId` is inside the group the camera is at, as the groups read says (#871): at a cluster stop, in
 * that cluster; at a supercluster stop, in it. `'unknown'` is a star the read does not hold yet: it stands at a spare spot
 * out of sight until the read comes, so its birth is neither played nor given up, it waits (see {@link canPlayAt}).
 */
function inGroupInView(
  groups: GroupIndex | null,
  place: Place,
  systemId: string | null | undefined,
): 'in' | 'out' | 'unknown' {
  if (
    groups === null ||
    systemId === null ||
    systemId === undefined ||
    place.groupId === null ||
    place.groupId === undefined
  )
    return 'out';
  const own = groups.starIn.get(systemId);
  if (own === undefined) return 'unknown';
  return (place.stop === 'cluster' ? own.cluster : own.supercluster) === place.groupId ? 'in' : 'out';
}

/**
 * Whether the birth of `fact` can be seen from `place` with what the stage holds: a new star at the whole universe, where
 * every star is framed, or at the cluster or supercluster it is in (#871); a planet alone there or at its own star. Anything
 * else is the card. A star the groups read does not hold yet is `'wait'` while `waiting` (its read is on the way, and the
 * choice is made once per story), and the card once the wait is over.
 */
export function canPlayAt(
  fact: FormationPresentationFact,
  holds: (id: string) => boolean,
  place: Place,
  groups: GroupIndex | null = null,
  waiting = false,
): boolean | 'wait' {
  const birth = birthOf(fact);
  if (birth === null) return false;
  const atGroup = place.stop === 'cluster' || place.stop === 'supercluster';
  const seen = (systemId: string | null | undefined): boolean | 'wait' => {
    const where = inGroupInView(groups, place, systemId);
    return where === 'in' ? true : where === 'unknown' && waiting ? 'wait' : false;
  };
  if (birth.kind === 'star') {
    if (birth.systemId === null || !holds(birth.systemId)) return false;
    return place.stop === 'universe' ? true : atGroup ? seen(birth.systemId) : false;
  }
  if (!holds(birth.planetId)) return false;
  const star = fact.targets.find((target) => target.objectId === birth.planetId)?.parentId;
  if (place.stop === 'universe' || (place.stop === 'star' && place.systemId === star)) return true;
  return atGroup ? seen(star) : false;
}

/**
 * The places of the map as the person's universe holds them: every star (the sky's on a large map, where the geography
 * holds the loaded stars only), and the planets of the stars whose planets are read. Null while the map is being read.
 */
export function bodiesOf(
  geography: UniverseSceneState['geography'],
  sky: UniverseSceneState['sky'],
  loadedSystemIds: UniverseSceneState['loadedSystemIds'],
): Bodies | null {
  if (geography === undefined) return null;
  const own = geography.objects.filter((object) => object.kind === 'system').map((object) => object.id);
  const stars = sky === undefined ? own : sky.systems.map((system) => system.descriptor.objectId);
  const planets = geography.objects
    .filter((object) => object.kind === 'planet')
    .map((object) => ({ id: object.id, star: object.parent.id }));
  return { stars, planets, loaded: new Set(sky === undefined ? own : (loadedSystemIds ?? [])) };
}

/** How long a new star the groups read lacks waits for the read before its story is told as the card. */
export const GROUP_READ_WAIT_MS = 4000;

const NOTHING = (): (() => void) => () => undefined;

/**
 * The stage's hold on new places for a birth in the sky: null where no story is told there (no {@link SkyBirthContext}:
 * the switch off, Simple drawing, reduced motion, a friend's Universe). The holder is told what the scene holds on each
 * render, before the driver's next frame, and the screen's store asks it whether a story can be played.
 */
export function useBirthHold(
  read: UniverseSceneState,
  place: Place,
  holding: boolean,
  groups: GroupIndex | null = null,
): BirthHolder | null {
  const skyBirth = useContext(SkyBirthContext);
  const [holder] = useState(createBirthHolder);
  const idle = useRef<SkyBirthState | null>(null);
  const state = useSyncExternalStore(
    skyBirth?.subscribe ?? NOTHING,
    () => skyBirth?.getState() ?? idle.current,
    () => skyBirth?.getState() ?? idle.current,
  );
  const bodies = useMemo(
    () => bodiesOf(read.geography, read.sky, read.loadedSystemIds),
    [read.geography, read.sky, read.loadedSystemIds],
  );
  const fact = state?.formation.fact;
  const mode = fact === undefined || skyBirth === null ? null : skyBirth.modeOf(fact.transitionId);
  useLayoutEffect(() => {
    if (skyBirth === null || state === null) return;
    holder.sync({
      bodies,
      holding,
      status: state.formation.status,
      mode,
      play: state.play,
    });
  });
  // The header counts what is shown: the screen is told which places are held, and none when this stage goes.
  useEffect(() => {
    if (skyBirth === null) return;
    const stop = holder.subscribeHeld(skyBirth.setHeld);
    return () => {
      stop();
      skyBirth.setHeld(NO_HELD);
    };
  }, [skyBirth, holder]);
  const firstAsked = useRef(new Map<string, number>());
  const waitTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const where = useRef({ place, groups });
  useLayoutEffect(() => {
    where.current = { place, groups };
  });
  useEffect(() => {
    if (skyBirth === null) return;
    skyBirth.setStage({
      canPlay: (candidate) => {
        if (!holding) return false;
        // A star the groups read lacks waits for the read, for a while; its first asking starts the clock.
        const asked = firstAsked.current.get(candidate.transitionId) ?? Date.now();
        firstAsked.current.set(candidate.transitionId, asked);
        const waiting = Date.now() - asked < GROUP_READ_WAIT_MS;
        const answer = canPlayAt(candidate, holder.holds, where.current.place, where.current.groups, waiting);
        if (answer === 'wait') {
          clearTimeout(waitTimer.current);
          waitTimer.current = setTimeout(skyBirth.reconsider, GROUP_READ_WAIT_MS - (Date.now() - asked) + 1);
        }
        return answer;
      },
    });
    return () => skyBirth.setStage(null);
  }, [skyBirth, holder, holding]);
  // A new read of the groups may hold the star the birth is waiting for: the story is asked about again.
  const groupsKey = groups;
  useEffect(() => {
    if (skyBirth !== null) skyBirth.reconsider();
  }, [skyBirth, groupsKey]);
  useEffect(() => () => clearTimeout(waitTimer.current), []);
  return skyBirth === null ? null : holder;
}
