import { threadStanding, type ThreadStanding } from '@knowscroll/client-core';
import type { ThreadEpisode, ThreadParticipant, ThreadPlace } from '@knowscroll/contracts';

/** A thread of three parts and its people, for the tests of its header and card. */
const id = (n: number) => `0199a000-0000-7000-8000-${n.toString(16).padStart(12, '0')}`;
const person = (n: number, displayName: string) => ({
  kind: 'person' as const,
  personId: id(n),
  handle: displayName.split(' ')[0]!.toLowerCase(),
  displayName,
});
export const asha = person(1, 'Asha Rao');
export const ravi = person(2, 'Ravi Menon');
export const meera = person(3, 'Meera Iyer');
export const kenji = person(4, 'Kenji Mori');
export const devi = person(5, 'Devi Nair');

export const part = (n: number, over: Partial<ThreadEpisode> = {}): ThreadEpisode => ({
  assetId: id(100 + n),
  assetRevision: 1,
  kind: 'scroll',
  part: n,
  title: ['The Moon and the Sun', 'Twice a month', 'Why each coast is different'][n - 1] ?? `Part number ${String(n)}`,
  state: 'ready',
  visited: false,
  ...over,
});
export const three = [part(1), part(2), part(3)];
export const one = (over: Partial<ThreadEpisode> = {}) => part(1, { part: undefined, title: 'Black holes', ...over });

export const at = (who: typeof asha, n: number, state: 'on' | 'finished' = 'on', you = who === asha): ThreadPlace => ({
  person: who,
  you,
  part: n,
  state,
  day: '2026-12-12',
});
/** You and Meera finished Part 1, and Ravi is on Part 2. */
export const places = [at(asha, 1, 'finished'), at(ravi, 2), at(meera, 1, 'finished')];

export const inIt = (who: typeof asha, over: Partial<ThreadParticipant> = {}): ThreadParticipant => ({
  person: who,
  role: 'member',
  joined: true,
  you: who === asha,
  ...over,
});
export const participants = [inIt(ravi, { role: 'starter' }), inIt(asha), inIt(meera)];

export const standingOf = (episodes: readonly ThreadEpisode[], here: readonly ThreadPlace[] = []): ThreadStanding =>
  threadStanding(
    episodes,
    here.find((place) => place.you),
  )!;
