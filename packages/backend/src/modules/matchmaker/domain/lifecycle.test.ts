import { describe, expect, it } from 'vitest';
import {
  DAY_MS,
  answerPlan,
  canTakePlace,
  holdsPlace,
  inviteWindow,
  opensNow,
  readyToOpen,
  seatsToFill,
  type InviteFacts,
} from './lifecycle.js';

const now = new Date('2026-12-12T21:30:00Z');
const invite = (changes: Partial<InviteFacts> = {}): InviteFacts => ({
  answer: undefined,
  joined: false,
  expiresAt: new Date(now.getTime() + DAY_MS),
  ...changes,
});

describe('how long an invitation lasts', () => {
  it('is the days the setting says, from the moment it is sent', () => {
    const window = inviteWindow(now, 3);
    expect(window.sentAt).toEqual(now);
    expect(window.expiresAt).toEqual(new Date(now.getTime() + 3 * DAY_MS));
  });
});

describe('what an answer does', () => {
  it('records a first answer and does nothing for the same answer again', () => {
    expect(answerPlan({ invite: invite(), wanted: 'yes', now })).toBe('record');
    expect(answerPlan({ invite: invite(), wanted: 'no', now })).toBe('record');
    expect(answerPlan({ invite: invite({ answer: 'yes' }), wanted: 'yes', now })).toBe('same');
    expect(answerPlan({ invite: invite({ answer: 'no' }), wanted: 'no', now })).toBe('same');
  });

  it('lets a "not now" become a yes while the invitation lasts, and never takes a yes back', () => {
    expect(answerPlan({ invite: invite({ answer: 'no' }), wanted: 'yes', now })).toBe('record');
    expect(answerPlan({ invite: invite({ answer: 'yes' }), wanted: 'no', now })).toBe('refuse');
  });

  it('refuses any answer once the invitation has lapsed, even the same one', () => {
    const lapsed = invite({ expiresAt: new Date(now.getTime() - 1) });
    expect(answerPlan({ invite: lapsed, wanted: 'yes', now })).toBe('refuse');
    expect(answerPlan({ invite: { ...lapsed, answer: 'yes' }, wanted: 'yes', now })).toBe('refuse');
    expect(answerPlan({ invite: invite({ expiresAt: now }), wanted: 'yes', now })).toBe('refuse');
  });
});

describe('opening a room', () => {
  it('opens at the number of yeses and not before', () => {
    expect(opensNow({ yes: 1, openAt: 2 })).toBe(false);
    expect(opensNow({ yes: 2, openAt: 2 })).toBe(true);
    expect(opensNow({ yes: 5, openAt: 2 })).toBe(true);
  });

  it('is ready when enough said yes and one of them is not yet a member', () => {
    expect(readyToOpen({ yes: 2, notJoined: 2, openAt: 2 })).toBe(true);
    expect(readyToOpen({ yes: 3, notJoined: 1, openAt: 2 })).toBe(true);
    expect(readyToOpen({ yes: 3, notJoined: 0, openAt: 2 })).toBe(false);
    expect(readyToOpen({ yes: 1, notJoined: 1, openAt: 2 })).toBe(false);
  });
});

describe('the places an invitation holds', () => {
  it('holds one among the person’s engine rooms while it waits, or while a yes waits for the room to open', () => {
    expect(holdsPlace({ invite: invite(), now })).toBe(true);
    expect(holdsPlace({ invite: invite({ answer: 'yes' }), now })).toBe(true);
  });

  it('holds none once answered no, joined (the membership counts then) or lapsed', () => {
    expect(holdsPlace({ invite: invite({ answer: 'no' }), now })).toBe(false);
    expect(holdsPlace({ invite: invite({ answer: 'yes', joined: true }), now })).toBe(false);
    expect(holdsPlace({ invite: invite({ expiresAt: new Date(now.getTime() - 1) }), now })).toBe(false);
  });
});

describe('topping up', () => {
  it('invites as many as the room is short of its minimum, counting people already invited', () => {
    expect(seatsToFill({ members: 3, waiting: 0, minGroup: 4 })).toBe(1);
    expect(seatsToFill({ members: 3, waiting: 1, minGroup: 4 })).toBe(0);
    expect(seatsToFill({ members: 2, waiting: 0, minGroup: 4 })).toBe(2);
    expect(seatsToFill({ members: 4, waiting: 0, minGroup: 4 })).toBe(0);
  });
});

describe('taking a place back', () => {
  it('is allowed while the rooms a person is in and the invitations that wait stay below the limit', () => {
    expect(canTakePlace({ engineRooms: 2, waitingElsewhere: 0, maxEngineRooms: 3 })).toBe(true);
    expect(canTakePlace({ engineRooms: 1, waitingElsewhere: 1, maxEngineRooms: 3 })).toBe(true);
    expect(canTakePlace({ engineRooms: 2, waitingElsewhere: 1, maxEngineRooms: 3 })).toBe(false);
    expect(canTakePlace({ engineRooms: 3, waitingElsewhere: 0, maxEngineRooms: 3 })).toBe(false);
  });
});
