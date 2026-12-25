import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FRIEND_TYPING_HINT_MS, FRIEND_TYPING_LASTS_MS } from '@knowscroll/contracts';
import { createFriendTyping } from './friend-typing';

const [chat, other] = ['chat-with-ravi', 'chat-with-meera'];

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe('who is writing to you right now', () => {
  it('stands for a few seconds after a signal, in that conversation only', () => {
    const typing = createFriendTyping();
    const told = vi.fn();
    typing.subscribe(told);
    expect(typing.signalOf(chat)).toBeUndefined();
    typing.heard(chat);
    expect(typing.signalOf(chat)).toBeDefined();
    expect(typing.signalOf(other)).toBeUndefined();
    expect(told).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(FRIEND_TYPING_LASTS_MS - 1);
    expect(typing.signalOf(chat)).toBeDefined();
    vi.advanceTimersByTime(1);
    expect(typing.signalOf(chat)).toBeUndefined();
    expect(told).toHaveBeenCalledTimes(2);
  });

  it('goes on without a gap while signals keep coming, and each is a new one', () => {
    const typing = createFriendTyping();
    const signals = new Set<number | undefined>();
    for (let sent = 0; sent < 4; sent += 1) {
      typing.heard(chat);
      signals.add(typing.signalOf(chat));
      vi.advanceTimersByTime(FRIEND_TYPING_HINT_MS);
      expect(typing.signalOf(chat)).toBeDefined();
    }
    expect(signals.size).toBe(4);
    vi.advanceTimersByTime(FRIEND_TYPING_LASTS_MS - FRIEND_TYPING_HINT_MS);
    expect(typing.signalOf(chat)).toBeUndefined();
  });

  it('forgets everything at once, and says so only when there was something', () => {
    const typing = createFriendTyping();
    const told = vi.fn();
    typing.subscribe(told);
    typing.clear();
    expect(told).not.toHaveBeenCalled();
    typing.heard(chat);
    typing.heard(other);
    told.mockClear();
    typing.clear();
    expect([typing.signalOf(chat), typing.signalOf(other)]).toEqual([undefined, undefined]);
    expect(told).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(FRIEND_TYPING_LASTS_MS * 2);
    expect(told).toHaveBeenCalledTimes(1);
  });

  it('no longer tells a screen that has gone', () => {
    const typing = createFriendTyping();
    const told = vi.fn();
    typing.subscribe(told)();
    typing.heard(chat);
    expect(told).not.toHaveBeenCalled();
  });
});
