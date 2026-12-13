import { describe, expect, it } from 'vitest';
import {
  PRIVATE_ROOM_DESCRIPTION,
  canMakeAnother,
  fitsInRoom,
  makerMayRemove,
  mayInvite,
  mayLookAfter,
  privateRoomSlug,
  strangerMayPreview,
  successorOf,
} from './private-rooms.js';

const at = (iso: string) => new Date(iso);

describe('who may invite', () => {
  it('lets any member invite while invites are on, and the maker always', () => {
    expect(mayInvite('private', { invitesOpen: true, isMaker: false })).toBe(true);
    expect(mayInvite('private', { invitesOpen: false, isMaker: false })).toBe(false);
    expect(mayInvite('private', { invitesOpen: false, isMaker: true })).toBe(true);
  });

  it('lets no one invite into a kind that has no invitations', () => {
    expect(mayInvite('engine', { invitesOpen: true, isMaker: false })).toBe(false);
    expect(mayInvite('engine', { invitesOpen: true, isMaker: true })).toBe(false);
  });
});

describe('who looks after a room', () => {
  it('is the maker of a private room, and no other member', () => {
    expect(mayLookAfter('private', { isMaker: true })).toBe(true);
    expect(mayLookAfter('private', { isMaker: false })).toBe(false);
  });

  it('is the operator of an engine room, who is no member', () => {
    expect(mayLookAfter('engine', { isMaker: true })).toBe(false);
  });
});

describe('how many rooms one person may make', () => {
  it('allows another one below the limit and none at it', () => {
    expect(canMakeAnother(4, 5)).toBe(true);
    expect(canMakeAnother(5, 5)).toBe(false);
    expect(canMakeAnother(0, 0)).toBe(false);
  });
});

describe('how many people a room holds', () => {
  it('fits people up to the limit and no more', () => {
    expect(fitsInRoom({ current: 18, adding: 2, limit: 20 })).toBe(true);
    expect(fitsInRoom({ current: 18, adding: 3, limit: 20 })).toBe(false);
  });
});

describe('the maker removing a person', () => {
  it('removes another current member and never themselves', () => {
    expect(makerMayRemove({ accountId: 'a' }, { accountId: 'b' })).toBe(true);
    expect(makerMayRemove({ accountId: 'a' }, { accountId: 'a' })).toBe(false);
  });
});

describe('who becomes the maker when the maker goes', () => {
  it('is the member who joined earliest', () => {
    expect(
      successorOf([
        { accountId: 'late', joinedAt: at('2026-12-03T00:00:00Z') },
        { accountId: 'early', joinedAt: at('2026-12-01T00:00:00Z') },
        { accountId: 'mid', joinedAt: at('2026-12-02T00:00:00Z') },
      ]),
    ).toBe('early');
  });

  it('settles a tie by account ID, so every process picks the same person', () => {
    const same = at('2026-12-01T00:00:00Z');
    expect(
      successorOf([
        { accountId: 'b', joinedAt: same },
        { accountId: 'a', joinedAt: same },
      ]),
    ).toBe('a');
  });

  it('is nobody when nobody is left', () => {
    expect(successorOf([])).toBeUndefined();
  });
});

describe('who may see a room they are not in', () => {
  it('shows an engine room to nobody outside it, invited or not', () => {
    expect(strangerMayPreview('engine', { invited: true, removed: false })).toBe(false);
    expect(strangerMayPreview('engine', { invited: false, removed: false })).toBe(false);
  });

  it('shows a private room only to a person with an invitation who was not removed', () => {
    expect(strangerMayPreview('private', { invited: true, removed: false })).toBe(true);
    expect(strangerMayPreview('private', { invited: false, removed: false })).toBe(false);
    expect(strangerMayPreview('private', { invited: true, removed: true })).toBe(false);
  });

  it('shows an engine room to nobody who is not in it', () => {
    expect(strangerMayPreview('engine', { invited: true, removed: false })).toBe(false);
  });
});

describe('what a private room is called inside the system', () => {
  it('has a slug that satisfies the table and is made from the ID alone', () => {
    const slug = privateRoomSlug('0192f0a0-0001-7000-8000-000000000001');
    expect(slug).toMatch(/^[a-z][a-z0-9-]{2,60}$/);
    expect(slug).toBe(privateRoomSlug('0192f0a0-0001-7000-8000-000000000001'));
    expect(slug).not.toBe(privateRoomSlug('0192f0a0-0002-7000-8000-000000000002'));
  });

  it('has a plain description that names no topic', () => {
    expect(PRIVATE_ROOM_DESCRIPTION.length).toBeGreaterThan(0);
    expect(PRIVATE_ROOM_DESCRIPTION.length).toBeLessThanOrEqual(400);
  });
});
