import { describe, expect, it } from 'vitest';
import { NoticeSchema } from '@knowscroll/contracts';
import type { PersonalAuthority, PersonalScopeTx } from '../../identity/public.js';
import { encodeNoticeCursor } from '../domain/cursor.js';
import { makeNoticeRecorder, makeNoticeUseCases } from './notices.js';
import type { NoticePorts, NoticeRef, NoticeRow, NoticeSubject, StoredNotice, UnreadMention } from './ports.js';

const id = (n: number) => `0199b000-0000-7000-8000-${n.toString(16).padStart(12, '0')}`;
const NOW = new Date('2026-12-12T08:00:00.000Z');
const me = id(1);
const authority = {
  universeId: id(2),
  privacyEpoch: 3,
  actor: { kind: 'account', accountId: me },
} as unknown as PersonalAuthority;
const scope = { authority } as unknown as PersonalScopeTx;
const omar = { kind: 'person' as const, personId: id(70), handle: 'omar', displayName: 'Omar' };

interface Fake {
  readonly ports: NoticePorts;
  readonly inserted: NoticeRow[];
  readonly told: (readonly string[])[];
  readonly marked: { ids?: readonly string[]; room?: string }[];
  /** How many times the store was asked for a page. */
  readonly fetches: { count: number };
}

/** Ports over in-memory rows: the store answers what the adapter would, and `hidden` is what Rooms says may no longer be shown. */
function fake(
  options: {
    stored?: readonly StoredNotice[];
    unread?: readonly UnreadMention[];
    /** Notices Rooms will not show: a hidden message, or a room the person left. */
    hidden?: readonly string[];
    text?: string;
    blocked?: readonly string[];
    people?: readonly { accountId: string; person: typeof omar }[];
    /** The names the residents in play have in the room now. */
    residents?: Readonly<Record<string, string>>;
    markedCount?: number;
  } = {},
): Fake {
  const inserted: NoticeRow[] = [];
  const told: (readonly string[])[] = [];
  const marked: Fake['marked'] = [];
  const fetches = { count: 0 };
  let next = 100;
  const subjectOf = (ref: NoticeRef): NoticeSubject | undefined =>
    options.hidden?.includes(ref.noticeId) === true
      ? undefined
      : {
          roomName: 'Black Hole Hours',
          text: ref.kind === 'mention' ? (options.text ?? '@Mira did   Part 2\nyet?') : undefined,
          // Rooms names a resident by what the room calls it now.
          ...(ref.actorResident === null ? {} : { residentName: options.residents?.[ref.actorResident] ?? undefined }),
        };
  const ports: NoticePorts = {
    withScope: (_authority, work) => work(scope).then((value) => ({ kind: 'entered' as const, value })),
    fenceOwn: () => Promise.resolve({ kind: 'active', owner: { accountId: me, universeId: id(2), privacyEpoch: 3 } }),
    store: {
      insert: (_scope, rows) => {
        inserted.push(...rows);
        return Promise.resolve();
      },
      page: (_scope, _account, query) => {
        fetches.count += 1;
        const all = options.stored ?? [];
        const start =
          query.after === undefined ? 0 : all.findIndex((row) => row.noticeId === query.after?.noticeId) + 1;
        return Promise.resolve(all.slice(start, start + query.limit));
      },
      markIds: (_scope, _account, ids) => {
        marked.push({ ids });
        return Promise.resolve(options.markedCount ?? 0);
      },
      markRoom: (_scope, _account, room) => {
        marked.push({ room });
        return Promise.resolve(options.markedCount ?? 0);
      },
      unreadMentions: () => Promise.resolve(options.unread ?? []),
    },
    readSubjects: (_scope, _account, refs) =>
      Promise.resolve(
        new Map(
          refs.flatMap((ref): [string, NoticeSubject][] => {
            const subject = subjectOf(ref);
            return subject === undefined ? [] : [[ref.noticeId, subject]];
          }),
        ),
      ),
    readPeople: (_scope, query) =>
      Promise.resolve(
        (options.people ?? []).filter((entry) => 'accountIds' in query && query.accountIds.includes(entry.accountId)),
      ),
    readBlocked: () => Promise.resolve(new Set(options.blocked ?? [])),
    tellInboxes: (_scope, accounts) => {
      told.push(accounts);
      return Promise.resolve();
    },
    newId: () => id(next++),
    now: () => NOW,
  };
  return { ports, inserted, told, marked, fetches };
}

const stored = (n: number, patch: Partial<StoredNotice> = {}): StoredNotice => ({
  noticeId: id(n),
  kind: 'mention',
  roomId: id(3),
  discussionId: id(4),
  messageSequence: n,
  actorAccountId: id(70),
  actorResident: null,
  createdAt: new Date(NOW.getTime() - n * 1000),
  readAt: null,
  ...patch,
});
const unread = (n: number, roomId = id(3), actorAccountId: string | null = id(70)): UnreadMention => ({
  noticeId: id(n),
  kind: 'mention',
  roomId,
  discussionId: id(4),
  messageSequence: n,
  actorResident: null,
  createdAt: new Date(NOW.getTime() - n * 1000),
  actorAccountId,
});

describe('leaving notices', () => {
  it('stores one row per notice, stamped with the sender’s time, and tells each recipient’s inbox once', async () => {
    const world = fake();
    const base = { kind: 'mention' as const, roomId: id(3), discussionId: id(4), messageSequence: 7 };
    await makeNoticeRecorder(world.ports).record(
      scope,
      [
        { ...base, accountId: id(10), actor: { kind: 'person', accountId: id(70) } },
        { ...base, accountId: id(11), actor: { kind: 'person', accountId: id(70) } },
        { ...base, accountId: id(10), messageSequence: 8, actor: { kind: 'resident', residentId: 'r1' } },
      ],
      NOW,
    );
    expect(world.inserted.map((row) => [row.noticeId, row.accountId, row.createdAt])).toEqual([
      [id(100), id(10), NOW],
      [id(101), id(11), NOW],
      [id(102), id(10), NOW],
    ]);
    expect(world.told).toEqual([[id(10), id(11)]]);
  });

  it('writes and says nothing when no one is to be told', async () => {
    const world = fake();
    await makeNoticeRecorder(world.ports).record(scope, [], NOW);
    expect(world.inserted).toEqual([]);
    expect(world.told).toEqual([]);
  });
});

describe('the badge of a room', () => {
  it('counts the unread mentions of each room that may still be shown, and stops at 99', async () => {
    const many = Array.from({ length: 120 }, (_, n) => unread(n + 1000, id(3), id(70 + (n % 2))));
    const world = fake({ unread: [...many, unread(5, id(5), null), unread(6, id(5), null)], hidden: [id(6)] });
    const counts = await makeNoticeRecorder(world.ports).unreadMentions(scope, me, [id(3), id(5), id(7)]);
    expect([...counts]).toEqual([
      [id(3), 99],
      [id(5), 1],
    ]);
  });

  it('leaves out the mentions of a person the reader blocked, and of a message that is hidden', async () => {
    const world = fake({
      unread: [unread(1, id(3), id(70)), unread(2, id(3), id(71)), unread(3, id(3), id(71))],
      blocked: [id(70)],
      hidden: [id(3)],
    });
    expect([...(await makeNoticeRecorder(world.ports).unreadMentions(scope, me, [id(3)]))]).toEqual([[id(3), 1]]);
  });

  it('asks nothing of the store for no rooms, and says nothing for a room with none', async () => {
    const world = fake({ unread: [unread(1)] });
    expect((await makeNoticeRecorder(world.ports).unreadMentions(scope, me, [])).size).toBe(0);
    expect((await makeNoticeRecorder(fake().ports).unreadMentions(scope, me, [id(3)])).size).toBe(0);
  });
});

describe('the list of notices', () => {
  const readId = id(9);
  const people = [{ accountId: id(70), person: omar }];
  const list = (world: Fake, cursor?: string) =>
    makeNoticeUseCases(world.ports).list(authority, {
      version: 'notices.v1',
      readId,
      ...(cursor === undefined ? {} : { cursor }),
    });

  it('names the person, quotes the first words on one line, and gives a notice the contract accepts', async () => {
    const result = await list(fake({ stored: [stored(1)], people }));
    expect(result).toMatchObject({
      kind: 'ok',
      value: {
        scope: { accountId: me, privacyEpoch: 3 },
        items: [
          {
            noticeId: id(1),
            kind: 'mention',
            room: { roomId: id(3), name: 'Black Hole Hours' },
            discussionId: id(4),
            messageSequence: 1,
            actor: omar,
            preview: '@Mira did Part 2 yet?',
          },
        ],
      },
    });
    expect(result.kind === 'ok' && NoticeSchema.safeParse(result.value.items[0]).success).toBe(true);
  });

  it('keeps a long quote inside what the contract allows', async () => {
    const result = await list(fake({ stored: [stored(1)], people, text: `${'long '.repeat(80)}end` }));
    expect(result.kind === 'ok' && NoticeSchema.safeParse(result.value.items[0]).success).toBe(true);
  });

  it('shows a resident as the actor of its own mention, by the name the room gives it', async () => {
    const result = await list(
      fake({
        stored: [stored(1, { actorAccountId: null, actorResident: 'r2' })],
        residents: { r2: 'Rook' },
      }),
    );
    expect(result).toMatchObject({
      kind: 'ok',
      value: { items: [{ actor: { kind: 'resident', residentId: 'r2', name: 'Rook' } }] },
    });
    expect(result.kind === 'ok' && NoticeSchema.safeParse(result.value.items[0]).success).toBe(true);
  });

  it('names no actor for a resident that has left the room, and still shows the notice', async () => {
    const result = await list(fake({ stored: [stored(1, { actorAccountId: null, actorResident: 'r2' })] }));
    expect(result.kind === 'ok' && result.value.items).toHaveLength(1);
    expect(result.kind === 'ok' && result.value.items[0]).not.toHaveProperty('actor');
  });

  it('leaves out a notice that may not be shown, one about a person the reader blocked and one about a person with no public profile', async () => {
    const result = await list(
      fake({
        stored: [stored(1), stored(2, { actorAccountId: id(71) }), stored(3, { actorAccountId: id(72) }), stored(4)],
        people,
        blocked: [id(72)],
        hidden: [id(4)],
      }),
    );
    expect(result.kind === 'ok' && result.value.items.map((item) => item.noticeId)).toEqual([id(1)]);
  });

  it('says when it was read', async () => {
    const readAt = new Date(NOW.getTime() + 5_000);
    const result = await list(fake({ stored: [stored(1, { readAt })], people }));
    expect(result.kind === 'ok' && result.value.items[0]?.readAt).toBe(readAt.toISOString());
  });

  it('gives a cursor only when there is another page, and continues exactly where it stopped', async () => {
    const rows = Array.from({ length: 25 }, (_, n) => stored(n + 1));
    const world = fake({ stored: rows, people });
    const first = await list(world);
    expect(first.kind === 'ok' && first.value.items).toHaveLength(20);
    expect(first.kind === 'ok' && first.value.next).toBe(
      encodeNoticeCursor({ createdAt: rows[19]!.createdAt, noticeId: rows[19]!.noticeId }),
    );
    const second = await list(world, first.kind === 'ok' ? first.value.next : undefined);
    expect(second.kind === 'ok' && second.value.items.map((item) => item.noticeId)).toEqual(
      rows.slice(20).map((row) => row.noticeId),
    );
    expect(second.kind === 'ok' && second.value.next).toBeUndefined();
    // Exactly one page of notices has no next page.
    const exact = await list(fake({ stored: rows.slice(0, 20), people }));
    expect(exact.kind === 'ok' && exact.value.next).toBeUndefined();
  });

  it('fetches again to fill a page when some stored notices may not be shown, and stops after a few tries', async () => {
    const rows = Array.from({ length: 60 }, (_, n) => stored(n + 1));
    const hidden = rows.slice(0, 30).map((row) => row.noticeId);
    const world = fake({ stored: rows, people, hidden });
    const page = await list(world);
    expect(page.kind === 'ok' && page.value.items.map((item) => item.noticeId)).toEqual(
      rows.slice(30, 50).map((row) => row.noticeId),
    );
    expect(page.kind === 'ok' && page.value.next).toBeDefined();
    // Everything hidden: a short page and no endless waiting.
    const buried = fake({ stored: rows.slice(0, 40), people, hidden: rows.map((row) => row.noticeId) });
    const empty = await list(buried);
    expect(empty.kind === 'ok' && empty.value.items).toEqual([]);
    expect(buried.fetches.count).toBeLessThanOrEqual(5);
  });

  it('refuses a cursor it did not write and a body that is not a read', async () => {
    expect(await list(fake(), 'kn1_not-mine-at-all')).toEqual({ kind: 'refused', code: 'invalid_input' });
    expect(await makeNoticeUseCases(fake().ports).list(authority, { version: 'notices.v2' })).toEqual({
      kind: 'refused',
      code: 'invalid_input',
    });
  });
});

describe('marking notices read', () => {
  const mark = (world: Fake, target: unknown) =>
    makeNoticeUseCases(world.ports).markRead(authority, { version: 'notices.v1', target });

  it('marks the ones named, and hints the reader’s own inbox so their other devices clear the badge', async () => {
    const world = fake({ markedCount: 2 });
    expect(await mark(world, { kind: 'notices', noticeIds: [id(1), id(2)] })).toMatchObject({
      kind: 'ok',
      value: { marked: 2, scope: { accountId: me, privacyEpoch: 3 } },
    });
    expect(world.marked).toEqual([{ ids: [id(1), id(2)] }]);
    expect(world.told).toEqual([[me]]);
  });

  it('marks the mentions of one room', async () => {
    const world = fake({ markedCount: 1 });
    expect(await mark(world, { kind: 'room', roomId: id(3) })).toMatchObject({ kind: 'ok', value: { marked: 1 } });
    expect(world.marked).toEqual([{ room: id(3) }]);
  });

  it('says nothing to anyone when nothing was unread', async () => {
    const world = fake({ markedCount: 0 });
    expect(await mark(world, { kind: 'room', roomId: id(3) })).toMatchObject({ kind: 'ok', value: { marked: 0 } });
    expect(world.told).toEqual([]);
  });

  it('refuses a target that is not one of the two', async () => {
    expect(await mark(fake(), { kind: 'all' })).toEqual({ kind: 'refused', code: 'invalid_input' });
  });
});
