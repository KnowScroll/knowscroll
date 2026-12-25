import type { TalkSearchHit } from '@knowscroll/contracts';
import { describe, expect, it } from 'vitest';
import { foundView, peopleOfThread } from './found-view';

const id = (n: number) => `0199a000-0000-7000-8000-${n.toString(16).padStart(12, '0')}`;
const person = (n: number, displayName: string) => ({
  kind: 'person' as const,
  personId: id(n),
  handle: `fixture.${String(n)}`,
  displayName,
});
const ravi = person(11, 'Ravi Menon');
const asha = person(10, 'Asha Rao');
const now = new Date(2026, 11, 16, 12);
const direct = {
  kind: 'direct' as const,
  conversation: { conversationId: id(20), membershipId: id(21), membershipRevision: 1 },
  peer: ravi,
};
const thread = {
  kind: 'thread' as const,
  thread: { threadId: id(30), membershipId: id(31), membershipRevision: 1 },
  name: 'Moon & tides',
  root: {
    status: 'available' as const,
    target: { assetId: id(40), assetRevision: 1 },
    metadata: { kind: 'reel' as const, title: 'Why the Moon makes tides', summary: '', language: 'en' },
  },
};
const hit = (patch: Partial<TalkSearchHit> = {}): TalkSearchHit => ({
  place: direct,
  messageId: id(100),
  sequence: 7,
  author: ravi,
  mine: false,
  recordedAt: new Date(2026, 11, 16, 9).toISOString(),
  excerpt: 'spring tides next',
  around: `kch1_${'A'.repeat(30)}`,
  ...patch,
});
const on = (year: number, month: number, day: number) =>
  foundView(hit({ recordedAt: new Date(year, month, day, 9).toISOString() }), now).day;

describe('who is in a thread that was found by its name', () => {
  const meera = person(12, 'Meera Iyer');
  const item = (people: (typeof ravi)[]) =>
    ({ ownPersonId: asha.personId, people }) as unknown as Parameters<typeof peopleOfThread>[0];

  it('names you first', () => {
    expect(peopleOfThread(item([ravi, asha, meera]))).toBe('you, Ravi Menon and Meera Iyer');
    expect(peopleOfThread(item([asha]))).toBe('only you');
  });
});

describe('what stands beside a found message', () => {
  it('names a friend once when they wrote it in the chat with them', () => {
    expect(foundView(hit(), now)).toEqual({
      chatId: id(20),
      who: 'Ravi Menon',
      where: undefined,
      day: 'Today',
      label: 'Ravi Menon, Today: spring tides next',
    });
  });

  it('says who your own message was for', () => {
    expect(foundView(hit({ mine: true, author: asha }), now)).toMatchObject({
      who: 'You',
      where: 'with Ravi Menon',
      label: 'You with Ravi Menon, Today: spring tides next',
    });
  });

  it('says which thread it is in, by its name or by what it is about', () => {
    expect(foundView(hit({ place: thread }), now)).toMatchObject({
      chatId: id(30),
      who: 'Ravi Menon',
      where: 'in Moon & tides',
    });
    const { name: _name, ...unnamed } = thread;
    expect(foundView(hit({ place: unnamed, mine: true }), now)).toMatchObject({
      who: 'You',
      where: 'in Why the Moon makes tides',
    });
  });

  it('leaves the place out where only one chat is searched', () => {
    expect(foundView(hit({ mine: true }), now, true).where).toBeUndefined();
    expect(foundView(hit({ place: thread }), now, true).where).toBeUndefined();
  });

  it('says the day and never the time', () => {
    expect(on(2026, 11, 15)).toBe('Yesterday');
    expect(on(2026, 11, 12)).toBe('Sat');
    // A week ago the weekday would be today's.
    expect(on(2026, 11, 9)).toMatch(/^9 Dec/);
    expect(on(2026, 10, 14)).toMatch(/^14 Nov/);
    expect(on(2025, 10, 14)).toMatch(/^14 Nov\S* 2025$/);
  });
});
