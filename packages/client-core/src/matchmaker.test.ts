import { ORPCError } from '@orpc/client';
import { QueryClient } from '@tanstack/react-query';
import { describe, expect, it, vi } from 'vitest';
import { problemDetails, type MatchInvite } from '@knowscroll/contracts';
import type { AccountScope } from './account-scope';
import {
  answerMatchInvite,
  INVITE_CLOSED_LINE,
  INVITE_FULL_LINE,
  INVITE_LIMIT_LINE,
  inviteHeadline,
  inviteLine,
  inviteWhoIsIn,
  matchInvitesKey,
  matchmakerKey,
  readMatchInvites,
  ROOM_RESTING_LINE,
  roomOpenedLine,
  readMatchmakerOptIn,
  setMatchmakerOptIn,
} from './matchmaker';

const id = (n: number) => `0199e000-0000-7000-8000-${n.toString(16).padStart(12, '0')}`;
const person = (n: number, name: string) => ({
  kind: 'person' as const,
  personId: id(n),
  handle: `ci.${name.toLowerCase()}`,
  displayName: name,
});
const problem = (code: 'UNPROCESSABLE_REQUEST' | 'SHARING_UNAVAILABLE', status: number) =>
  new ORPCError(code, { status, data: problemDetails(code) });

const optIn = (patch: Record<string, unknown> = {}) => ({
  version: 'matchmaker.v1',
  scope: { accountId: id(2), privacyEpoch: 1 },
  enabled: false,
  notifyOnMatch: true,
  profileClaimed: true,
  ...patch,
});

function scopeOf(api: Record<string, unknown>) {
  const queryClient = new QueryClient();
  const scope = {
    active: true,
    queryClient,
    queryKey: (...parts: readonly (string | number)[]) => ['scope', 'test', ...parts],
    api: { matchmaker: api },
  } as unknown as AccountScope;
  return { scope, queryClient };
}

const invite = (room: Partial<MatchInvite['room']> = {}, patch: Partial<MatchInvite> = {}): MatchInvite => ({
  inviteId: id(40),
  roomId: id(41),
  sentAt: '2026-12-10T21:00:00.000Z',
  expiresAt: '2026-12-13T21:00:00.000Z',
  room: {
    name: 'Black Hole Hours',
    description: 'For five people who keep reading about black holes.',
    look: {
      version: 'station-kit.v1',
      palette: { ground: 'plum', accent: 'lilac', ink: 'cream' },
      emblem: { frame: 'circle', glyph: 'ringed-planet' },
      motif: 'constellation',
      motion: 'twinkle',
      cast: { explainer: 'star', skeptic: 'hourglass' },
    },
    topic: { kind: 'planet', id: 'black-holes', title: 'Black holes' },
    open: false,
    full: false,
    closedToYou: false,
    readers: 5,
    yes: 2,
    yesPeople: [person(1, 'Lena'), person(2, 'Omar')],
    residents: [],
    ...room,
  },
  ...patch,
});

describe('what matching reads and says (V6_P01, V6_P08)', () => {
  it('reads the own opt-in with the version and nothing else', async () => {
    const seen: unknown[] = [];
    const { scope } = scopeOf({
      readOptIn: (input: unknown) => {
        seen.push(input);
        return Promise.resolve(optIn());
      },
    });
    expect(await readMatchmakerOptIn(scope)).toMatchObject({
      enabled: false,
      notifyOnMatch: true,
      profileClaimed: true,
    });
    expect(seen).toEqual([{ version: 'matchmaker.v1' }]);
  });

  it('turns matching on, sends only the switch asked for and keeps what the server said as the opt-in', async () => {
    const seen: unknown[] = [];
    const { scope, queryClient } = scopeOf({
      setOptIn: (input: unknown) => {
        seen.push(input);
        return Promise.resolve(optIn({ enabled: true }));
      },
    });
    queryClient.setQueryData(matchmakerKey(scope), optIn());
    const invalidated = vi.spyOn(queryClient, 'invalidateQueries');
    const outcome = await setMatchmakerOptIn(scope, { enabled: true });
    expect(outcome).toMatchObject({ kind: 'done', optIn: { enabled: true } });
    expect(seen).toEqual([{ version: 'matchmaker.v1', enabled: true }]);
    // What the server said is what the sheet and Settings show next: no second read is needed.
    expect(queryClient.getQueryData(matchmakerKey(scope))).toMatchObject({ enabled: true });
    // The invitations are read again, so a person who just said yes sees a room that was already waiting.
    expect(invalidated).toHaveBeenCalledWith({ queryKey: matchInvitesKey(scope) });
  });

  it('says a person with no claimed profile has to claim one, and no other refusal', async () => {
    const { scope } = scopeOf({ setOptIn: () => Promise.reject(problem('UNPROCESSABLE_REQUEST', 422)) });
    expect(await setMatchmakerOptIn(scope, { enabled: true })).toEqual({ kind: 'needs_profile' });
  });

  it.each([
    [problem('SHARING_UNAVAILABLE', 404), 'unavailable'],
    [new TypeError('fetch failed'), 'offline'],
  ] as const)('classifies a failed change as %#', async (error, kind) => {
    const { scope } = scopeOf({ setOptIn: () => Promise.reject(error) });
    expect(await setMatchmakerOptIn(scope, { notifyOnMatch: false })).toEqual({ kind });
  });
});

describe('the invitations and the answer (V6_P02)', () => {
  it('reads the invitations as the server sent them', async () => {
    const { scope } = scopeOf({
      readInvites: (input: unknown) => {
        expect(input).toEqual({ version: 'matchmaker.v1' });
        return Promise.resolve({
          version: 'matchmaker.v1',
          scope: { accountId: id(2), privacyEpoch: 1 },
          invites: [invite()],
        });
      },
    });
    expect((await readMatchInvites(scope)).map((item) => item.room.name)).toEqual(['Black Hole Hours']);
  });

  it('answers yes with the invitation and the answer, and reports whether the person is in the room', async () => {
    const seen: unknown[] = [];
    const { scope } = scopeOf({
      answerInvite: (input: unknown) => {
        seen.push(input);
        return Promise.resolve({
          version: 'matchmaker.v1',
          scope: { accountId: id(2), privacyEpoch: 1 },
          inviteId: id(40),
          answer: 'yes',
          joined: true,
          roomId: id(41),
        });
      },
    });
    expect(await answerMatchInvite(scope, id(40), 'yes')).toEqual({ kind: 'done', joined: true, roomId: id(41) });
    expect(seen).toEqual([{ version: 'matchmaker.v1', inviteId: id(40), answer: 'yes' }]);
  });

  it('says why a yes did not join, in the word the server gave, and that a "not now" at the limit needs a place', async () => {
    for (const notJoined of ['waiting', 'full', 'closed_to_you'] as const) {
      const { scope } = scopeOf({
        answerInvite: () =>
          Promise.resolve({
            version: 'matchmaker.v1',
            scope: { accountId: id(2), privacyEpoch: 1 },
            inviteId: id(40),
            answer: 'yes',
            joined: false,
            notJoined,
          }),
      });
      expect(await answerMatchInvite(scope, id(40), 'yes')).toEqual({ kind: 'done', joined: false, notJoined });
    }
    // The one refusal a person can act on: leave a room, or answer another invitation.
    const full = scopeOf({ answerInvite: () => Promise.reject(problem('UNPROCESSABLE_REQUEST', 422)) });
    expect(await answerMatchInvite(full.scope, id(40), 'yes')).toEqual({ kind: 'limit_reached' });
  });

  it('says a yes that waits for a second reader has not joined, and that a lapsed invitation is gone', async () => {
    const waiting = scopeOf({
      answerInvite: () =>
        Promise.resolve({
          version: 'matchmaker.v1',
          scope: { accountId: id(2), privacyEpoch: 1 },
          inviteId: id(40),
          answer: 'yes',
          joined: false,
        }),
    });
    expect(await answerMatchInvite(waiting.scope, id(40), 'yes')).toEqual({ kind: 'done', joined: false });
    const gone = scopeOf({ answerInvite: () => Promise.reject(problem('SHARING_UNAVAILABLE', 404)) });
    expect(await answerMatchInvite(gone.scope, id(40), 'no')).toEqual({ kind: 'unavailable' });
  });
});

describe('the invitation card in words (V6_P02)', () => {
  it('counts the readers and those who said yes', () => {
    expect(inviteHeadline(invite().room)).toBe('Matched · 5 readers · 2 said yes');
    expect(inviteHeadline(invite({ yes: 1, yesPeople: [person(1, 'Lena')] }).room)).toBe(
      'Matched · 5 readers · 1 said yes',
    );
    expect(inviteHeadline(invite({ yes: 0, yesPeople: [] }).room)).toBe('Matched · 5 readers');
  });

  it('names who is in and how many are still invited, the reader being one of the readers', () => {
    const lena = [person(1, 'Lena')];
    const trio = [person(1, 'Lena'), person(2, 'Omar'), person(3, 'Kenji')];
    expect(inviteWhoIsIn(invite())).toBe('Lena and Omar are in. 2 more invited.');
    expect(inviteWhoIsIn(invite({ yes: 1, yesPeople: lena }))).toBe('Lena is in. 3 more invited.');
    expect(inviteWhoIsIn(invite({ yes: 0, yesPeople: [] }))).toBe('Nobody has said yes yet. 4 more invited.');
    expect(inviteWhoIsIn(invite({ yes: 3, yesPeople: trio }))).toBe('Lena, Omar and Kenji are in. 1 more invited.');
    // Everyone else is in: the reader is the last one to answer.
    expect(inviteWhoIsIn(invite({ readers: 3 }))).toBe('Lena and Omar are in.');
    // Once the reader said yes they are among those in, and are not "more".
    const said = invite({ yes: 3, yesPeople: [...lena, person(2, 'Omar'), person(9, 'Mira')] }, { answer: 'yes' });
    expect(inviteWhoIsIn(said)).toBe('Lena, Omar and Mira are in. 2 more invited.');
  });
});

describe('what the card says instead of the Join button', () => {
  it('says nothing for a room a yes can join, or one that waits for a second yes', () => {
    expect(inviteLine(invite().room)).toBeUndefined();
    expect(inviteLine(invite({ open: true }).room)).toBeUndefined();
    expect(inviteLine(invite({}, { answer: 'yes' }).room)).toBeUndefined();
  });

  it('says an open room that has no place left is full, and one with a block in it is no longer open to the person', () => {
    expect(inviteLine(invite({ open: true, full: true }).room)).toBe(INVITE_FULL_LINE);
    expect(INVITE_FULL_LINE).toBe('This room is full now.');
    expect(inviteLine(invite({ open: true, closedToYou: true }).room)).toBe(INVITE_CLOSED_LINE);
    expect(INVITE_CLOSED_LINE).toBe('This room is no longer open to you.');
    // A room closed to the person is closed whether or not it is full: the block is the nearer reason, and it says no more.
    expect(inviteLine(invite({ open: true, full: true, closedToYou: true }).room)).toBe(INVITE_CLOSED_LINE);
  });

  it('says what to do at the limit, without naming a number', () => {
    expect(INVITE_LIMIT_LINE).toBe('You are in as many matched rooms as you can be. Leave one to join this one.');
  });
});

describe('an engine room’s own lines (V6_P03)', () => {
  it('says how many readers the room was made for, and nothing for a room that does not say', () => {
    expect(roomOpenedLine(5)).toBe('Room opened · made for 5 readers');
    expect(roomOpenedLine(1)).toBe('Room opened · made for 1 reader');
    expect(roomOpenedLine(undefined)).toBeUndefined();
  });

  it('says a resting room can be woken by writing', () => {
    expect(ROOM_RESTING_LINE).toBe('This room is resting. Write to wake it.');
  });
});
