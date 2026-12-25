import { describe, expect, it } from 'vitest';
import type { ThreadEpisode, ThreadParticipant, ThreadPlace } from '@knowscroll/contracts';
import {
  aboutThread,
  movedOn,
  openPartWords,
  partAbout,
  partEndWords,
  partLine,
  partTitle,
  peopleInThread,
  threadStanding,
} from './thread-standing';

const part = (n: number, over: Partial<ThreadEpisode> = {}): ThreadEpisode => ({
  assetId: `0199a000-0000-7000-8000-00000000000${String(n)}`,
  assetRevision: 1,
  kind: 'scroll',
  part: n,
  title: `Part number ${String(n)}`,
  state: 'ready',
  visited: false,
  ...over,
});
const three = [part(1), part(2), part(3)];
const numbers = (standing: ReturnType<typeof threadStanding>) => ({
  before: standing?.before?.part,
  here: standing?.here.part,
  after: standing?.after?.part,
  next: standing?.next?.part,
});

describe('where a person stands in a thread (D-509)', () => {
  it('is the part they are on', () => {
    expect(numbers(threadStanding(three, { part: 2, state: 'on' }))).toEqual({ before: 1, here: 2, after: 3, next: 2 });
  });

  it('is the part after the one they finished', () => {
    const standing = threadStanding(three, { part: 1, state: 'finished' });
    expect(numbers(standing)).toEqual({ before: 1, here: 2, after: 3, next: 2 });
    expect(three.map((episode) => standing?.done(episode))).toEqual([true, false, false]);
  });

  it('has no next part once they finished the last one, which stays theirs', () => {
    expect(numbers(threadStanding(three, { part: 3, state: 'finished' }))).toEqual({
      before: 2,
      here: 3,
      after: undefined,
      next: undefined,
    });
  });

  it('is the first part they have not opened, while the thread has no place of theirs', () => {
    expect(numbers(threadStanding(three, undefined))).toMatchObject({ before: undefined, here: 1, after: 2, next: 1 });
    const opened = [part(1, { visited: true }), part(2), part(3)];
    expect(numbers(threadStanding(opened, undefined))).toMatchObject({ here: 2, next: 2 });
  });

  it('does not take what was opened for what was finished, when they have a place', () => {
    const opened = [part(1, { visited: true }), part(2, { visited: true }), part(3)];
    expect(numbers(threadStanding(opened, { part: 2, state: 'on' }))).toMatchObject({ here: 2, next: 2 });
  });

  it('does not say that a part they skipped is finished, and does not send them back to it', () => {
    const skipped = [part(1), part(2, { visited: true }), part(3, { visited: true })];
    const standing = threadStanding(skipped, { part: 3, state: 'on' });
    expect(numbers(standing)).toMatchObject({ here: 3, next: 3 });
    expect(skipped.map((episode) => standing?.done(episode))).toEqual([false, true, false]);
  });

  it('passes over a part that is gone', () => {
    const gone = [part(1), part(2, { state: 'unavailable' }), part(3)];
    expect(numbers(threadStanding(gone, { part: 1, state: 'finished' }))).toMatchObject({
      before: 2,
      here: 3,
      next: 3,
    });
  });

  it('is the last part, with nothing to open, when every part is gone', () => {
    const gone = three.map((episode) => ({ ...episode, state: 'unavailable' as const }));
    expect(numbers(threadStanding(gone, undefined))).toEqual({ before: 2, here: 3, after: undefined, next: undefined });
  });

  it('works for one Scroll and for many parts', () => {
    const one = [part(1, { part: undefined })];
    expect(threadStanding(one, undefined)).toMatchObject({
      here: one[0],
      before: undefined,
      after: undefined,
      next: one[0],
    });
    const twelve = Array.from({ length: 12 }, (_, index) => ({ ...part(1), part: index + 1 }));
    expect(numbers(threadStanding(twelve, { part: 11, state: 'finished' }))).toMatchObject({
      before: 11,
      here: 12,
      after: undefined,
    });
    expect(threadStanding([], undefined)).toBeUndefined();
  });

  it('says what its button opens', () => {
    expect(openPartWords(part(2))).toBe('Read Part 2');
    expect(openPartWords(part(2, { kind: 'reel' }))).toBe('Watch Part 2');
    expect(openPartWords(part(1, { part: undefined }))).toBe('Read it');
  });
});

const person = (n: number, displayName: string) => ({
  kind: 'person' as const,
  personId: `0199b000-0000-7000-8000-00000000000${String(n)}`,
  handle: displayName.toLowerCase(),
  displayName,
});
const place = (who: ReturnType<typeof person>, at: number, state: 'on' | 'finished', you = false): ThreadPlace => ({
  person: who,
  you,
  part: at,
  state,
  day: '2026-12-12',
});
const asha = person(1, 'Asha Rao');
const ravi = person(2, 'Ravi Menon');
const meera = person(3, 'Meera Iyer');

describe('the line under a part on the thread card (D-509)', () => {
  const lines = (episodes: readonly ThreadEpisode[], places: readonly ThreadPlace[]) => {
    const standing = threadStanding(
      episodes,
      places.find((entry) => entry.you),
    )!;
    return episodes.map((episode) => partLine(episode, standing, places));
  };

  it('says who finished it, who is on it, what comes next for you, and where nobody is', () => {
    const places = [place(asha, 1, 'finished', true), place(ravi, 2, 'on'), place(meera, 1, 'finished')];
    expect(lines(three, places)).toEqual([
      'You and Meera Iyer finished',
      'Next for you · Ravi Menon is on it',
      'Nobody yet',
    ]);
  });

  it('says that you are on a part, alone or with others, you first', () => {
    const on = place(asha, 2, 'on', true);
    expect(lines(three, [on])[1]).toBe('You are on it');
    expect(lines(three, [place(ravi, 2, 'on'), on])[1]).toBe('You and Ravi Menon are on it');
    expect(lines(three, [place(meera, 2, 'finished'), place(ravi, 2, 'on'), on])[1]).toBe(
      'You and Ravi Menon are on it · Meera Iyer finished',
    );
  });

  it('says in words what the check says: a part you opened, when your place is past it or does not show', () => {
    const opened = [part(1, { visited: true }), part(2), part(3)];
    expect(lines(opened, [place(asha, 2, 'on', true)])[0]).toBe('You opened it');
    expect(lines(opened, [place(ravi, 1, 'finished')])).toEqual([
      'You opened it · Ravi Menon finished',
      'Next for you',
      'Nobody yet',
    ]);
  });

  it('does not say "nobody yet" of a part that somebody is already past', () => {
    expect(lines(three, [place(ravi, 3, 'on')])).toEqual([
      'Next for you',
      'Nobody is on it now',
      'Ravi Menon is on it',
    ]);
  });

  it('says that a part is gone, and nothing about who was there', () => {
    const gone = [part(1), part(2, { state: 'unavailable' }), part(3)];
    expect(lines(gone, [place(ravi, 2, 'on')])[1]).toBe('This isn’t available any more');
  });

  it('says what the one thing is in a thread about one thing', () => {
    const one = (over: Partial<ThreadEpisode>) => lines([part(1, { part: undefined, ...over })], [])[0];
    expect(one({})).toBe('A Scroll');
    expect(one({ kind: 'reel', visited: true })).toBe('A Reel · You opened it');
  });

  it('names a part by its number and title, and one thing by its title', () => {
    expect(partTitle(part(2, { title: 'Twice a month' }))).toBe('Part 2 · Twice a month');
    expect(partTitle(part(2, { part: undefined, title: 'Black holes' }))).toBe('Black holes');
  });
});

describe('what a thread is, in one line (D-509)', () => {
  it('is a series with its parts, or the one thing', () => {
    expect(aboutThread('series', three)).toBe('A series · 3 parts');
    expect(aboutThread('series', [part(1)])).toBe('A series · 1 part');
    expect(aboutThread('single', [part(1, { part: undefined })])).toBe('A Scroll');
    expect(aboutThread('single', [part(1, { part: undefined, kind: 'reel' })])).toBe('A Reel');
  });

  it('names the people in it, you first, and not who has yet to answer', () => {
    const member = (who: ReturnType<typeof person>, over: Partial<ThreadParticipant> = {}): ThreadParticipant => ({
      person: who,
      role: 'member',
      joined: true,
      you: false,
      ...over,
    });
    expect(
      peopleInThread([
        member(ravi, { role: 'starter' }),
        member(asha, { you: true }),
        member(meera, { joined: false }),
      ]),
    ).toBe('You and Ravi Menon');
    expect(peopleInThread([member(ravi), member(meera), member(asha, { you: true })])).toBe(
      'You, Ravi Menon and Meera Iyer',
    );
  });
});

describe('a friend who moves on while the thread is open (D-509)', () => {
  const who = (n: number, displayName: string) => ({
    kind: 'person' as const,
    personId: `0199a000-0000-7000-8000-0000000000a${String(n)}`,
    handle: `ci.${String(n)}`,
    displayName,
  });
  const [ravi, meera, asha] = [who(1, 'Ravi'), who(2, 'Meera'), who(3, 'Asha')];
  const at = (person: typeof ravi, on: number, state: 'on' | 'finished' = 'on', you = false): ThreadPlace => ({
    person,
    you,
    part: on,
    state,
    day: '2026-12-12',
  });

  it('is told with the part they are on now', () => {
    expect(movedOn([at(ravi, 2, 'finished'), at(meera, 1)], [at(ravi, 3), at(meera, 1)])).toEqual({
      people: [ravi],
      part: 3,
      words: 'Ravi moved on to Part 3',
    });
  });

  it('is one line for two friends who are on the same part now', () => {
    const both = movedOn([at(ravi, 1), at(meera, 1)], [at(ravi, 2), at(meera, 2)]);
    expect(both?.words).toBe('Ravi and Meera moved on to Part 2');
  });

  it('is about the furthest part when two friends moved to different ones', () => {
    expect(movedOn([at(ravi, 1), at(meera, 1)], [at(ravi, 2), at(meera, 3)])?.words).toBe('Meera moved on to Part 3');
  });

  it.each([
    ['nobody moved', [at(ravi, 2)], [at(ravi, 2)]],
    ['they finished the part they were on', [at(ravi, 2)], [at(ravi, 2, 'finished')]],
    ['they went back', [at(ravi, 3)], [at(ravi, 2)]],
    ['they show where they are from now on', [], [at(ravi, 2)]],
    ['they hide it from now on', [at(ravi, 2)], []],
    ['it is the person themself', [at(asha, 1, 'on', true)], [at(asha, 2, 'on', true)]],
  ])('is nothing when %s', (_why, before, after) => {
    expect(movedOn(before, after)).toBeUndefined();
  });
});

describe('a part on its own sheet, and its end (D-509)', () => {
  it('says what it is', () => {
    expect(partAbout(part(2), 3)).toBe('Part 2 of 3 · Scroll');
    expect(partAbout(part(2, { kind: 'reel' }), 3)).toBe('Part 2 of 3 · Reel');
    expect(partAbout(part(1, { part: undefined }), 1)).toBe('A Scroll');
  });

  it('says who else is there, and what the thread can see', () => {
    const line = (others: string[], thread: 'sees' | 'hidden' | 'unknown' = 'sees') =>
      partEndWords({ part: 2, others, thread, last: false });
    expect(line(['Ravi'])).toBe('Ravi is here too. The thread can see you finished Part 2.');
    expect(line(['Ravi', 'Meera'])).toBe('Ravi and Meera are here too. The thread can see you finished Part 2.');
    expect(line([])).toBe('The thread can see you finished Part 2.');
    expect(line(['Ravi'], 'hidden')).toBe('You hide where you are, so the thread isn’t told you finished Part 2.');
    expect(partEndWords({ part: 3, others: [], thread: 'sees', last: true })).toBe(
      'The thread can see you finished Part 3. That was the last part.',
    );
  });

  it('claims nothing about the thread until it was told', () => {
    expect(partEndWords({ part: 2, others: ['Ravi'], thread: 'unknown', last: false })).toBe('Ravi is here too.');
    expect(partEndWords({ part: 2, others: [], thread: 'unknown', last: false })).toBe('');
    expect(partEndWords({ part: 3, others: [], thread: 'unknown', last: true })).toBe('That was the last part.');
  });
});
