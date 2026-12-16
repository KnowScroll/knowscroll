import { FRIEND_TYPING_LASTS_MS } from '@knowscroll/contracts';

/**
 * Who is writing to the person right now, by direct conversation (D-507). It lives in memory while the app is open and is
 * never stored: a signal stands for `FRIEND_TYPING_LASTS_MS`, and the next one makes it last.
 */
export interface FriendTyping {
  /** A signal came for this conversation. */
  readonly heard: (conversationId: string) => void;
  /**
   * The signal that stands for this conversation, as a number no other signal has; undefined while nobody is writing. A
   * screen that has shown the message the signal was about can tell the next signal from that one.
   */
  readonly signalOf: (conversationId: string) => number | undefined;
  readonly subscribe: (listener: () => void) => () => void;
  /** Forgets every signal: the connection or the account scope has gone. */
  readonly clear: () => void;
}

export function createFriendTyping(): FriendTyping {
  const listeners = new Set<() => void>();
  const standing = new Map<string, { readonly signal: number; readonly timer: ReturnType<typeof setTimeout> }>();
  let signals = 0;
  const tell = () => {
    for (const listener of [...listeners]) listener();
  };
  return {
    heard(conversationId) {
      clearTimeout(standing.get(conversationId)?.timer);
      signals += 1;
      const timer = setTimeout(() => {
        standing.delete(conversationId);
        tell();
      }, FRIEND_TYPING_LASTS_MS);
      standing.set(conversationId, { signal: signals, timer });
      tell();
    },
    signalOf: (conversationId) => standing.get(conversationId)?.signal,
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    clear() {
      if (standing.size === 0) return;
      for (const { timer } of standing.values()) clearTimeout(timer);
      standing.clear();
      tell();
    },
  };
}
