/**
 * The rows of a private room's invite links (migration 0138) as the use cases read them. The store that reads and writes them is
 * `LinkStore`, with the room's other stores in `ports.ts`. A link names its secret only by the secret's SHA-256, in hex.
 */

export interface LinkRow {
  readonly linkId: string;
  readonly roomId: string;
  /** The member who made the link: the person a new member's friend request goes to. */
  readonly createdByAccountId: string;
  readonly createdAt: Date;
  readonly expiresAt: Date;
  /** When it was replaced, taken back or its maker left; none while it has not been. */
  readonly revokedAt: Date | null;
}

/** A link as it is first written. */
export interface NewLink {
  readonly linkId: string;
  readonly tokenHash: string;
  readonly createdByAccountId: string;
  readonly now: Date;
  readonly expiresAt: Date;
}
