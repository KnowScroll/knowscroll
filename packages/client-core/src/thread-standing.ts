import type { PublicPersonRef, ThreadEpisode, ThreadParticipant, ThreadPlace } from '@knowscroll/contracts';
import { joinNames } from './party-lines';

/** Where a person stands in a thread, for its header and its card (D-509). */
export interface ThreadStanding {
  /** The part that is theirs now: the one they are on, or the one that comes next for them. */
  readonly here: ThreadEpisode;
  readonly before: ThreadEpisode | undefined;
  readonly after: ThreadEpisode | undefined;
  /** What the round button opens. Nothing once no part is left for them. */
  readonly next: ThreadEpisode | undefined;
  /** Whether a part has their check: they opened it and their place is past it. Without a place, they opened it. */
  readonly done: (episode: ThreadEpisode) => boolean;
}

type Place = Pick<ThreadPlace, 'part' | 'state'>;

const open = (episode: ThreadEpisode): boolean => episode.state !== 'unavailable';

/**
 * A person's own place says it: on a part, that part is theirs; finished with one, the next is. Without a place (they hide
 * it, their recording is paused, or the thread is about one thing) it is the first they have not opened. A part that is gone
 * is passed over. A thread with nothing in it has no standing.
 */
export function threadStanding(episodes: readonly ThreadEpisode[], own: Place | undefined): ThreadStanding | undefined {
  /** Their place is past it, so it is not what comes next. They may have skipped it, so it is not said to be finished. */
  const passed = ({ part, visited }: ThreadEpisode): boolean => {
    if (own === undefined || part === undefined) return visited;
    return part < own.part || (part === own.part && own.state === 'finished');
  };
  const done = (episode: ThreadEpisode): boolean =>
    passed(episode) && (episode.visited || (episode.part !== undefined && episode.part === own?.part));
  const next = episodes.find((episode) => open(episode) && !passed(episode));
  const here = next ?? episodes.findLast(open) ?? episodes.at(-1);
  if (here === undefined) return undefined;
  const at = episodes.indexOf(here);
  return { here, before: episodes[at - 1], after: episodes[at + 1], next, done };
}

/** "Read Part 2", "Watch Part 1"; where there are no parts, "Read it" and "Watch it". */
export function openPartWords(episode: Pick<ThreadEpisode, 'kind' | 'part'>): string {
  const verb = episode.kind === 'reel' ? 'Watch' : 'Read';
  return episode.part === undefined ? `${verb} it` : `${verb} Part ${String(episode.part)}`;
}

/** "Part 2 · Twice a month"; where there are no parts, the title. */
export const partTitle = (episode: Pick<ThreadEpisode, 'part' | 'title'>): string =>
  episode.part === undefined ? episode.title : `Part ${String(episode.part)} · ${episode.title}`;

const youFirst = <T extends { readonly you: boolean }>(entries: readonly T[]): readonly T[] =>
  entries.toSorted((a, b) => Number(b.you) - Number(a.you));
const namesOf = (entries: readonly Pick<ThreadPlace, 'you' | 'person'>[]): string[] =>
  youFirst(entries).map(({ you, person }) => (you ? 'You' : person.displayName));

/**
 * The line under a part: whether it comes next for the person, who is on it and who finished it, from what each of them
 * shares (D-065). It never says "watching". A check is said in words too: a part they opened and are past. A shared place
 * is only the furthest one, so of a part that somebody is past it says that nobody is on it now, and not "nobody yet".
 */
export function partLine(episode: ThreadEpisode, standing: ThreadStanding, places: readonly ThreadPlace[]): string {
  if (!open(episode)) return 'This isn’t available any more';
  const there = places.filter((place) => place.part === episode.part);
  const on = there.filter((place) => place.state === 'on');
  const finished = there.filter((place) => place.state === 'finished');
  const yours = there.some((place) => place.you);
  const one = on.length === 1 && !on[0]!.you;
  const said = [
    episode.part !== undefined ? undefined : episode.kind === 'reel' ? 'A Reel' : 'A Scroll',
    episode.part !== undefined && episode === standing.next && !yours ? 'Next for you' : undefined,
    standing.done(episode) && !yours ? 'You opened it' : undefined,
    on.length === 0 ? undefined : `${joinNames(namesOf(on))} ${one ? 'is' : 'are'} on it`,
    finished.length === 0 ? undefined : `${joinNames(namesOf(finished))} finished`,
  ].filter((words) => words !== undefined);
  if (said.length > 0) return said.join(' · ');
  return places.some((place) => place.part > (episode.part ?? 0)) ? 'Nobody is on it now' : 'Nobody yet';
}

/** "A series · 3 parts", "A Scroll" or "A Reel". */
export function aboutThread(sequence: 'single' | 'series', episodes: readonly ThreadEpisode[]): string {
  if (sequence === 'single') return episodes[0]?.kind === 'reel' ? 'A Reel' : 'A Scroll';
  return `A series · ${String(episodes.length)} ${episodes.length === 1 ? 'part' : 'parts'}`;
}

/** "You, Ravi Menon and Meera Iyer": who is in the thread. Somebody who has not answered is not in it yet. */
export const peopleInThread = (participants: readonly ThreadParticipant[]): string =>
  joinNames(namesOf(participants.filter(({ joined }) => joined)));

/** Friends who are on a later part than they were a moment ago, for a line that is said once and kept nowhere (D-509). */
export interface MovedOn {
  readonly people: readonly PublicPersonRef[];
  readonly part: number;
  /** "Ravi Menon moved on to Part 3". */
  readonly words: string;
}

/**
 * Who moved on between two readings of a thread's places. Only somebody who was seen on an earlier part counts, so showing
 * one's place again is no move. When friends moved to different parts it is about the furthest one.
 */
export function movedOn(before: readonly ThreadPlace[], after: readonly ThreadPlace[]): MovedOn | undefined {
  const moved = after.filter(({ you, person, part }) => {
    const was = before.find((place) => place.person.personId === person.personId);
    return !you && was !== undefined && part > was.part;
  });
  if (moved.length === 0) return undefined;
  const part = Math.max(...moved.map((place) => place.part));
  const people = moved.filter((place) => place.part === part).map(({ person }) => person);
  const names = joinNames(people.map(({ displayName }) => displayName));
  return { people, part, words: `${names} moved on to Part ${String(part)}` };
}

/** "Part 2 of 3 · Scroll"; where there are no parts, "A Scroll". */
export function partAbout({ part, kind }: Pick<ThreadEpisode, 'part' | 'kind'>, total: number): string {
  const what = kind === 'reel' ? 'Reel' : 'Scroll';
  return part === undefined ? `A ${what}` : `Part ${String(part)} of ${String(total)} · ${what}`;
}

/**
 * What stands under "You finished" (D-153): who else is on the part, what the thread sees, and that no part is left. While it is
 * `unknown` whether the thread was told, it claims nothing.
 */
export function partEndWords({
  part,
  others,
  thread,
  last,
}: {
  readonly part: number;
  readonly others: readonly string[];
  readonly thread: 'sees' | 'hidden' | 'unknown';
  readonly last: boolean;
}): string {
  const said =
    thread === 'hidden'
      ? [`You hide where you are, so the thread isn’t told you finished Part ${String(part)}.`]
      : [
          ...(others.length === 0 ? [] : [`${joinNames(others)} ${others.length === 1 ? 'is' : 'are'} here too.`]),
          ...(thread === 'sees' ? [`The thread can see you finished Part ${String(part)}.`] : []),
        ];
  return [...said, ...(last ? ['That was the last part.'] : [])].join(' ');
}
