import { describe, expect, it } from 'vitest';
import {
  MAX_THREAD_FRIENDS,
  type ThreadInvite,
  type ThreadMessage,
  type ThreadParticipant,
} from '@knowscroll/contracts';
import { inviteNote, invitesAfter, inviteWords, threadIsFull, waitingWords } from './thread-invites';

const id = (n: number) => `0199a000-0000-7000-8000-${n.toString(16).padStart(12, '0')}`;
const person = (n: number, displayName: string) => ({
  kind: 'person' as const,
  personId: id(n),
  handle: displayName.split(' ')[0]!.toLowerCase(),
  displayName,
});
const [asha, ravi, kenji] = [person(1, 'Asha Rao'), person(2, 'Ravi Menon'), person(3, 'Kenji Mori')];
const line = (afterSequence = 2, over: Partial<ThreadInvite> = {}): ThreadInvite => ({
  person: kenji,
  by: ravi,
  afterSequence,
  invitedAt: '2026-12-12T18:00:00.000Z',
  ...over,
});
const message = (sequence: number): ThreadMessage => ({
  messageId: id(100 + sequence),
  sequence,
  status: 'unavailable',
});
const said = (words: ReturnType<typeof inviteWords>) => words.map((piece) => piece.words).join('');

describe('the line about a friend who was invited later (D-510)', () => {
  it('says who invited whom, and that they can read everything', () => {
    const words = inviteWords(line(), asha.personId);
    expect(said(words)).toBe('Ravi Menon invited Kenji Mori. They can read everything already said here.');
    expect(words.filter(({ name }) => name).map((piece) => piece.words)).toEqual(['Ravi Menon', 'Kenji Mori']);
  });
  it('speaks to the one who invited and to the one who was invited', () => {
    expect(said(inviteWords(line(), ravi.personId))).toBe(
      'You invited Kenji Mori. They can read everything already said here.',
    );
    expect(said(inviteWords(line(), kenji.personId))).toBe(
      'Ravi Menon invited you. You can read everything already said here.',
    );
  });
  it('names nobody once the person who invited them has gone', () => {
    const { by: _gone, ...alone } = line();
    expect(said(inviteWords(alone, asha.personId))).toBe(
      'Kenji Mori was invited. They can read everything already said here.',
    );
    expect(said(inviteWords(alone, kenji.personId))).toBe(
      'You were invited. You can read everything already said here.',
    );
  });
});

describe('where the line is', () => {
  const messages = [message(5), message(6), message(8)];
  it('is after the message that was the newest then, also when that one is not there', () => {
    const [six, seven, eight] = [line(6), line(7), line(8)];
    expect(invitesAfter([six, seven, eight], messages, false)).toEqual(
      new Map([
        [6, [six, seven]],
        [8, [eight]],
      ]),
    );
  });
  it('is before everything when it came before everything', () => {
    expect(invitesAfter([line(0)], messages, false)).toEqual(new Map([[0, [line(0)]]]));
    expect(invitesAfter([line(0)], [], false)).toEqual(new Map([[0, [line(0)]]]));
  });
  it('waits for the earlier messages it belongs among', () => {
    expect(invitesAfter([line(2)], messages, true)).toEqual(new Map());
    // Just before the first one that is here.
    expect(invitesAfter([line(4)], messages, true)).toEqual(new Map([[0, [line(4)]]]));
  });
  it('waits while it belongs among messages that are missing in between', () => {
    const gap = { after: 8, before: 20 };
    const held = [...messages, message(20)];
    expect(invitesAfter([line(12)], held, false, gap)).toEqual(new Map());
    expect(invitesAfter([line(8), line(20)], held, false, gap)).toEqual(
      new Map([
        [8, [line(8)]],
        [20, [line(20)]],
      ]),
    );
  });
});

describe('somebody who has not answered', () => {
  const inIt = (who: typeof asha, over: Partial<ThreadParticipant> = {}): ThreadParticipant => ({
    person: who,
    role: 'member',
    joined: true,
    you: false,
    ...over,
  });
  it('has a line that says who invited them', () => {
    expect(waitingWords(inIt(kenji, { joined: false }), [line()], asha.personId)).toBe(
      'Ravi Menon invited them · waiting for an answer',
    );
    expect(waitingWords(inIt(kenji, { joined: false }), [line()], ravi.personId)).toBe(
      'You invited them · waiting for an answer',
    );
    // Invited when the thread began: the one who started it did.
    expect(waitingWords(inIt(kenji, { joined: false }), [], asha.personId)).toBe('Waiting for an answer');
    expect(waitingWords(inIt(kenji), [line()], asha.personId)).toBeUndefined();
  });
  it('is said in the list of friends to invite, like the people who joined', () => {
    const people = [inIt(asha, { you: true }), inIt(ravi), inIt(kenji, { joined: false })];
    expect(inviteNote(people, ravi.personId)).toBe('In the thread');
    expect(inviteNote(people, kenji.personId)).toBe('Invited');
    expect(inviteNote(people, id(9))).toBeUndefined();
  });
  it('takes a place: a thread holds nine', () => {
    const people = (count: number) =>
      Array.from({ length: count }, (_, n) => inIt(person(20 + n, `Friend ${String(n)}`)));
    expect(threadIsFull(people(MAX_THREAD_FRIENDS))).toBe(false);
    expect(threadIsFull(people(MAX_THREAD_FRIENDS + 1))).toBe(true);
  });
});
