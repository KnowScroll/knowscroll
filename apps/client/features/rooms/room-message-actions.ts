import { ROOM_NOT_COVERED_LINE, type ConversationContentProjection, type RoomMessage } from '@knowscroll/contracts';

/** What the person can do with a message beyond reading it, found from the message. */
export interface MessageActions {
  readonly canStartThread: boolean;
  /** A message with words, not a card or a topic's card, can begin a topic (D-167). */
  readonly canStartTopic: boolean;
  /** Anything with words or a shared card can be challenged, argued against or asked about. */
  readonly canAsk: boolean;
  /** Anyone can mark a message Useful that is not their own; a resident's answer included. */
  readonly canUseful: boolean;
  /** Anyone can report a message that is not their own, an AI inhabitant's included (P03). */
  readonly canReport: boolean;
}

/**
 * True for a resident's fixed "the library doesn't cover that yet" line. Challenging it or asking for the other side
 * would only post the same line again, so no ask is offered under it.
 */
export function isGapLine(message: RoomMessage): boolean {
  return (
    message.status === 'available' &&
    message.author.kind !== 'person' &&
    message.body.kind === 'text' &&
    message.body.text === ROOM_NOT_COVERED_LINE
  );
}

export function actionsFor(message: RoomMessage, ownPersonId: string | undefined): MessageActions {
  const isCard = message.status === 'available' && message.body.kind === 'content';
  const mine =
    message.status === 'available' && message.author.kind === 'person' && message.author.personId === ownPersonId;
  const available = message.status === 'available';
  return {
    canStartThread: isCard,
    canStartTopic: available && message.body.kind === 'text',
    canAsk: available && message.body.kind !== 'topic' && message.suggestion !== 'conversation' && !isGapLine(message),
    canUseful: available && !mine && message.body.kind !== 'topic',
    canReport: message.status === 'available' && !mine,
  };
}

/** A message that is shown, other than a topic's card, can be replied to and reacted to: a resident's too. */
export function canReplyOrReact(message: RoomMessage): boolean {
  return message.status === 'available' && message.body.kind !== 'topic';
}

export const titleOf = (card: ConversationContentProjection): string | undefined =>
  card.status === 'available'
    ? card.metadata.title
    : card.status === 'corrected'
      ? card.current.metadata.title
      : undefined;

/** The title of the Reel or Scroll a message shows. */
export function cardTitle(message: RoomMessage): string | undefined {
  if (message.status !== 'available') return undefined;
  if (message.body.kind === 'content') return titleOf(message.body.content);
  if (message.body.kind === 'snippet') return titleOf(message.body.snippet.content);
  return undefined;
}
