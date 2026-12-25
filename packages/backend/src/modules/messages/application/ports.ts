import type { MessageReactionKind, PublicPersonRef } from '@knowscroll/contracts';

/**
 * The stores the shared rules read and write through. Each module (Talk, rooms) implements them over its own
 * tables. `L` is the module's lock type (what proves a write holds the scope's lock) and `R` the reader it reads with.
 * `scopeId` is the conversation ID for Talk and the discussion ID for rooms.
 */

/** A message found by ID inside one scope: its sequence, and whether it is a tombstone or hidden. */
export interface MessageRef {
  readonly sequence: number;
  readonly removed: boolean;
}

export interface MessageRefStore<L> {
  /** The message with this ID in this scope (never another scope's), if any. */
  messageRef(lock: L, scopeId: string, messageId: string): Promise<MessageRef | undefined>;
}

/** One person's reaction of one kind on one message of a scope. */
export interface ReactionKey {
  readonly scopeId: string;
  readonly sequence: number;
  readonly accountId: string;
  readonly kind: MessageReactionKind;
}

export interface ReactionStore<L> extends MessageRefStore<L> {
  /** Whether the person holds this reaction on this message now. */
  hasReaction(lock: L, reaction: ReactionKey): Promise<boolean>;
  /**
   * The different reactions on this message, whoever gave them, to see whether there is room for another. From here to the end of the
   * command nobody else may add one here: the store takes that lock itself, if the caller's is one that several hold at once.
   */
  kindsOn(lock: L, scopeId: string, sequence: number): Promise<readonly MessageReactionKind[]>;
  /** Puts the reaction on or takes it off. The caller has already seen that the state differs. */
  setReaction(lock: L, reaction: ReactionKey & { readonly present: boolean; readonly now: Date }): Promise<void>;
}

/** One person's reaction on one message, as the reader may see it (their blocks already left out). */
export interface ReactionRow {
  readonly sequence: number;
  readonly kind: MessageReactionKind;
  readonly accountId: string;
  readonly person: PublicPersonRef;
}

/** The words a reply quotes: the original's author (null once removed) and its text or note. */
export interface QuoteRow<Author> {
  readonly sequence: number;
  readonly messageId: string;
  readonly author: Author | null;
  readonly text: string | null;
  readonly note: string | null;
}

export interface ExtrasStore<R, Author> {
  /**
   * The reactions on these messages, without people the viewer has blocked, ordered by the reactor's display
   * name and then person ID. Never by when they reacted: no order of reacting is carried (D-147).
   */
  reactionsOf(
    reader: R,
    scopeId: string,
    sequences: readonly number[],
    viewerAccountId: string,
  ): Promise<readonly ReactionRow[]>;
  /** The originals that these message sequences are replies to. */
  quotesOf(reader: R, scopeId: string, sequences: readonly number[]): Promise<readonly QuoteRow<Author>[]>;
}
