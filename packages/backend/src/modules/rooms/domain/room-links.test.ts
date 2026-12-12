import { describe, expect, it } from 'vitest';
import {
  ENDED_LINK_KEEP_MS,
  endedLinkCutoff,
  judgeLink,
  linkExpiry,
  linkState,
  linkWorks,
  linksToTakeBack,
  type LinkFacts,
} from './room-links.js';

const now = new Date('2026-12-12T10:00:00Z');
const later = (ms: number) => new Date(now.getTime() + ms);

/** A link that can be used by a person who may use it, in a private room that has room. */
const usable = (overrides: Partial<LinkFacts> = {}): LinkFacts => ({
  now,
  expiresAt: later(60_000),
  revokedAt: null,
  roomKind: 'private',
  roomStatus: 'open',
  makerIsMember: true,
  makerMadeRoom: false,
  invitesOpen: true,
  holderRemoved: false,
  holderHasProfile: true,
  blockedEitherWay: false,
  full: false,
  ...overrides,
});

describe('the life of a link', () => {
  it('is active until its time is up or it is taken back', () => {
    expect(linkState({ revokedAt: null, expiresAt: later(1) }, now)).toBe('active');
    expect(linkState({ revokedAt: null, expiresAt: now }, now)).toBe('expired');
    expect(linkState({ revokedAt: null, expiresAt: later(-1) }, now)).toBe('expired');
    expect(linkState({ revokedAt: later(-5), expiresAt: later(1) }, now)).toBe('revoked');
    // Taken back and past its time: it was taken back.
    expect(linkState({ revokedAt: later(-5), expiresAt: later(-1) }, now)).toBe('revoked');
  });

  it('ends a number of days after it was made', () => {
    expect(linkExpiry(now, 7).toISOString()).toBe('2026-12-19T10:00:00.000Z');
    expect(linkExpiry(now, 1).toISOString()).toBe('2026-12-13T10:00:00.000Z');
  });

  it('keeps an ended link for thirty days so its holder is told it ended', () => {
    expect(ENDED_LINK_KEEP_MS).toBe(30 * 24 * 60 * 60 * 1000);
    expect(endedLinkCutoff(now).toISOString()).toBe('2026-11-12T10:00:00.000Z');
  });
});

describe('which links are taken back', () => {
  it('is every link of the room for its maker, and only the member’s own for anyone else', () => {
    expect(linksToTakeBack({ isRoomMaker: true })).toBe('all');
    expect(linksToTakeBack({ isRoomMaker: false })).toBe('own');
  });
});

describe('whether a link works now', () => {
  const room = { invitesOpen: true, makerAccountId: 'maker' };
  const link = { createdByAccountId: 'member', revokedAt: null, expiresAt: later(60_000) };

  it('works until it ran out or was taken back', () => {
    expect(linkWorks(link, room, now)).toBe(true);
    expect(linkWorks({ ...link, expiresAt: now }, room, now)).toBe(false);
    expect(linkWorks({ ...link, revokedAt: later(-1) }, room, now)).toBe(false);
  });

  it('stops for a member’s link while invites are off, and never for the maker’s', () => {
    expect(linkWorks(link, { ...room, invitesOpen: false }, now)).toBe(false);
    expect(linkWorks({ ...link, createdByAccountId: 'maker' }, { ...room, invitesOpen: false }, now)).toBe(true);
  });
});

describe('whether a link lets its holder in', () => {
  it('lets in a person who may use it', () => {
    expect(judgeLink(usable())).toBe('usable');
  });

  it('says the same unavailable for a room that is not private, not open, or a holder who may not come in', () => {
    expect(judgeLink(usable({ roomKind: 'library' }))).toBe('unavailable');
    expect(judgeLink(usable({ roomKind: 'engine' }))).toBe('unavailable');
    expect(judgeLink(usable({ roomStatus: 'paused' }))).toBe('unavailable');
    expect(judgeLink(usable({ roomStatus: 'closed' }))).toBe('unavailable');
    expect(judgeLink(usable({ holderRemoved: true }))).toBe('unavailable');
    expect(judgeLink(usable({ holderHasProfile: false }))).toBe('unavailable');
    expect(judgeLink(usable({ blockedEitherWay: true }))).toBe('unavailable');
  });

  it('says a link ended exactly how it ended', () => {
    expect(judgeLink(usable({ revokedAt: later(-1) }))).toBe('link_revoked');
    expect(judgeLink(usable({ expiresAt: now }))).toBe('link_expired');
    expect(judgeLink(usable({ revokedAt: later(-1), expiresAt: later(-5) }))).toBe('link_revoked');
  });

  it('counts a link as taken back when its maker is no longer in the room', () => {
    expect(judgeLink(usable({ makerIsMember: false }))).toBe('link_revoked');
  });

  it('counts a member’s link as taken back while invites are off, and the room maker’s link as still good', () => {
    expect(judgeLink(usable({ invitesOpen: false }))).toBe('link_revoked');
    expect(judgeLink(usable({ invitesOpen: false, makerMadeRoom: true }))).toBe('usable');
  });

  it('says a full room last, and never to a person who may not come in at all', () => {
    expect(judgeLink(usable({ full: true }))).toBe('room_full');
    expect(judgeLink(usable({ full: true, revokedAt: later(-1) }))).toBe('link_revoked');
    expect(judgeLink(usable({ full: true, expiresAt: now }))).toBe('link_expired');
    expect(judgeLink(usable({ full: true, blockedEitherWay: true }))).toBe('unavailable');
    expect(judgeLink(usable({ full: true, holderRemoved: true, revokedAt: later(-1) }))).toBe('unavailable');
  });

  it('never lets a block show through a different answer: a blocked holder hears unavailable whatever the link is', () => {
    for (const change of [{ revokedAt: later(-1) }, { expiresAt: now }, { makerIsMember: false }, { full: true }])
      expect(judgeLink(usable({ ...change, blockedEitherWay: true }))).toBe('unavailable');
  });
});
