import {
  MESSAGE_REACTION_KINDS,
  type MessageReactionKind,
  type PublicPersonRef,
  type RoomAuthor,
  type RoomMention,
  type RoomMessage,
  type RoomMessageQuote,
} from '@knowscroll/contracts';
import { tidyCut } from './emoji/emoji-pieces';
import { previewWords } from './talk-reply';

/** A room message that is shown: the only kind that can be replied to or reacted to. */
export type AvailableRoomMessage = Extract<RoomMessage, { status: 'available' }>;
type Available = AvailableRoomMessage;

/** Who wrote a message, as a quote or a reply bar names them: a person by name ("You" for the reader), a resident by its name. */
export function roomAuthorName(author: RoomAuthor, ownPersonId: string | undefined): string {
  if (author.kind === 'ai') return author.name;
  return author.personId === ownPersonId ? 'You' : author.displayName;
}

/** The first words of a room message: its text or a card's note; nothing for a card without one, a topic card or a marker. */
export function roomMessagePreview(message: RoomMessage): string {
  if (message.status !== 'available') return '';
  const { body } = message;
  if (body.kind === 'text') return previewWords(body.text);
  if (body.kind === 'content' || body.kind === 'snippet') return previewWords(body.note ?? '');
  return '';
}

/** What a reply's quote strip shows: who said it and the first words, or that the original is gone. */
export interface RoomQuoteView {
  readonly messageId: string;
  readonly sequence: number;
  /** Undefined when the original is gone: the strip says so and does not jump. */
  readonly author: string | undefined;
  readonly preview: string;
  /** The original is still there, but the reader blocked who wrote it: no reply to it is taken any more. */
  readonly blocked?: boolean;
}

/**
 * The quote of a reply in a room. The reader's own copy of the original wins over the words the server sent with the
 * reply, because the copy is newer: an original removed after the reply was read stops being quoted as soon as its marker
 * arrives. An original older than the page the reader holds keeps the server's words. The original may be a resident's.
 */
export function roomQuoteView(
  replyTo: RoomMessageQuote,
  loaded: readonly RoomMessage[],
  ownPersonId: string | undefined,
): RoomQuoteView {
  const gone = { messageId: replyTo.messageId, sequence: replyTo.sequence, author: undefined, preview: '' };
  const own = loaded.find((candidate) => candidate.sequence === replyTo.sequence);
  if (own !== undefined) {
    if (own.status !== 'available') return gone;
    return {
      messageId: own.messageId,
      sequence: own.sequence,
      author: roomAuthorName(own.author, ownPersonId),
      preview: roomMessagePreview(own),
    };
  }
  return replyTo.original.status === 'available'
    ? {
        messageId: replyTo.messageId,
        sequence: replyTo.sequence,
        author: roomAuthorName(replyTo.original.author, ownPersonId),
        preview: tidyCut(replyTo.original.preview),
      }
    : gone;
}

/**
 * The quote of a reply that is still on its way, from the reader's copy of what it answers. Nothing while that is not loaded,
 * nor when it is a resident's message the reader keeps away: that one can still be answered.
 */
export function roomAnsweredView(
  messageId: string,
  loaded: readonly RoomMessage[],
  ownPersonId: string | undefined,
): RoomQuoteView | undefined {
  const original = loaded.find((candidate) => candidate.messageId === messageId);
  if (original === undefined || original.status === 'muted') return undefined;
  const { sequence } = original;
  const view = roomQuoteView({ messageId, sequence, original: { status: 'unavailable' } }, [original], ownPersonId);
  return original.status === 'blocked' ? { ...view, blocked: true } : view;
}

/** One run of a message's text: plain words, or the span the server stored as naming someone. */
export type MentionSpan =
  { readonly kind: 'words'; readonly text: string } | { readonly kind: 'mention'; readonly mention: RoomMention };

/**
 * A message's text cut at its stored mentions, in text order. The offsets are UTF-16 code units, which is what string
 * indices are, so they are used as they are. A stored span that does not start on an `@` inside the text, or that
 * overlaps the one before it, is drawn as plain words: the screen never trusts an offset enough to cut a word in half.
 */
export function mentionSpans(text: string, mentions: readonly RoomMention[] | undefined): readonly MentionSpan[] {
  const spans: MentionSpan[] = [];
  let at = 0;
  for (const mention of [...(mentions ?? [])].sort((first, second) => first.start - second.start)) {
    const end = mention.start + mention.length;
    if (mention.start < at || end > text.length || text[mention.start] !== '@') continue;
    if (mention.start > at) spans.push({ kind: 'words', text: text.slice(at, mention.start) });
    spans.push({ kind: 'mention', mention });
    at = end;
  }
  if (at < text.length || spans.length === 0) spans.push({ kind: 'words', text: text.slice(at) });
  return spans;
}

type Reactions = NonNullable<Available['reactions']>;

/**
 * The reactions of a message once the reader's own is added or taken back, for showing it before the server answers.
 * Kinds stay in the order of the five; a kind nobody holds is dropped, and a message left with none has no reactions.
 * The server's copy replaces this one as soon as the catch-up reads it.
 */
export function withReaction(
  reactions: Available['reactions'],
  kind: MessageReactionKind,
  present: boolean,
  reader: PublicPersonRef,
): Reactions | undefined {
  const next = MESSAGE_REACTION_KINDS.flatMap((candidate) => {
    const current = reactions?.find((reaction) => reaction.kind === candidate);
    if (candidate !== kind) return current === undefined ? [] : [current];
    const others = (current?.people ?? []).filter((person) => person.personId !== reader.personId);
    const people = present ? [...others, reader] : others;
    return people.length === 0 ? [] : [{ kind: candidate, mine: present, people }];
  });
  return next.length === 0 ? undefined : next;
}

/**
 * The message a waiting reply answers, unless the reader's own copy shows it is no longer shown (removed, its author
 * gone, or the reader blocked them): then there is nothing left to answer and the reply bar goes. A message not loaded
 * (older than the page) is taken as it is.
 */
export function liveRoomReply(target: Available | undefined, loaded: readonly RoomMessage[]): Available | undefined {
  if (target === undefined) return undefined;
  const own = loaded.find((candidate) => candidate.sequence === target.sequence);
  return own !== undefined && own.status !== 'available' ? undefined : target;
}

/** What the bar above the message box says of the message a reply answers: its author's name (a person's own name, not "You") and the first words. */
export function roomReplyBar(message: Available): { readonly author: string; readonly preview: string } {
  return {
    author: message.author.kind === 'ai' ? message.author.name : message.author.displayName,
    preview: roomMessagePreview(message),
  };
}
