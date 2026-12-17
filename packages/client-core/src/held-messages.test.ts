import { describe, expect, it } from 'vitest';
import {
  holdBetween,
  holdChanges,
  holdFarBack,
  holdNewest,
  holdOlder,
  holds,
  mergeMessages,
  nothingHeld,
  type HeldMessages,
} from './held-messages';

interface Message {
  readonly sequence: number;
  readonly status: 'available' | 'unavailable';
  readonly words?: string;
}
const at = (sequence: number, words = `m${String(sequence)}`): Message => ({ sequence, status: 'available', words });
const gone = (sequence: number): Message => ({ sequence, status: 'unavailable' });
const run = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, n) => at(from + n));
const more = (cursor: string) => ({ kind: 'more' as const, cursor });
const end = { kind: 'end' as const };
const ranges = (held: HeldMessages<Message>) => {
  const found: [number, number][] = [];
  for (const { sequence } of held.messages) {
    const last = found.at(-1);
    if (last?.[1] === sequence - 1) last[1] = sequence;
    else found.push([sequence, sequence]);
  }
  return found;
};

/** A chat of 200 messages whose newest 30 were read. */
const opened = holdNewest<Message>(nothingHeld, { messages: run(171, 200), history: more('before 171') });
/** The same chat, opened at message 50 as well. */
const farBack = holdFarBack(opened, { messages: run(36, 65), continuation: more('before 36'), newer: 'after 65' });

describe('the messages a chat holds', () => {
  it('are the newest, and then older ones page by page', () => {
    expect(ranges(opened)).toEqual([[171, 200]]);
    expect(opened.older).toBe('before 171');
    const paged = holdOlder(opened, { messages: run(141, 170), continuation: more('before 141') });
    expect(ranges(paged)).toEqual([[141, 200]]);
    expect(paged.older).toBe('before 141');
    expect(paged.gap).toBeUndefined();
    expect(holdOlder(paged, { messages: run(1, 140), continuation: end }).older).toBeUndefined();
  });

  it('can be a place far back as well, with a hole before the newest', () => {
    expect(ranges(farBack)).toEqual([
      [36, 65],
      [171, 200],
    ]);
    expect(farBack.gap).toEqual({ after: 65, before: 171, cursor: 'after 65' });
    expect(farBack.older).toBe('before 36');
    expect([holds(farBack, 50), holds(farBack, 180), holds(farBack, 100), holds(farBack, 20)]).toEqual([
      true,
      true,
      false,
      false,
    ]);
  });

  it('go on further back from the place that was opened, not from the newest', () => {
    const older = holdOlder(farBack, { messages: run(6, 35), continuation: more('before 6') });
    expect(ranges(older)).toEqual([
      [6, 65],
      [171, 200],
    ]);
    expect(older.gap).toEqual({ after: 65, before: 171, cursor: 'after 65' });
  });

  it('fill the hole page by page until both sides meet', () => {
    const half = holdBetween(farBack, { messages: run(66, 130), continuation: more('x'), newer: 'after 130' });
    expect(half.gap).toEqual({ after: 130, before: 171, cursor: 'after 130' });
    const whole = holdBetween(half, { messages: run(131, 175), continuation: more('x'), newer: 'after 175' });
    expect(ranges(whole)).toEqual([[36, 200]]);
    expect(whole.gap).toBeUndefined();
    // And it is one piece from then on: what comes before it is asked for from its start.
    expect(whole.older).toBe('before 36');
    expect(holds(whole, 100)).toBe(true);
  });

  it('have no hole when the server has nothing more to give there', () => {
    expect(holdBetween(farBack, { messages: [], continuation: end }).gap).toBeUndefined();
  });

  it('have no hole when the place that was opened touches the newest', () => {
    const near = holdFarBack(opened, { messages: run(150, 179), continuation: more('before 150'), newer: 'after 179' });
    expect(ranges(near)).toEqual([[150, 200]]);
    expect(near.gap).toBeUndefined();
    expect(near.older).toBe('before 150');
    const beside = holdFarBack(opened, { messages: run(141, 170), continuation: more('before 141'), newer: 'n' });
    expect(beside.gap).toBeUndefined();
  });

  it('let the first place go when another one is opened', () => {
    const second = holdFarBack(farBack, {
      messages: run(90, 119),
      continuation: more('before 90'),
      newer: 'after 119',
    });
    expect(ranges(second)).toEqual([
      [90, 119],
      [171, 200],
    ]);
    expect(second.older).toBe('before 90');
  });
});

describe('what changes while a chat is open', () => {
  it('adds new messages and replaces the ones that are held', () => {
    const changed = holdChanges(farBack, [at(201), at(50, 'with a reaction'), at(202)]);
    expect(ranges(changed)).toEqual([
      [36, 65],
      [171, 202],
    ]);
    expect(changed.messages.find((message) => message.sequence === 50)?.words).toBe('with a reaction');
  });

  it('never shows a message on its own in a place that is not read', () => {
    expect(ranges(holdChanges(farBack, [at(100, 'changed'), at(3, 'changed')]))).toEqual(ranges(farBack));
    expect(ranges(holdChanges(opened, [at(3)]))).toEqual([[171, 200]]);
  });

  it('never brings back a removed message from a page that was asked for before', () => {
    const removed = holdChanges(farBack, [gone(100), gone(20), gone(40)]);
    const between = holdBetween(removed, { messages: run(66, 170), continuation: more('x'), newer: 'after 170' });
    const older = holdOlder(between, { messages: run(1, 35), continuation: end });
    const unavailable = older.messages.filter((message) => message.status === 'unavailable');
    expect(unavailable.map((message) => message.sequence)).toEqual([20, 40, 100]);
  });

  it('never brings back a removed message when another place is opened over the one it was in', () => {
    const removed = holdChanges(farBack, [gone(60)]);
    const next = holdFarBack(removed, { messages: run(55, 84), continuation: more('before 55'), newer: 'after 84' });
    expect(next.messages.find((message) => message.sequence === 60)?.status).toBe('unavailable');
    // Also when the place in between was somewhere else.
    const elsewhere = holdFarBack(removed, {
      messages: run(90, 119),
      continuation: more('before 90'),
      newer: 'after 119',
    });
    const back = holdFarBack(elsewhere, { messages: run(36, 65), continuation: more('before 36'), newer: 'after 65' });
    expect(back.messages.find((message) => message.sequence === 60)?.status).toBe('unavailable');
  });

  it('takes the first messages of an empty chat', () => {
    const empty = holdNewest<Message>(nothingHeld, { messages: [], history: end });
    expect(ranges(holdChanges(empty, [at(1), at(2)]))).toEqual([[1, 2]]);
  });
});

describe('reading a chat afresh', () => {
  it('keeps what was read further back when the newest part still touches it', () => {
    const again = holdNewest(farBack, { messages: run(175, 204), history: more('before 175') });
    expect(ranges(again)).toEqual([
      [36, 65],
      [171, 204],
    ]);
    expect(again.gap).toEqual({ after: 65, before: 171, cursor: 'after 65' });
    expect(again.older).toBe('before 36');
  });

  it('leaves what is held alone when an older answer comes late', () => {
    const newer = holdNewest(opened, { messages: run(271, 300), history: more('before 271') });
    expect(holdNewest(newer, { messages: run(171, 200), history: more('before 171') })).toEqual(newer);
  });

  it('starts over when so much was said meanwhile that there would be a second hole', () => {
    const again = holdNewest(farBack, { messages: run(271, 300), history: more('before 271') });
    expect(ranges(again)).toEqual([[271, 300]]);
    expect(again.gap).toBeUndefined();
    expect(again.older).toBe('before 271');
  });
});

describe('mergeMessages', () => {
  it('puts a tombstone in place of the message it replaces', () => {
    expect(mergeMessages([at(1, 'delete me')], [gone(1)])).toEqual([gone(1)]);
  });

  it('never brings deleted text back from an older page that was fetched before the deletion', () => {
    expect(mergeMessages([gone(1), at(2, 'stays')], [at(1, 'delete me')])).toEqual([gone(1), at(2, 'stays')]);
  });

  it('orders by sequence and keeps one copy of a repeated message', () => {
    const merged = mergeMessages([at(3), at(1)], [at(2), at(3)]);
    expect(merged.map((message) => message.sequence)).toEqual([1, 2, 3]);
  });
});
