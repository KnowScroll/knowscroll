import { quoteView, shownReactions, type QuotableMessage, type ReactionWish } from '@knowscroll/client-core';
import type { MessageReactionKind, PublicPersonRef } from '@knowscroll/contracts';
import type { ReactNode } from 'react';
import { ChatMessage, type ChatMessageBody } from './chat-message';

/** One message that is not removed: what the quote, the reactions and the menu are built from. */
export type AvailableTalkMessage = Extract<QuotableMessage, { status: 'available' }>;

export interface TalkMessageProps {
  readonly message: AvailableTalkMessage;
  /** Every message the reader holds, so a quote reads the original as it is now. */
  readonly all: readonly QuotableMessage[];
  readonly mine: boolean;
  /** More than one friend talks here (a thread), so in Daylight a friend's bubble has their own colour. */
  readonly group?: boolean;
  /** The reader's public person ID, for "You" in a quote and in the list of who reacted. */
  readonly ownPersonId: string | undefined;
  /** What the reader just chose and the server has not answered yet: it shows at once. */
  readonly wishes: readonly ReactionWish[];
  readonly lit: boolean;
  /** False once the conversation has ended: it can still be read, nothing more can be said or reacted. */
  readonly open: boolean;
  readonly body: ChatMessageBody;
  readonly found?: string | undefined;
  readonly onReply: (message: AvailableTalkMessage) => void;
  readonly onReact: (message: AvailableTalkMessage, kind: MessageReactionKind, present: boolean) => void;
  /** Reports another person's message; absent for your own. */
  readonly onReport?: ((message: AvailableTalkMessage) => void) | undefined;
  readonly onJump: (sequence: number) => void;
  /** Rows a screen adds to the menu after Copy (a thread's What if…). */
  readonly extraRows?: ((close: () => void) => ReactNode) | undefined;
}

/** The words a person copies from a message: its text, or the note of a card. */
const copyTextOf = (message: AvailableTalkMessage): string => {
  const words = message.body.kind === 'text' ? message.body.text : (message.body.note ?? '');
  return words.trim();
};

/** Who the reader is, from anything the chat holds of them. */
function ownRef(all: readonly QuotableMessage[], ownPersonId: string | undefined): PublicPersonRef | undefined {
  for (const message of all) {
    if (message.status !== 'available') continue;
    if (message.author.personId === ownPersonId) return message.author;
    for (const reaction of message.reactions ?? [])
      for (const person of reaction.people) if (person.personId === ownPersonId) return person;
  }
  return undefined;
}

/** One message of a direct chat or a thread. */
export function TalkMessage(props: TalkMessageProps) {
  const { message, all, mine, group = false, ownPersonId, open, onReport, extraRows } = props;
  return (
    <ChatMessage
      sequence={message.sequence}
      at={new Date(message.recordedAt)}
      name={message.author.displayName}
      mine={mine}
      by={group ? message.author.personId : undefined}
      quote={message.replyTo === undefined ? undefined : quoteView(message.replyTo, all, ownPersonId)}
      reactions={shownReactions(message, props.wishes, ownPersonId)}
      own={ownRef(all, ownPersonId)}
      body={props.body}
      copyText={copyTextOf(message)}
      lit={props.lit}
      found={props.found}
      onReply={open ? () => props.onReply(message) : undefined}
      onReact={open ? (kind, present) => props.onReact(message, kind, present) : undefined}
      onReport={onReport === undefined ? undefined : () => onReport(message)}
      onJump={props.onJump}
      rows={extraRows === undefined ? undefined : ({ close }) => extraRows(close)}
    />
  );
}
