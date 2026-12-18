import {
  compareReactionKinds,
  type MessageQuote,
  type MessageReactionKind,
  type PublicPersonRef,
} from '@knowscroll/contracts';
import type { ReactionWish } from './reaction-wishes';
import { cutShort, tidyCut } from './emoji/emoji-pieces';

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
  return cutShort(text.replace(/\s+/gu, ' ').trim(), PREVIEW_LENGTH);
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
  /** The original is still there, but the reader blocked who wrote it. Only said of a reply on its way in a room. */
  readonly blocked?: boolean;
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
        preview: tidyCut(replyTo.original.preview),
      }
    : { messageId: replyTo.messageId, sequence: replyTo.sequence, author: undefined, preview: '' };
}

/** The quote of a reply that is still on its way, from the reader's copy of what it answers. Nothing while that is not loaded. */
export function answeredView(
  messageId: string,
  loaded: readonly QuotableMessage[],
  ownPersonId?: string,
): QuoteView | undefined {
  const original = loaded.find((candidate) => candidate.messageId === messageId);
  if (original === undefined) return undefined;
  const { sequence } = original;
  return quoteView({ messageId, sequence, original: { status: 'unavailable' } }, [original], ownPersonId);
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
 * The reactions on a message with what the reader just chose counted in: the five first, then any other emoji. Their own
 * tap shows at once; the server's answer takes its place when the chat has been read again.
 */
export function shownReactions(
  message: Pick<Extract<QuotableMessage, { status: 'available' }>, 'messageId' | 'reactions'>,
  wishes: readonly ReactionWish[],
  ownPersonId: string | undefined,
): ShownReaction[] {
  const wished = wishes.filter((wish) => wish.messageId === message.messageId);
  const kinds = new Set([...(message.reactions ?? []), ...wished].map(({ kind }) => kind));
  return [...kinds].sort(compareReactionKinds).flatMap((kind) => {
    const kept = message.reactions?.find((reaction) => reaction.kind === kind);
    const wish = wished.find((candidate) => candidate.kind === kind);
    const held = kept?.mine ?? false;
    const mine = wish?.present ?? held;
    const count = (kept?.people.length ?? 0) + Number(mine) - Number(held);
    const others = (kept?.people ?? []).filter((person) => person.personId !== ownPersonId);
    return count > 0 ? [{ kind, mine, count, others }] : [];
  });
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
