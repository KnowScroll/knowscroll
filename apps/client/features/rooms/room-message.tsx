import { roomQuoteView, shownReactions, type AvailableRoomMessage } from '@knowscroll/client-core';
import type { MessageReactionKind, RoomMessage } from '@knowscroll/contracts';
import type { ReactNode } from 'react';
import { ChatMessage, type ChatMessageBody, type MenuEnd } from '../conversations/chat-message';
import { residentColourOf } from './identity/room-emblem';
import { canReplyOrReact } from './room-message-actions';

/** What Copy takes: the words as they were written, so a name in them still names that person where they are sent again. */
const copyTextOf = ({ body }: AvailableRoomMessage): string =>
  (body.kind === 'text' ? body.text : body.kind === 'topic' ? '' : (body.note ?? '')).trim();

export interface RoomChatMessageProps {
  readonly message: AvailableRoomMessage;
  /** Every message the reader holds, so a quote reads the original as it is now. */
  readonly all: readonly RoomMessage[];
  readonly mine: boolean;
  readonly ownPersonId: string | undefined;
  readonly lit: boolean;
  readonly body: ChatMessageBody;
  /** What a room adds to the menu. */
  readonly rows: ((menu: MenuEnd) => ReactNode) | undefined;
  /** Absent in a room that is closed. */
  readonly onReply: ((message: AvailableRoomMessage) => void) | undefined;
  readonly onReact: ((message: AvailableRoomMessage, kind: MessageReactionKind, present: boolean) => void) | undefined;
  /** Absent for your own. */
  readonly onReport: ((message: AvailableRoomMessage) => void) | undefined;
  readonly onJump: (sequence: number) => void;
}

/** One message of a room: a person's, or a resident's with an edge in its colour. It is the same message as Talk's (D-513). */
export function RoomChatMessage(props: RoomChatMessageProps) {
  const { message, ownPersonId, onReply, onReact, onReport } = props;
  const { author } = message;
  const answers = canReplyOrReact(message);
  return (
    <ChatMessage
      sequence={message.sequence}
      at={new Date(message.recordedAt)}
      {...(author.kind === 'person'
        ? { name: author.displayName, by: author.personId }
        : { name: author.name, what: 'resident, AI', edge: residentColourOf(author.colour) })}
      mine={props.mine}
      quote={message.replyTo === undefined ? undefined : roomQuoteView(message.replyTo, props.all, ownPersonId)}
      reactions={shownReactions(message, [], ownPersonId)}
      own={message.reactions?.flatMap(({ people }) => people).find(({ personId }) => personId === ownPersonId)}
      body={props.body}
      copyText={copyTextOf(message)}
      lit={props.lit}
      onReply={answers && onReply !== undefined ? () => onReply(message) : undefined}
      onReact={answers && onReact !== undefined ? (kind, present) => onReact(message, kind, present) : undefined}
      onReport={onReport === undefined ? undefined : () => onReport(message)}
      onJump={props.onJump}
      rows={props.rows}
    />
  );
}
