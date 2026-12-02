/**
 * The groups read on the device (#871): the person's own superclusters and clusters, read once per screen of the new look
 * and again when their stars change, kept for the life of the screen and handed down by {@link PlaceGroupsContext}. Looking
 * writes nothing: `readPlaceGroups` is a read.
 *
 * - **A failed read never moves the ladder.** The last good read is kept; until the first good one the account is treated as
 *   having no groups (the whole-universe stop, as before groups existed).
 * - **Per account and epoch.** What is kept names the scope it was read for, and is not handed on to another: an account
 *   change drops it at once, in the same render.
 * - **Read again, never in a loop.** A read is made on mount and again each time the set of the map's systems changes (a
 *   formation arrives). A star may stay ungrouped indefinitely, and the server groups existing stars in a run that adds no
 *   system, so "the read lacks a star" is not a reason to read at once (it would loop); it is a reason to read when the screen
 *   next comes to the front, once for each time.
 * - **The first star ever.** An account with no groups flips to having them only once its first star has been told as a
 *   story: until the story is over the read is held back, so the ladder does not jump mid-birth (the birth plays at the
 *   whole-universe stop, the only stop that existed). An account that already has groups adopts a new read at once, so the
 *   new star is in its cluster before its birth is shown.
 */
import { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { readPlaceGroups, type AccountScope } from '@knowscroll/client-core';
import { placeGroups, type GroupPlacement } from './group-layout';
import { indexGroups, sameGroups, type GroupIndex, type GroupsRead } from './group-view';

/** The groups of a screen as the stage and the chrome read them: looked up, and placed on the ground. */
export interface PlaceGroupsState {
  readonly groups: GroupIndex;
  readonly placement: GroupPlacement;
}

/** The screen's groups; null for the trial off, a friend's Universe, the gallery, and an account with no groups yet. */
export const PlaceGroupsContext = createContext<PlaceGroupsState | null>(null);
export const usePlaceGroups = (): PlaceGroupsState | null => useContext(PlaceGroupsContext);

/** A string that is the same for the same set of systems, in any order. */
export const systemsKey = (ids: readonly string[]): string => [...ids].sort().join('|');

/**
 * Whether to read now: the screen wants groups, there is a star to group, and either the set of systems is not the one last
 * read for (nothing read yet is a different set from any), or the read in hand lacks a star and the screen has come to the
 * front since that read (`runs` counts the times it has). A read that lacks nothing is not made again for a return.
 */
export function readWanted(input: {
  readonly enabled: boolean;
  readonly systems: number;
  readonly key: string;
  readonly lastKey: string | null;
  /** A read is in hand and lacks at least one of the map's systems (an empty read lacks them all: the server may group them later). */
  readonly lacking: boolean;
  /** How many times the screen has come to the front, and how many there had been at the last read. */
  readonly runs: number;
  readonly lastRuns: number | null;
}): boolean {
  if (!input.enabled || input.systems === 0) return false;
  return input.key !== input.lastKey || (input.lacking && input.runs !== input.lastRuns);
}

/**
 * The read to hand on: the one received, except that an account with none yet keeps none while a story is being told. A read
 * the same as the one in hand is the one in hand, so a re-read that learned nothing lays nothing out again.
 */
export function adoptedRead(
  received: GroupsRead | null,
  adopted: GroupsRead | null,
  storyOpen: boolean,
): GroupsRead | null {
  if (received === null) return adopted;
  if (adopted === null && storyOpen) return null;
  return sameGroups(received, adopted) ? adopted : received;
}

interface Kept {
  readonly scope: AccountScope;
  readonly read: GroupsRead;
}

/**
 * Reads the groups of `scope` while `enabled`, for a map of the systems `systemIds`; `storyOpen` is a formation story being
 * told, and `frontRuns` counts the times the screen has come to the front. Returns the adopted read, looked up and placed, or
 * null while there is none.
 */
export function useReadPlaceGroups(
  scope: AccountScope,
  enabled: boolean,
  systemIds: readonly string[],
  storyOpen: boolean,
  frontRuns: number,
): PlaceGroupsState | null {
  const key = useMemo(() => systemsKey(systemIds), [systemIds]);
  const systems = systemIds.length;
  // What came back last, and what was handed on: two things, so a read can wait for a story to end.
  const [received, setReceived] = useState<Kept | null>(null);
  const [adopted, setAdopted] = useState<Kept | null>(null);
  // Only what was read for this scope counts: an earlier account's groups are gone at once, not an effect later.
  const forScope = (kept: Kept | null): GroupsRead | null => (kept?.scope === scope && enabled ? kept.read : null);
  const readHere = forScope(received);
  const adoptedHere = forScope(adopted);
  const heldIds = useMemo(
    () => new Set(readHere === null ? [] : readHere.stars.map((star) => star.systemId)),
    [readHere],
  );
  // Only a read in hand can lack a star: with none, the mount read is the one on its way, and a return must not send another.
  const lacking = readHere !== null && systemIds.some((id) => !heldIds.has(id));
  const lastRead = useRef<{ scope: AccountScope; key: string; runs: number } | null>(null);
  /** The read in flight. A new read replaces it; only a scope that goes, or a screen that goes, takes it back unanswered. */
  const inFlight = useRef<AbortController | null>(null);
  useEffect(
    () => () => {
      inFlight.current?.abort();
      inFlight.current = null;
      // A read that never came back is wanted again by whoever runs next (a double effect, an account that came back).
      lastRead.current = null;
    },
    [scope, enabled],
  );
  useEffect(() => {
    // A return while the read is still on its way is answered by that read: it is counted, and sends nothing more.
    if (lastRead.current?.scope === scope && inFlight.current !== null) lastRead.current.runs = frontRuns;
    const last = lastRead.current?.scope === scope ? lastRead.current : null;
    const asked = {
      enabled,
      systems,
      key,
      lastKey: last?.key ?? null,
      lacking,
      runs: frontRuns,
      lastRuns: last?.runs ?? null,
    };
    if (!readWanted(asked)) return;
    lastRead.current = { scope, key, runs: frontRuns };
    inFlight.current?.abort();
    const controller = new AbortController();
    inFlight.current = controller;
    void readPlaceGroups(scope, controller.signal).then((answer) => {
      // A failed read is not kept: the last good one stands. An answer for a read that was replaced or a screen that has gone
      // is not heard.
      if (controller.signal.aborted) return;
      if (inFlight.current === controller) inFlight.current = null;
      if (answer.status !== 'ready') return;
      setReceived((before) => ({
        scope,
        read: before?.scope === scope && sameGroups(before.read, answer.groups) ? before.read : answer.groups,
      }));
    });
  }, [scope, enabled, systems, key, lacking, frontRuns]);
  const next = adoptedRead(readHere, adoptedHere, storyOpen);
  // What was handed on is remembered across renders (a story that ends hands the held read on), adjusted while rendering as
  // React asks for a value worked out from the last render's: it settles in one more render.
  if (next !== adoptedHere) setAdopted(next === null ? null : { scope, read: next });
  const shown = next;
  return useMemo(() => {
    const groups = indexGroups(shown);
    return groups === null ? null : { groups, placement: placeGroups(groups.read) };
  }, [shown]);
}
