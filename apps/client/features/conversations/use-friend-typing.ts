import { useState, useSyncExternalStore } from 'react';
import type { FriendTyping } from '@knowscroll/client-core';

/**
 * Whether the friend of this chat is writing to you right now (D-507). `newest` is their newest message here: when one
 * arrives, the signals before it were about that message, so only a later one counts again. So is a signal from before the
 * chat opened: its message may be here already. While they go on writing the next one comes within 3 seconds.
 */
export function useFriendTyping(typing: FriendTyping, conversationId: string, newest: number): boolean {
  const signal = useSyncExternalStore(typing.subscribe, () => typing.signalOf(conversationId));
  const [answered, setAnswered] = useState({ newest, signal });
  if (newest > answered.newest) setAnswered({ newest, signal });
  return signal !== undefined && signal !== answered.signal;
}
