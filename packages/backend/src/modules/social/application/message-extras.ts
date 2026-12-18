import type { PublicPersonRef } from '@knowscroll/contracts';
import {
  extrasOf as extrasOfShared,
  readExtras as readSharedExtras,
  type MessageExtras as SharedExtras,
} from '../../messages/public.js';
import type { ConversationReader, ConversationStore, MessageRow } from './conversation-ports.js';

/** What a page of messages carries beyond the messages themselves: reactions and the quote of each reply. */
export type MessageExtras = SharedExtras<PublicPersonRef>;

/** Whose conversation the rows are from and who reads them: reactions are masked for the reader. */
export interface ExtrasContext {
  readonly conversationId: string;
  readonly viewerAccountId: string;
  readonly emojiReactions: boolean;
}

/**
 * The reactions on, and the originals quoted by, one page of messages of one conversation, in two reads
 * however many messages there are (the shared rule, `messages/application/extras.ts`). Tombstones carry none.
 */
export function readExtras(
  store: ConversationStore,
  reader: ConversationReader,
  context: ExtrasContext,
  rows: readonly MessageRow[],
): Promise<MessageExtras> {
  return readSharedExtras(
    store,
    reader,
    {
      scopeId: context.conversationId,
      viewerAccountId: context.viewerAccountId,
      emojiReactions: context.emojiReactions,
    },
    rows.filter((row) => row.author !== null),
  );
}

/** The `reactions` and `replyTo` fields of one available message; none for a plain message or a page read without extras. */
export const extrasOf = (row: MessageRow, extras: MessageExtras | undefined) => extrasOfShared(row, extras);
