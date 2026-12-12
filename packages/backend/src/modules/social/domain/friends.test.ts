import { describe, expect, it } from 'vitest';
import { apply, atTime, openRequestIfAllowed, replayAllowed, REQUEST_WINDOW_MS, sideOf, type Pair } from './friends.js';
const pair = (): Pair => ({
  id: 'private',
  low: 'a',
  high: 'b',
  privateRevision: 0,
  lineage: null,
  window: null,
  sides: [
    { accountId: 'a', blocked: false, revision: 0, state: 'none' },
    { accountId: 'b', blocked: false, revision: 0, state: 'none' },
  ],
});
function act(
  p: Pair,
  actor: string,
  operation: Parameters<typeof apply>[1]['operation'],
  expected: number,
  now = 1,
  requestId?: string,
) {
  const result = apply(p, { actor, operation, expected, ...(requestId ? { requestId } : {}) }, now, 'request');
  if (result.kind !== 'accepted') throw new Error(`CI transition refused: ${result.code}`);
  return result.pair;
}
describe('caller-public Friends views', () => {
  it('silent decline preserves sender revision, identity, cooldown, retry and deadline', () => {
    const ignored = act(pair(), 'a', 'request', 0),
      declined = act(ignored, 'b', 'decline', 1, 2, 'request');
    expect(sideOf(declined, 'a')).toEqual(sideOf(ignored, 'a'));
    for (const now of [3, REQUEST_WINDOW_MS, REQUEST_WINDOW_MS + 1]) {
      expect(sideOf(atTime(declined, now), 'a')).toEqual(sideOf(atTime(ignored, now), 'a'));
      expect(apply(declined, { actor: 'a', operation: 'request', expected: 0 }, now, 'new').kind).toEqual(
        apply(ignored, { actor: 'a', operation: 'request', expected: 0 }, now, 'new').kind,
      );
    }
    expect(sideOf(act(declined, 'a', 'cancel', 1, 3, 'request'), 'a')).toEqual(
      sideOf(act(ignored, 'a', 'cancel', 1, 3, 'request'), 'a'),
    );
    expect(atTime(atTime(declined, REQUEST_WINDOW_MS + 1), REQUEST_WINDOW_MS + 2)).toEqual(
      atTime(declined, REQUEST_WINDOW_MS + 1),
    );
  });
  it('reciprocal request cannot accept; explicit acceptance and remove fence old lineage', () => {
    const pending = act(pair(), 'a', 'request', 0);
    expect(act(pending, 'b', 'request', 1).lineage).toBeNull();
    const accepted = act(pending, 'b', 'accept', 1, 3, 'request');
    expect(accepted.sides.map((s) => s.state)).toEqual(['friends', 'friends']);
    expect(replayAllowed(accepted, 'b', 'accept', 'request', 3)).toBe(true);
    const removed = act(accepted, 'a', 'remove', 2);
    expect(replayAllowed(removed, 'b', 'accept', 'request', 3)).toBe(false);
  });
  it('block stops acceptance, preserves pending sender view and unblock restores nothing', () => {
    const pending = act(pair(), 'a', 'request', 0),
      blocked = act(pending, 'b', 'block', 1);
    expect(sideOf(blocked, 'a')).toEqual(sideOf(pending, 'a'));
    expect(apply(blocked, { actor: 'a', operation: 'accept', expected: 1, requestId: 'request' }, 2, 'other')).toEqual({
      kind: 'refused',
      code: 'unavailable',
    });
    const unblocked = act(blocked, 'b', 'unblock', 2);
    expect(sideOf(unblocked, 'b').state).toBe('none');
    expect(unblocked.lineage).toBeNull();
    expect(
      apply(unblocked, { actor: 'b', operation: 'accept', expected: 3, requestId: 'request' }, 2, 'other'),
    ).toEqual({ kind: 'refused', code: 'unavailable' });
  });
  it.each(['accept', 'decline', 'cancel'] as const)(
    'binds %s to UUID identity without rewriting lineage',
    (operation) => {
      const requestId = '0199f0a0-0000-7000-8000-abcdef012345';
      const initial = apply(pair(), { actor: 'a', operation: 'request', expected: 0 }, 1, requestId);
      if (initial.kind !== 'accepted') throw new Error('CI request setup');
      const pending = initial.pair;
      const actor = operation === 'cancel' ? 'a' : 'b';
      expect(
        apply(
          pending,
          { actor, operation, expected: 1, requestId: '0199F0A0-0000-7000-8000-ABCDEF012346' },
          2,
          'unused',
        ),
      ).toEqual({ kind: 'refused', code: 'unavailable' });
      const accepted = apply(
        pending,
        { actor, operation, expected: 1, requestId: requestId.toUpperCase() },
        2,
        'unused',
      );
      expect(accepted.kind).toBe('accepted');
      if (accepted.kind !== 'accepted') throw new Error('CI UUID identity admission');
      expect(accepted.pair.window?.id).toBe(requestId);
      expect(pending.window?.disposition).toBe('pending');
      if (operation === 'accept') expect(accepted.pair.lineage).toBe(requestId);
    },
  );
  it('does not mutate input and checks public counter exhaustion', () => {
    const source = pair();
    source.sides[0].revision = Number.MAX_SAFE_INTEGER;
    expect(() => act(source, 'a', 'request', Number.MAX_SAFE_INTEGER)).toThrow('SOCIAL_COUNTER_EXHAUSTED');
    expect(source.window).toBeNull();
  });
});

describe('a friend request opened by the server for a person who came in by a link', () => {
  const opened = (source: Pair, actor: string, now = 1) => openRequestIfAllowed(source, actor, now, 'request');

  it('opens a request from the new member when nothing stands between the two', () => {
    const pair_ = opened(pair(), 'a');
    expect(pair_).toBeDefined();
    expect(sideOf(pair_!, 'a').state).toBe('outgoing');
    expect(sideOf(pair_!, 'b').state).toBe('incoming');
    expect(pair_!.window).toMatchObject({ id: 'request', sender: 'a', recipient: 'b', disposition: 'pending' });
  });

  it('does nothing for people who are already friends', () => {
    const friends = act(act(pair(), 'a', 'request', 0), 'b', 'accept', 1, 2, 'request');
    expect(opened(friends, 'a', 3)).toBeUndefined();
  });

  it('does nothing while a request is pending in either direction, and never accepts the other side’s', () => {
    const pending = act(pair(), 'a', 'request', 0);
    expect(opened(pending, 'a', 2)).toBeUndefined();
    expect(opened(pending, 'b', 2)).toBeUndefined();
  });

  it('does nothing in the cooldown after a decline, and opens a new request once the window is over', () => {
    const declined = act(act(pair(), 'a', 'request', 0), 'b', 'decline', 1, 2, 'request');
    expect(opened(declined, 'a', 3)).toBeUndefined();
    expect(opened(declined, 'a', REQUEST_WINDOW_MS + 1)).toBeDefined();
  });

  it('does nothing when either has blocked the other', () => {
    const blockedByPeer = act(pair(), 'b', 'block', 0);
    const blockedByActor = act(pair(), 'a', 'block', 0);
    expect(opened(blockedByPeer, 'a')).toBeUndefined();
    expect(opened(blockedByActor, 'a')).toBeUndefined();
  });

  it('does nothing, and says nothing, when a counter ran out', () => {
    const source = pair();
    source.sides[0].revision = Number.MAX_SAFE_INTEGER;
    expect(opened(source, 'a')).toBeUndefined();
  });

  it('leaves its input as it was', () => {
    const source = pair();
    opened(source, 'a');
    expect(source.window).toBeNull();
    expect(sideOf(source, 'a').state).toBe('none');
  });
});
