import { useState } from 'react';
import { liveReplyTarget, messagePreview, type QuotableMessage } from '@knowscroll/client-core';
import type { ReplyTarget } from './composer';
import type { AvailableTalkMessage } from './talk-message';

/**
 * The message the person is answering, from choosing Reply to sending. If it is removed meanwhile there is nothing left
 * to answer: the box says so, and what they wrote goes as a message of its own.
 */
export function useReply(messages: readonly QuotableMessage[]) {
  const [answered, setAnswered] = useState<AvailableTalkMessage>();
  const live = liveReplyTarget(answered, messages);
  const target: ReplyTarget | undefined =
    answered === undefined
      ? undefined
      : live === undefined
        ? 'removed'
        : { author: live.author.displayName, preview: messagePreview(live) };
  return {
    start: setAnswered,
    clear: () => setAnswered(undefined),
    messageId: live?.messageId,
    target,
  };
}
