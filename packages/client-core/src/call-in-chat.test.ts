import { describe, expect, it } from 'vitest';
import type { ThreadCall } from '@knowscroll/contracts';
import { awayKey, callInChat, type CallMemory, type CallThere } from './call-in-chat';
import { callKey } from './call-words';

const id = (n: number) => `0199a000-0000-7000-8000-${n.toString(16).padStart(12, '0')}`;
const person = { kind: 'person' as const, personId: id(10), handle: 'ci.asha', displayName: 'Asha fixture' };
const extra = {
  open: {},
  locked: { option: 0 },
  closed: { reason: 'started' },
  revealed: {
    option: 0,
    answer: 0,
    explain: 'Spring tides.',
    right: true,
    picks: [{ person, you: true, option: 0, right: true }],
    rightCount: 1,
  },
} as const;
const at = (part: number, stage: ThreadCall['stage'], assetRevision = 1) =>
  ({
    part,
    assetId: id(40 + part),
    assetRevision,
    prompt: 'When are tides biggest?',
    options: ['Full and new moon', 'Half moon'],
    called: 1,
    of: 3,
    stage,
    ...extra[stage],
  }) as ThreadCall;

const nothing: CallMemory = { seen: new Set(), away: new Set(), own: undefined };
const empty: CallThere = { part: undefined, held: false, asked: undefined };
const finished = (part: number) => ({ part, state: 'finished' }) as const;
const knows = (patch: Partial<CallMemory>): CallMemory => ({ ...nothing, ...patch });
const there = (part: number, patch: Partial<CallThere> = {}): CallThere => ({ ...empty, part, ...patch });

describe('which call stands at the end of a thread (D-512)', () => {
  it('is the first one the person can still make, then the first they are waiting for', () => {
    const [two, three] = [at(2, 'locked'), at(3, 'open')];
    expect(callInChat([two, three], nothing, empty)).toEqual({ call: three, covered: false });
    expect(callInChat([two], nothing, empty)).toEqual({ call: two, covered: false });
    expect(callInChat([], nothing, empty)).toBeUndefined();
  });

  it('stays away once it was put away, until its question changes', () => {
    const away = new Set([awayKey(at(2, 'open'))]);
    expect(callInChat([at(2, 'open')], knows({ away }), empty)).toBeUndefined();
    expect(callInChat([at(2, 'locked')], knows({ away }), empty)).toBeUndefined();
    expect(callInChat([at(2, 'open', 2)], knows({ away }), empty)?.call.assetRevision).toBe(2);
    expect(callInChat([at(2, 'open'), at(3, 'open')], knows({ away }), empty)?.call.part).toBe(3);
  });

  it('gives its place to the reveal of a part the person finished, also when that call was put away', () => {
    const calls = [at(2, 'revealed'), at(3, 'open')];
    const own = finished(2);
    expect(callInChat(calls, knows({ own }), there(3))).toEqual({ call: calls[0], covered: false });
    expect(callInChat(calls, knows({ own, away: new Set([awayKey(at(2, 'open'))]) }), empty)?.call).toBe(calls[0]);
    // Shown already, at an earlier visit: the next call stands there.
    expect(callInChat(calls, knows({ own, seen: new Set([callKey(calls[0]!)]) }), empty)?.call).toBe(calls[1]);
  });

  it('takes the newest of several reveals', () => {
    const calls = [at(1, 'revealed'), at(2, 'revealed')];
    const own = finished(3);
    expect(callInChat(calls, knows({ own }), empty)?.call).toBe(calls[1]);
    // It was shown: the older one doesn't take its place, and doesn't come when it is put away.
    const seen = new Set([callKey(calls[1]!)]);
    expect(callInChat(calls, knows({ own, seen }), there(2))?.call).toBe(calls[1]);
    expect(callInChat(calls, knows({ own, seen }), empty)).toBeUndefined();
  });

  it('opens covered answers that were put away once the person has finished the part', () => {
    const reveal = at(2, 'revealed');
    const away = new Set([awayKey(reveal)]);
    expect(callInChat([reveal], knows({ away }), empty)).toBeUndefined();
    expect(callInChat([reveal], knows({ away, own: finished(2) }), empty)).toEqual({ call: reveal, covered: false });
    // Put away while it could still be made: the news that the answers are in is another thing.
    const asOpen = new Set([awayKey(at(2, 'open'))]);
    expect(callInChat([reveal], knows({ away: asOpen }), empty)).toEqual({ call: reveal, covered: true });
  });

  it('keeps the call the person is choosing in, or opened by hand, when a reveal comes', () => {
    const calls = [at(2, 'revealed'), at(3, 'open')];
    const own = finished(2);
    expect(callInChat(calls, knows({ own }), there(3, { held: true }))?.call).toBe(calls[1]);
    // Once it is locked there is nothing to lose.
    const locked = [calls[0]!, at(3, 'locked')];
    expect(callInChat(locked, knows({ own }), there(3, { held: true }))?.call).toBe(locked[0]);
    // The call it held is gone from the thread.
    expect(callInChat([calls[0]!], knows({ own }), there(3, { held: true }))?.call).toBe(calls[0]);
  });

  it('keeps what stands there, whatever became of it', () => {
    const closed = at(2, 'closed');
    expect(callInChat([closed, at(3, 'open')], nothing, there(2))).toEqual({ call: closed, covered: false });
    const shown = at(2, 'revealed');
    const memory = knows({ own: finished(2), seen: new Set([callKey(shown)]) });
    expect(callInChat([shown, at(3, 'open')], memory, there(2))).toEqual({ call: shown, covered: false });
  });

  it('never brings a closed call, or a reveal that was shown before, by itself', () => {
    const shown = at(3, 'revealed');
    expect(callInChat([at(2, 'closed'), shown], knows({ seen: new Set([callKey(shown)]) }), empty)).toBeUndefined();
  });

  it('covers the answers for somebody who shows no place, or is not done with the part, until they ask (D-389)', () => {
    const reveal = at(2, 'revealed');
    for (const own of [undefined, { part: 2, state: 'on' } as const, finished(1)]) {
      expect(callInChat([reveal], knows({ own }), empty)).toEqual({ call: reveal, covered: true });
      expect(callInChat([reveal], knows({ own }), there(2))).toEqual({ call: reveal, covered: true });
      expect(callInChat([reveal], knows({ own }), there(2, { asked: callKey(reveal) }))?.covered).toBe(false);
      // They saw it before: there is nothing left to cover.
      const seen = new Set([callKey(reveal)]);
      expect(callInChat([reveal], knows({ own, seen }), there(2, { held: true }))?.covered).toBe(false);
    }
    expect(callInChat([reveal], knows({ own: finished(2) }), empty)?.covered).toBe(false);
  });

  it('offers a call that can still be made before covered answers', () => {
    const calls = [at(2, 'revealed'), at(3, 'open')];
    expect(callInChat(calls, nothing, empty)?.call).toBe(calls[1]);
  });
});
