import { describe, expect, it } from 'vitest';
import {
  MarkNoticesReadSchema,
  NOTICES_MARK_MAX,
  NOTICES_PAGE_MAX,
  NoticeSchema,
  NoticesPageSchema,
  noticesContract,
} from './notices.js';

const id = (n: number) => `0199b000-0000-7000-8000-${n.toString(16).padStart(12, '0')}`;
const scope = { accountId: id(1), privacyEpoch: 1 };
const person = { kind: 'person' as const, personId: id(7), handle: 'omar', displayName: 'Omar' };
const mention = {
  noticeId: id(10),
  kind: 'mention' as const,
  room: { roomId: id(3), name: 'Black Hole Hours' },
  discussionId: id(4),
  messageSequence: 12,
  actor: person,
  preview: '@Mira did Part 2 …',
  createdAt: '2026-12-12T08:00:00.000Z',
};

describe('in-app notices', () => {
  it('names the kind, the room, the place, the actor and the time, and holds no more', () => {
    expect(NoticeSchema.safeParse(mention).success).toBe(true);
    expect(NoticeSchema.safeParse({ ...mention, readAt: '2026-12-12T08:05:00.000Z' }).success).toBe(true);
    expect(NoticeSchema.safeParse({ ...mention, kind: 'push' }).success).toBe(false);
    expect(NoticeSchema.safeParse({ ...mention, email: 'a@b.example' }).success).toBe(false);
  });

  it('may be about a resident instead of a person, named as its room names it, and never about an account', () => {
    const resident = { kind: 'resident', residentId: 'r2', name: 'Rook' };
    expect(NoticeSchema.safeParse({ ...mention, actor: resident }).success).toBe(true);
    // A resident with no name is no actor a person can read: the room names it, or the notice names no one.
    expect(NoticeSchema.safeParse({ ...mention, actor: { kind: 'resident', residentId: 'r2' } }).success).toBe(false);
    expect(NoticeSchema.safeParse({ ...mention, actor: { kind: 'account', accountId: id(1) } }).success).toBe(false);
  });

  it('lists a bounded page with the scope of its reader', () => {
    const page = { version: 'notices.v1', readId: id(2), scope, items: [mention] };
    expect(NoticesPageSchema.safeParse(page).success).toBe(true);
    expect(
      NoticesPageSchema.safeParse({ ...page, items: Array.from({ length: NOTICES_PAGE_MAX + 1 }, () => mention) })
        .success,
    ).toBe(false);
  });

  it('marks the notices named, or one room, and nothing else', () => {
    const base = { version: 'notices.v1' as const };
    expect(MarkNoticesReadSchema.safeParse({ ...base, target: { kind: 'room', roomId: id(3) } }).success).toBe(true);
    expect(
      MarkNoticesReadSchema.safeParse({ ...base, target: { kind: 'notices', noticeIds: [id(10), id(11)] } }).success,
    ).toBe(true);
    expect(MarkNoticesReadSchema.safeParse({ ...base, target: { kind: 'notices', noticeIds: [] } }).success).toBe(
      false,
    );
    expect(
      MarkNoticesReadSchema.safeParse({
        ...base,
        target: { kind: 'notices', noticeIds: Array.from({ length: NOTICES_MARK_MAX + 1 }, (_, n) => id(100 + n)) },
      }).success,
    ).toBe(false);
    expect(MarkNoticesReadSchema.safeParse({ ...base, target: { kind: 'all' } }).success).toBe(false);
  });

  it('serves two private POST routes', () => {
    expect(Object.keys(noticesContract).sort()).toEqual(['markRead', 'read']);
  });
});
