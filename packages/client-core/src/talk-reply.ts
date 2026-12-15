import {
  MESSAGE_REACTION_KINDS,
  type MessageQuote,
  type MessageReactionKind,
  type PublicPersonRef,
} from '@knowscroll/contracts';
import type { ReactionWish } from './reaction-wishes';

/** What both a direct message and a thread message look like to the parts of Talk that quote and react to them. */
export type QuotableMessage =
  | {
      readonly status: 'available';
      readonly messageId: string;
      readonly sequence: number;
      readonly author: PublicPersonRef;
      readonly recordedAt: string;
      readonly body:
        | { readonly kind: 'text'; readonly text: string }
        | { readonly kind: 'content' | 'snippet'; readonly note?: string };
      readonly replyTo?: MessageQuote | undefined;
      readonly reactions?:
        | readonly {
            readonly kind: MessageReactionKind;
            readonly mine: boolean;
            readonly people: readonly PublicPersonRef[];
          }[]
        | undefined;
    }
  | { readonly status: 'unavailable'; readonly messageId: string; readonly sequence: number };

/** The most characters of an original shown in a quote or above the message box. */
const PREVIEW_LENGTH = 120;

/** The first words of some text on one line, cut to the length a quote shows. Rooms quote with the same rule. */
export function previewWords(text: string): string {
  const words = text.replace(/\s+/gu, ' ').trim();
  const letters = [...words];
  return letters.length <= PREVIEW_LENGTH ? words : `${letters.slice(0, PREVIEW_LENGTH - 1).join('')}…`;
}

/** The first words of a message: its text, or a card's note, or nothing for a card with none. */
export function messagePreview(message: QuotableMessage): string {
  if (message.status === 'unavailable') return '';
  return previewWords(message.body.kind === 'text' ? message.body.text : (message.body.note ?? ''));
}

/** What a reply's quote strip shows: who said it and the first words, or that the original is gone. */
export interface QuoteView {
  readonly messageId: string;
  readonly sequence: number;
  /** Undefined when the original was removed: the strip says so and does not jump. */
  readonly author: string | undefined;
  readonly preview: string;
}

/**
 * The quote of a reply. The reader's own copy of the original wins over the words the server sent with
 * the reply, because the copy is newer: an original removed after the reply was read stops being
 * quoted as soon as its tombstone arrives. When the original is not loaded (it is older than the
 * page) the server's words stand. The reader's own words are quoted as "You" (the quote strip of T3), which needs
 * `ownPersonId`; without it every author is named.
 */
export function quoteView(replyTo: MessageQuote, loaded: readonly QuotableMessage[], ownPersonId?: string): QuoteView {
  const nameOf = (person: PublicPersonRef): string => (person.personId === ownPersonId ? 'You' : person.displayName);
  const own = loaded.find((candidate) => candidate.sequence === replyTo.sequence);
  if (own?.status === 'unavailable')
    return { messageId: replyTo.messageId, sequence: replyTo.sequence, author: undefined, preview: '' };
  if (own?.status === 'available')
    return {
      messageId: own.messageId,
      sequence: own.sequence,
      author: nameOf(own.author),
      preview: messagePreview(own),
    };
  return replyTo.original.status === 'available'
    ? {
        messageId: replyTo.messageId,
        sequence: replyTo.sequence,
        author: nameOf(replyTo.original.author),
        preview: replyTo.original.preview,
      }
    : { messageId: replyTo.messageId, sequence: replyTo.sequence, author: undefined, preview: '' };
}

/** What `heldReactions` reads of a message, so a Talk message and a room's both fit: only the reactions. */
export type ReactionHolder = {
  readonly reactions?: readonly { readonly kind: MessageReactionKind; readonly mine: boolean }[] | undefined;
} & Readonly<Record<string, unknown>>;

/** The reactions the reader has put on a message (a Talk message or a room's). */
export function heldReactions(message: ReactionHolder): ReadonlySet<MessageReactionKind> {
  return new Set((message.reactions ?? []).filter((reaction) => reaction.mine).map((reaction) => reaction.kind));
}

/** One kind of reaction on a message, as the person should see it now. */
export interface ShownReaction {
  readonly kind: MessageReactionKind;
  readonly mine: boolean;
  readonly count: number;
  /** Everybody behind it but the reader. */
  readonly others: readonly PublicPersonRef[];
}

/**
 * The reactions on a message with what the reader just chose counted in, always in the order of the five. Their own
 * tap shows at once; the server's answer takes its place when the chat has been read again.
 */
export function shownReactions(
  message: Pick<Extract<QuotableMessage, { status: 'available' }>, 'messageId' | 'reactions'>,
  wishes: readonly ReactionWish[],
  ownPersonId: string | undefined,
): ShownReaction[] {
  return MESSAGE_REACTION_KINDS.flatMap((kind) => {
    const kept = message.reactions?.find((reaction) => reaction.kind === kind);
    const wish = wishes.find((candidate) => candidate.messageId === message.messageId && candidate.kind === kind);
    const held = kept?.mine ?? false;
    const mine = wish?.present ?? held;
    const count = (kept?.people.length ?? 0) + Number(mine) - Number(held);
    const others = (kept?.people ?? []).filter((person) => person.personId !== ownPersonId);
    return count > 0 ? [{ kind, mine, count, others }] : [];
  });
}

/**
 * Who reacted, for the list a pill opens: "You" first, then the others by name. `ownPersonId` is the
 * reader's own public person ID; without it nobody is called "You".
 */
export function reactorNames(people: readonly PublicPersonRef[], ownPersonId: string | undefined): string[] {
  const own = people.filter((person) => person.personId === ownPersonId).map(() => 'You');
  const others = people
    .filter((person) => person.personId !== ownPersonId)
    .map((person) => person.displayName)
    .sort((a, b) => a.localeCompare(b));
  return [...own, ...others];
}

/**
 * The message a waiting reply answers, unless the reader's own copy shows it was removed meanwhile: then there is
 * nothing left to answer and the reply chip goes. A message not loaded (older than the page) is taken as it is.
 */
export function liveReplyTarget<M extends QuotableMessage>(
  target: M | undefined,
  loaded: readonly QuotableMessage[],
): M | undefined {
  if (target === undefined) return undefined;
  return loaded.find((candidate) => candidate.sequence === target.sequence)?.status === 'unavailable'
    ? undefined
    : target;
}
