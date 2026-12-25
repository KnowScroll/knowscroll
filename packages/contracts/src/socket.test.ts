import { describe, expect, it } from 'vitest';
import {
  ConversationTypingSchema,
  FRIEND_TYPING_HINT_MS,
  FRIEND_TYPING_LASTS_MS,
  FriendTypingSchema,
} from './socket.js';

const id = (n: number) => `0199a000-0000-7000-8000-${String(n).padStart(12, '0')}`;

describe('typing in a direct conversation over the socket', () => {
  const conversation = { conversationId: id(1), membershipId: id(2), membershipRevision: 1 };

  it('names the sender’s own place in the conversation, and nothing else', () => {
    expect(ConversationTypingSchema.parse({ conversation })).toEqual({ conversation });
    for (const body of [
      {},
      { conversation: { conversationId: id(1) } },
      { conversation, text: 'so I was thinking' },
      { conversation, personId: id(3) },
      { threadId: id(1) },
    ])
      expect(ConversationTypingSchema.safeParse(body).success).toBe(false);
  });

  it('tells the other person which conversation, never who or what', () => {
    expect(FriendTypingSchema.parse({ conversationId: id(1) })).toEqual({ conversationId: id(1) });
    expect(FriendTypingSchema.safeParse({ conversationId: id(1), personId: id(3) }).success).toBe(false);
  });

  it('is said again before the last one runs out, so the dots do not blink while somebody goes on writing', () => {
    expect(FRIEND_TYPING_HINT_MS).toBeLessThan(FRIEND_TYPING_LASTS_MS);
  });
});
