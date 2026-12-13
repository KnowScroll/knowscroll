import { ORPCError } from '@orpc/client';
import { describe, expect, it } from 'vitest';
import { problemDetails, type RoomMembers } from '@knowscroll/contracts';
import type { AccountScope } from './account-scope';
import { createRoomMembers, joinedWords, lastHereWords, peopleNotHere } from './room-members';

const id = (n: number) => `0199d000-0000-7000-8000-${n.toString(16).padStart(12, '0')}`;
const roomId = id(1);
const person = (n: number, name: string) => ({
  kind: 'person' as const,
  personId: id(n),
  handle: `ci.${name.toLowerCase()}`,
  displayName: name,
});
const forbidden = () =>
  new ORPCError('SHARING_UNAVAILABLE', { status: 403, data: problemDetails('SHARING_UNAVAILABLE') });
let counter = 100;
const newId = () => id(counter++);

type Ready = Extract<RoomMembers, { status: 'ready' }>;
const ready = (patch: Partial<Ready> = {}): Ready => ({
  version: 'rooms.v1',
  readId: id(9),
  scope: { accountId: id(2), privacyEpoch: 1 },
  status: 'ready',
  roomId,
  here: [
    { person: person(10, 'Mira'), you: true },
    { person: person(11, 'Lena'), you: false },
  ],
  notHere: [
    { person: person(12, 'Omar'), lastHere: { kind: 'last_night' } },
    { person: person(13, 'Kenji'), lastHere: { kind: 'days', days: 2 } },
    { person: person(14, 'Sana') },
  ],
  residents: [
    {
      residentId: 'r1',
      role: 'explainer',
      colour: 'sun',
      name: 'Vega',
      label: 'AI · Explainer',
      blurb: 'Explores ideas with you',
    },
  ],
  memberCount: 6,
  ...patch,
});

function scopeOf(read: () => Promise<unknown>) {
  const calls: unknown[] = [];
  return {
    active: true,
    api: {
      rooms: {
        people: (input: unknown) => {
          calls.push(input);
          return read();
        },
      },
    },
    calls,
  } as unknown as AccountScope & { calls: unknown[] };
}

describe('how long ago someone was last here, in words', () => {
  it.each([
    [{ kind: 'today_hours', hours: 3 }, 'here 3 h ago'],
    [{ kind: 'today_hours', hours: 23 }, 'here 23 h ago'],
    [{ kind: 'last_night' }, 'here last night'],
    [{ kind: 'days', days: 1 }, 'here yesterday'],
    [{ kind: 'days', days: 2 }, 'here 2 days ago'],
    [{ kind: 'weeks', weeks: 1 }, 'here last week'],
    [{ kind: 'weeks', weeks: 3 }, 'here 3 weeks ago'],
    [{ kind: 'long_ago' }, 'here a while ago'],
  ] as const)('%j reads "%s"', (lastHere, words) => {
    expect(lastHereWords(lastHere)).toBe(words);
  });

  it('says nothing for a member who never opened the room', () => {
    expect(lastHereWords(undefined)).toBeUndefined();
  });
});

describe('when someone joined, in words (V6_P07)', () => {
  // Local times, as a person lives them: Saturday 12 December 2026, ten in the morning.
  const now = new Date(2026, 11, 12, 10, 0);
  const at = (month: number, day: number, hour = 21, year = 2026) => new Date(year, month, day, hour, 2).toISOString();

  it.each([
    [at(11, 12, 8), 'joined today'],
    [at(11, 11), 'joined yesterday'],
    [at(11, 10), 'joined Thursday'],
    [at(11, 6), 'joined Sunday'],
  ])('%s within the week names the weekday: "%s"', (joinedAt, words) => {
    expect(joinedWords(joinedAt, now)).toBe(words);
  });

  it('says a date from a week on, with the year only when it is not this one', () => {
    expect(joinedWords(at(11, 5), now)).toBe('joined 5 Dec');
    expect(joinedWords(at(10, 2), now)).toBe('joined 2 Nov');
    expect(joinedWords(at(11, 30, 21, 2025), now)).toBe('joined 30 Dec 2025');
  });

  it('says nothing for a room that does not say, a time in the future, or a time that is not one', () => {
    expect(joinedWords(undefined, now)).toBeUndefined();
    expect(joinedWords(at(11, 13), now)).toBe('joined today');
    expect(joinedWords('not a time', now)).toBeUndefined();
  });
});

describe('the members the mention picker offers', () => {
  it('is the current members who are not here now, and nobody in a room too big to list', () => {
    const view = ready();
    expect(peopleNotHere(view).map((entry) => entry.displayName)).toEqual(['Omar', 'Kenji', 'Sana']);
    const { notHere: _unlisted, ...big } = view;
    expect(peopleNotHere(big)).toEqual([]);
    expect(peopleNotHere(undefined)).toEqual([]);
  });
});

describe('reading the people', () => {
  it('reads who is here, who is not and who lives here', async () => {
    const scope = scopeOf(() => Promise.resolve(ready()));
    const controller = createRoomMembers({ scope, roomId, newId });
    expect(controller.getState().phase).toBe('loading');
    await controller.load();
    expect(controller.getState()).toMatchObject({ phase: 'ready', offline: false });
    expect(controller.getState().view?.here[0]?.you).toBe(true);
    expect(scope.calls[0]).toMatchObject({ roomId });
  });

  it('says a room the person is not in is unavailable, and keeps the last answer when the network drops', async () => {
    const gone = createRoomMembers({ scope: scopeOf(() => Promise.reject(forbidden())), roomId, newId });
    await gone.load();
    expect(gone.getState().phase).toBe('unavailable');
    let reachable = true;
    const flaky = createRoomMembers({
      scope: scopeOf(() => (reachable ? Promise.resolve(ready()) : Promise.reject(new Error('net')))),
      roomId,
      newId,
    });
    await flaky.load();
    reachable = false;
    await flaky.load();
    expect(flaky.getState()).toMatchObject({ phase: 'ready', offline: true });
    expect(flaky.getState().view?.memberCount).toBe(6);
  });
});
