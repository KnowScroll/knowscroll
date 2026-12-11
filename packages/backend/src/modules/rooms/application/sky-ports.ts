/**
 * The rows the sky's star moments read (migration 0102, D-341). The store that reads them is `SkyStore` in `ports.ts`.
 */

/** What the sky needs of a message that earned a star to say who wrote it and where it is. */
export interface AnswerSource {
  readonly messageId: string;
  readonly discussionId: string;
  /** The message is still shown to members: not removed, not a tombstone. */
  readonly shown: boolean;
  /** Null once the author's account was deleted. */
  readonly authorAccountId: string | null;
}

/** The room's own rows that a star of each act points at. */
export interface StarSources {
  readonly answers: ReadonlyMap<string, AnswerSource>;
  /** How many people answered a finished Launch, by Launch. */
  readonly launches: ReadonlyMap<string, number>;
}
