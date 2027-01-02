import type { ThreadMessage } from '@knowscroll/contracts';
import { timeline } from './thread-messages';

const id = (n: number) => `0199a000-0000-7000-8000-${n.toString(16).padStart(12, '0')}`;
const person = { kind: 'person' as const, personId: id(90), handle: 'ci.asha', displayName: 'Asha' };
const message = (n: number, at: string): ThreadMessage => ({
  messageId: id(n),
  sequence: n,
  status: 'available',
  author: person,
  recordedAt: at,
  body: { kind: 'text', text: `message ${String(n)}` },
});
const names = (entries: ReturnType<typeof timeline>) =>
  entries.map((entry) =>
    entry.kind === 'invite'
      ? `${entry.invite.person.displayName} invited`
      : entry.kind === 'missing'
        ? 'missing'
        : `message ${String(entry.message.sequence)}`,
  );

describe('the thread timeline', () => {
  it('says where messages are missing, also before one that was removed', () => {
    const first = message(1, '2026-10-24T10:00:00.000Z');
    const removed: ThreadMessage = { messageId: id(40), sequence: 40, status: 'unavailable' };
    for (const later of [message(40, '2026-10-25T10:00:00.000Z'), removed])
      expect(names(timeline([first, later], [], false, { after: 1, before: 40 }))).toEqual([
        'message 1',
        'missing',
        'message 40',
      ]);
  });

  it('puts the line about a friend who was invited under the message that was the newest then', () => {
    const invite = { person, afterSequence: 1, invitedAt: '2026-10-24T10:05:00.000Z' };
    const messages = [message(1, '2026-10-24T10:00:00.000Z'), message(2, '2026-10-24T10:10:00.000Z')];
    expect(names(timeline(messages, [invite]))).toEqual(['message 1', 'Asha invited', 'message 2']);
    expect(names(timeline(messages, [{ ...invite, afterSequence: 0 }]))[0]).toBe('Asha invited');
    expect(names(timeline([], [invite]))).toEqual(['Asha invited']);
  });
});
