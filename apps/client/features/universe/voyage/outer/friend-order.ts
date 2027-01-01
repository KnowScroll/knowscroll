/**
 * The friends of the outer stop. The roster reads them oldest profile first (the server lists friends by person id, a
 * time-ordered id made when that friend made their profile); the owner's leaning (A) is to keep that order, so they
 * take their places in the roster's own order.
 */

/** A friend as the outer stop knows them: no presence, nothing the Friends list does not already show. */
export interface OuterFriend {
  readonly personId: string;
  readonly handle: string;
  /** The display name. */
  readonly name: string;
}
