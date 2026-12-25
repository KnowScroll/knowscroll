import type { PublicPersonRef } from '@knowscroll/contracts';
import type { PersonalScopeTx } from '../../../identity/public.js';

// --- What the application needs from outside ----------------------------------------------

/** A person the caller can name: a public profile, by account. */
export interface PersonLookup {
  byAccounts(scope: PersonalScopeTx, accountIds: readonly string[]): Promise<ReadonlyMap<string, PublicPersonRef>>;
  /** The account behind a public person ID, for the maker naming whom to remove. */
  accountOf(scope: PersonalScopeTx, personId: string): Promise<string | undefined>;
  /** Whether the account has a claimed sharing profile. */
  hasProfile(scope: PersonalScopeTx, accountId: string): Promise<boolean>;
  /** The accounts that hold these handles (lower case): only a claimed profile of an active account is found. */
  byHandles(
    scope: PersonalScopeTx,
    handles: readonly string[],
  ): Promise<readonly { readonly accountId: string; readonly handle: string }[]>;
}

/** Which of these accounts the caller has blocked (their words are collapsed for the caller only). */
export type BlockedLookup = (
  scope: PersonalScopeTx,
  accountId: string,
  candidates: readonly string[],
) => Promise<ReadonlySet<string>>;

/**
 * Which of these accounts have blocked the caller. Server-only: the answer decides only whether a notice is written for the
 * blocker and is never shown to anyone, so the caller can never learn of a block.
 */
export type BlockersLookup = BlockedLookup;

export interface FriendLookup {
  /** The friend with this public person ID, if the caller and that person are current friends. */
  byPerson(scope: PersonalScopeTx, accountId: string, personId: string): Promise<string | undefined>;
}
