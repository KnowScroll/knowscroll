import type { AccessPerson, FeatureName } from '@knowscroll/contracts';
import type { PersonalAuthority } from '../../identity/public.js';
import type { ChangedItem } from '../domain/changes.js';
import type { AccessState } from '../domain/state.js';

/** Who saves: an admin on the panel, or somebody with a shell on the server. */
export type Actor =
  { readonly kind: 'admin'; readonly accountId: string } | { readonly kind: 'server'; readonly name: string };

/** One saved change as it is stored. An account is `null` once it was deleted. */
export interface SavedChange {
  readonly revision: number;
  readonly savedAt: Date;
  readonly actor: Actor | { readonly kind: 'admin'; readonly accountId: null };
  readonly putsBack: number | null;
  readonly items: readonly ChangedItem[];
}

/** Reads and writes inside one transaction. */
export interface AccessTransaction {
  state(): Promise<AccessState>;
  /** How many active accounts there are. */
  countPeople(): Promise<number>;
  /** Which of these are active accounts. They stay active until the transaction ends. */
  holdActive(accountIds: readonly string[]): Promise<ReadonlySet<string>>;
  /** Saved changes, newest first: all since a revision, or one page. */
  changes(query: {
    readonly after?: number;
    readonly before?: number;
    readonly limit: number;
  }): Promise<readonly SavedChange[]>;
  /** The saves after `revision` that changed one of the things it changed, or used a group it made, newest first. */
  laterChangesOfSameThings(revision: number): Promise<readonly number[]>;
  /** Stores what a plan changed, adds it to the history, and tells every API process, and whoever waits for `gained`, after commit. */
  save(change: {
    readonly after: AccessState;
    readonly items: readonly ChangedItem[];
    readonly actor: Actor;
    readonly putsBack: number | null;
    /** The features that somebody has now and did not have before. */
    readonly gained: readonly FeatureName[];
    readonly now: Date;
  }): Promise<number>;
}

/** `save`: no other save runs until this one ends. `look`: reads only, and waits for nobody. */
export type InAccessTransaction = <T>(
  purpose: 'look' | 'save',
  work: (tx: AccessTransaction) => Promise<T>,
) => Promise<T>;

/**
 * People as the panel shows them. Their names and addresses belong to Social and Identity; the composition root brings the two
 * together, so that this module imports no feature.
 */
export interface AccessPeople {
  /** An account that is missing or not active is absent. */
  describe(admin: PersonalAuthority, accountIds: readonly string[]): Promise<ReadonlyMap<string, AccessPerson>>;
  /** The active account with exactly this handle or e-mail. */
  find(admin: PersonalAuthority, who: string): Promise<AccessPerson | undefined>;
}
