import { describe, expect, it } from 'vitest';
import type { CastMember } from '../domain/residents/cast.js';
import type { NewNotice } from '../../notices/public.js';
import type { NotifySetting } from '../domain/membership.js';
import {
  askedResident,
  recordMentionNotices,
  storedMentionsOf,
  type MentionLookups,
  type MentionNoticeReads,
} from './mentions.js';

/** A room's written cast in these tests: an Explainer and a Skeptic, as a room writer's check gives them. */
const CAST: readonly CastMember[] = [
  {
    residentId: 'r1',
    role: 'explainer',
    name: 'Nova',
    voice: 'Explains an idea plainly, with one clear example.',
    interests: ['Plain explanations', 'Finds from the library', 'Where an idea comes from'],
    colour: 'sun',
  },
  {
    residentId: 'r2',
    role: 'skeptic',
    name: 'Halley',
    voice: 'Politely asks what a strong claim rests on.',
    interests: ['Strong claims', 'What the evidence says', 'Myths that stick'],
    colour: 'lilac',
  },
];

const NOVA = { kind: 'resident', residentId: 'r1' } as const;
const HALLEY = { kind: 'resident', residentId: 'r2' } as const;

/** Members of a room by handle, and which of them are still in it: the two reads a send makes. */
function lookupsOver(people: Record<string, string>, current: readonly string[]) {
  const asked = { handles: [] as string[][] };
  const lookups: MentionLookups = {
    handles: (names) => {
      asked.handles.push([...names]);
      return Promise.resolve(
        names.flatMap((name) => (people[name] === undefined ? [] : [{ accountId: people[name], handle: name }])),
      );
    },
    currentMembers: (accountIds) => Promise.resolve(new Set(accountIds.filter((id) => current.includes(id)))),
  };
  return { lookups, asked };
}

describe('the mentions a message stores', () => {
  const mira = { mira: 'a1', 'asha.rao': 'a2', kenji: 'a3' };

  it('stores a current member by handle and a resident by name, in text order', async () => {
    const { lookups } = lookupsOver(mira, ['a1', 'a2', 'a3']);
    expect(await storedMentionsOf('hi @Mira, @nova and @asha.rao.', CAST, lookups)).toEqual([
      { kind: 'person', accountId: 'a1', start: 3, length: 5 },
      { ...NOVA, start: 10, length: 5 },
      { kind: 'person', accountId: 'a2', start: 20, length: 9 },
    ]);
  });

  it('leaves a person who is not a current member as plain text', async () => {
    const { lookups } = lookupsOver(mira, ['a1']);
    expect(await storedMentionsOf('@kenji hi, and @mira', CAST, lookups)).toEqual([
      { kind: 'person', accountId: 'a1', start: 15, length: 5 },
    ]);
  });

  it('reads @Nova.thanks as Nova', async () => {
    const { lookups } = lookupsOver(mira, ['a1']);
    expect(await storedMentionsOf('@Nova.thanks!', CAST, lookups)).toEqual([{ ...NOVA, start: 0, length: 5 }]);
  });

  it('prefers a current member whose handle is a resident name, and a resident when that member is gone', async () => {
    const { lookups } = lookupsOver({ nova: 'a9' }, ['a9']);
    expect(await storedMentionsOf('@nova', CAST, lookups)).toEqual([
      { kind: 'person', accountId: 'a9', start: 0, length: 5 },
    ]);
    const gone = lookupsOver({ nova: 'a9' }, []);
    expect(await storedMentionsOf('@nova', CAST, gone.lookups)).toEqual([{ ...NOVA, start: 0, length: 5 }]);
  });

  it('resolves no resident in a room without that cast member', async () => {
    const { lookups } = lookupsOver({}, []);
    const cast = CAST.filter((member) => member.role === 'skeptic');
    expect(await storedMentionsOf('@Nova @Halley', cast, lookups)).toEqual([{ ...HALLEY, start: 6, length: 7 }]);
  });

  it('looks nothing up when the text names nobody', async () => {
    const none = lookupsOver(mira, ['a1']);
    expect(await storedMentionsOf('no mentions, a@nova.example, @everyone', CAST, none.lookups)).toEqual([]);
    expect(none.asked.handles).toEqual([]);
  });

  it('asks the store for each name once, with the shorter forms of a dotted one', async () => {
    const { lookups, asked } = lookupsOver(mira, ['a1']);
    await storedMentionsOf('@Mira.thanks @mira', CAST, lookups);
    expect(asked.handles).toEqual([['mira.thanks', 'mira']]);
  });

  it('keeps ten and looks at no more than fifty @words', async () => {
    const people = Object.fromEntries(
      Array.from({ length: 60 }, (_, index) => [`p${String(index)}`, `a${String(index)}`]),
    );
    const { lookups, asked } = lookupsOver(people, Object.values(people));
    const text = Array.from({ length: 60 }, (_, index) => `@p${String(index)}`).join(' ');
    const stored = await storedMentionsOf(text, CAST, lookups);
    expect(stored).toHaveLength(10);
    expect(asked.handles[0]).toHaveLength(50);
  });
});

describe('the resident a message asks', () => {
  it('is the first resident named, whatever people are named around it', async () => {
    const { lookups } = lookupsOver({ mira: 'a1' }, ['a1']);
    const stored = await storedMentionsOf('@mira, @Halley and @Nova, both of you', CAST, lookups);
    expect(askedResident(stored, CAST)).toBe('r2');
  });

  it('is none for people only, and for a name the cast does not have', async () => {
    const { lookups } = lookupsOver({ mira: 'a1' }, ['a1']);
    expect(askedResident(await storedMentionsOf('@mira hi', CAST, lookups), CAST)).toBeUndefined();
    expect(askedResident([], CAST)).toBeUndefined();
    expect(askedResident([{ kind: 'resident', residentId: 'r2', start: 0, length: 7 }], [])).toBeUndefined();
  });

  it('names no one for an address, a longer word or a name the room does not have', async () => {
    const { lookups } = lookupsOver({}, []);
    for (const text of ['write to asha@nova.example', '@Novae are exploding stars', '@Pixel start the quiz', 'Nova'])
      expect(askedResident(await storedMentionsOf(text, CAST, lookups), CAST), text).toBeUndefined();
  });
});

describe('the notices a message with mentions leaves', () => {
  const NOW = new Date('2026-12-12T09:00:00Z');
  const place = { roomId: 'room', discussionId: 'talk', messageSequence: 7, authorAccountId: 'author', now: NOW };
  const person = (accountId: string) => ({ kind: 'person' as const, accountId, start: 0, length: 5 });

  /** The reads a send makes: who is a member with which setting, who blocked the author, and where the notices go. */
  function world(settings: Record<string, NotifySetting>, blockedAuthor: readonly string[] = []) {
    const asked = { blockers: [] as string[][] };
    const recorded: { notices: readonly NewNotice[]; now: Date }[] = [];
    const reads: MentionNoticeReads = {
      notifyAmong: (accountIds) =>
        Promise.resolve(new Map(accountIds.flatMap((id) => (settings[id] === undefined ? [] : [[id, settings[id]]])))),
      blockers: (accountIds) => {
        asked.blockers.push([...accountIds]);
        return Promise.resolve(new Set(accountIds.filter((id) => blockedAuthor.includes(id))));
      },
      record: (notices, now) => {
        recorded.push({ notices, now });
        return Promise.resolve();
      },
    };
    return { reads, asked, recorded };
  }
  const told = (recorded: { notices: readonly NewNotice[] }[]) =>
    recorded.flatMap((call) => call.notices.map((notice) => notice.accountId));

  it('tells each person named once, naming where the message sits and who wrote it', async () => {
    const { reads, recorded } = world({ a1: 'mentions', a2: 'all' });
    await recordMentionNotices(reads, { ...place, mentions: [person('a1'), person('a2'), person('a1')] });
    expect(recorded).toEqual([
      {
        now: NOW,
        notices: ['a1', 'a2'].map((accountId) => ({
          accountId,
          kind: 'mention',
          roomId: 'room',
          discussionId: 'talk',
          messageSequence: 7,
          actor: { kind: 'person', accountId: 'author' },
        })),
      },
    ]);
  });

  it('tells nobody who turned the room Off, who is not a member, who blocked the author or who is the author', async () => {
    const { reads, recorded } = world({ off: 'off', blocker: 'mentions', author: 'all', kept: 'mentions' }, [
      'blocker',
    ]);
    await recordMentionNotices(reads, {
      ...place,
      mentions: ['off', 'ghost', 'blocker', 'author', 'kept'].map(person),
    });
    expect(told(recorded)).toEqual(['kept']);
  });

  it('asks about blocks only for the people it might tell', async () => {
    const { reads, asked } = world({ off: 'off', a1: 'mentions' });
    await recordMentionNotices(reads, {
      ...place,
      mentions: [person('off'), person('ghost'), person('author'), person('a1')],
    });
    expect(asked.blockers).toEqual([['a1']]);
  });

  it('leaves nothing and asks nothing when no person is named', async () => {
    const { reads, asked, recorded } = world({ a1: 'mentions' });
    await recordMentionNotices(reads, {
      ...place,
      mentions: [{ kind: 'resident', residentId: 'r1', start: 0, length: 6 }],
    });
    expect(recorded).toEqual([]);
    expect(asked.blockers).toEqual([]);
  });
});
