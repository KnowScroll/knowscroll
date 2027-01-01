/**
 * Identity's framework-free public surface: who may act on a personal universe, the capabilities
 * a protected transaction carries, and the read ports other code uses to resolve callers. The
 * lock protocol itself is implemented by `infrastructure/postgres` (`withPersonalScope`,
 * `enterSharedRoot`); the read ports are implemented by `adapters/` and bound by the apps'
 * composition roots through `adapters/nest-providers.ts`.
 */

/** Who is acting. Workers act as `system` on behalf of a universe; they never borrow a caller. */
export type Actor =
  { readonly kind: 'account'; readonly accountId: string } | { readonly kind: 'system'; readonly purpose: string };

/**
 * The authority a personal mutation claims. `withPersonalScope` rechecks every field against the
 * locked universe row after waiting for the lock; nothing here is trusted on its own.
 */
export interface PersonalAuthority {
  readonly universeId: string;
  readonly privacyEpoch: number;
  readonly actor: Actor;
}

declare const personalScopeBrand: unique symbol;
declare const sharedScopeBrand: unique symbol;

/**
 * The capability of one open, locked personal transaction. Only `withPersonalScope` creates it,
 * and it stops working when that transaction ends. Personal-write ports require it. The brand is
 * a compile-time aid; the row lock and the runtime rechecks establish authority. Its `authority`
 * is a frozen copy: nothing can change which universe a scope writes to.
 */
export interface PersonalScopeTx {
  readonly [personalScopeBrand]: true;
  readonly authority: PersonalAuthority;
  /** The universe revision observed under the lock, before this transaction's changes. */
  readonly revisionAtEntry: number;
}

/**
 * Where a read runs: inside the caller's open personal scope (on that scope's own transaction), or on
 * the pool when the caller holds no connection. A check made while a transaction is open must pass
 * `{ scope }`: reading on the pool there takes a second connection, and with the pool as small as it
 * is, enough concurrent callers would each hold one and wait for another.
 */
export type ReadOn = { readonly scope: PersonalScopeTx } | { readonly pool: true };

/**
 * The capability of one shared root (conversation, room, exploration) locked *after* the actor's
 * personal root, inside the same transaction (blueprint §19 lock order: personal root → this
 * universe's rows → at most one shared root → its subordinate rows). Only `enterSharedRoot` creates
 * it, at most once per personal scope.
 */
export interface SharedScopeTx {
  readonly [sharedScopeBrand]: true;
  readonly personal: PersonalScopeTx;
  readonly root: { readonly kind: string; readonly id: string };
}

/** Why a personal scope could not be entered. */
export type ScopeRefusal =
  | { readonly kind: 'universe_missing' }
  | { readonly kind: 'universe_suspended' }
  | { readonly kind: 'account_mismatch' }
  | { readonly kind: 'epoch_changed'; readonly currentEpoch: number };

export type ScopeOutcome<T> =
  { readonly kind: 'entered'; readonly value: T } | { readonly kind: 'refused'; readonly refusal: ScopeRefusal };

/**
 * Runs `work` inside one transaction holding the personal root lock (`FOR NO KEY UPDATE` on
 * `identity.universes`), after rechecking status, epoch and actor. Lock order: personal root
 * first, then this universe's rows, then at most one shared root (`enterSharedRoot`); never
 * another person's root inside `work`.
 */
export type WithPersonalScope = <T>(
  authority: PersonalAuthority,
  work: (scope: PersonalScopeTx) => Promise<T>,
) => Promise<ScopeOutcome<T>>;

declare const dryRunScopeBrand: unique symbol;

/**
 * A `WithPersonalScope` whose transaction is READ ONLY and always rolls back (D-411). Only
 * `makeWithDryRunPersonalScope` returns one (the one place that casts to it), so a function that takes this type is
 * never handed an ordinary scope that can commit a write.
 */
export type WithDryRunPersonalScope = WithPersonalScope & { readonly [dryRunScopeBrand]: true };

/**
 * Runs `work` in the personal scope of `universeId` at its current privacy epoch, for a shell operator who names only the
 * universe (D-411). The scope refuses a wrong epoch and says which one is current, so the first try claims epoch 1 and the
 * second the epoch it was told. `work` runs at most once: a refusal runs nothing. The actor is a system purpose, so no account
 * is named or checked. It accepts only a {@link WithDryRunPersonalScope}: naming a universe without an epoch is for read-only
 * looks, never for a write.
 *
 * Authority: the same root lock and rechecks as any personal scope. A universe that is missing or suspended is refused as
 * `withScope` refuses it.
 */
export async function withScopeAtCurrentEpoch<T>(
  withScope: WithDryRunPersonalScope,
  universeId: string,
  purpose: string,
  work: (scope: PersonalScopeTx) => Promise<T>,
): Promise<ScopeOutcome<T>> {
  const authority = (privacyEpoch: number): PersonalAuthority => ({
    universeId,
    privacyEpoch,
    actor: { kind: 'system', purpose },
  });
  const first = await withScope(authority(1), work);
  if (first.kind === 'refused' && first.refusal.kind === 'epoch_changed')
    return withScope(authority(first.refusal.currentEpoch), work);
  return first;
}

declare const rootResolutionBrand: unique symbol;

/**
 * The capability of a transaction that has not locked a personal root yet: the first phase of
 * `WithResolvedPersonalScope`. Only identity's adapters use it, to take the locks that come
 * before the personal root in identity's lock order (address, then sign-in link) and to create
 * an account with its universe root. Unusable once its transaction ended.
 */
export interface RootResolutionTx {
  readonly [rootResolutionBrand]: true;
}

/** What the first phase decided: enter the personal scope of `authority`, or stop with `result`. */
export type RootResolution<C, R> =
  | { readonly kind: 'enter'; readonly authority: PersonalAuthority; readonly context: C }
  | { readonly kind: 'stop'; readonly result: R };

export type ResolvedScopeOutcome<T, R> =
  | { readonly kind: 'entered'; readonly value: T }
  | { readonly kind: 'stopped'; readonly result: R }
  | { readonly kind: 'refused'; readonly refusal: ScopeRefusal };

/**
 * What the second phase decided: commit its value, or roll everything back (the resolution's
 * writes too) and answer `stopped` with `result`. A refusal inside the scope therefore writes
 * nothing: a refused redemption never consumes its link (review m1).
 */
export type ScopeWork<T, R> =
  { readonly kind: 'commit'; readonly value: T } | { readonly kind: 'rollback'; readonly result: R };

/**
 * `withPersonalScope` for commands that find or create the personal root themselves (sign-in:
 * the universe is known only after the sign-in link is read, and created on first sign-in).
 * Runs in one transaction: `resolve` (with the bounded lock timeout already set) takes identity's
 * earlier locks, may create the account and its universe, and names the universe to enter; the
 * root is then locked and rechecked exactly as `withPersonalScope` does, and `work` runs with the
 * scope. A `stop`, a refusal, a `rollback` from `work` or an exception rolls back everything
 * `resolve` wrote; nothing commits unless `work` answers `commit`.
 */
export type WithResolvedPersonalScope = <C, R, T>(
  resolve: (tx: RootResolutionTx) => Promise<RootResolution<C, R>>,
  work: (scope: PersonalScopeTx, context: C) => Promise<ScopeWork<T, R>>,
) => Promise<ResolvedScopeOutcome<T, R>>;

/**
 * Port: does `authority` still hold right now? The same checks as `withPersonalScope`, read
 * without a lock and without writing (implemented by `infrastructure/postgres`). For decisions
 * that change nothing; whatever writes later rechecks under the lock.
 */
export type AuthorityHolds = (authority: PersonalAuthority) => Promise<boolean>;

/** An account with its personal universe, as authentication resolves a caller. */
export interface AccountUniverse {
  readonly accountId: string;
  readonly accountStatus: string;
  readonly universeId: string;
  readonly universeStatus: string;
  readonly privacyEpoch: number;
}

/**
 * Port: read an account and its universe (no lock). The result is a claim that
 * `withPersonalScope` rechecks under the lock. `undefined` when either is missing.
 */
export type ReadAccountUniverse = (accountId: string) => Promise<AccountUniverse | undefined>;

/**
 * Port: the normalised address of an active account, for deciding what that person may see (never
 * for display, mail or logs). `undefined` when the account is missing or not active.
 */
export type ReadAccountAddress = (accountId: string) => Promise<string | undefined>;

/**
 * Port: the active account that signs in with exactly this address, for an admin who adds somebody to a group (D-522). What was
 * typed is normalised here; `undefined` also when it is no address. Never offered to people who are not admins.
 */
export type FindAccountByAddress = (typed: string) => Promise<string | undefined>;

/**
 * Port: the addresses of these active accounts, masked (`m•••@example.com`), so that an admin can tell people without a profile
 * apart (D-522). An account that is missing or not active is absent.
 */
export type ReadMaskedAddresses = (accountIds: readonly string[]) => Promise<ReadonlyMap<string, string>>;

/** Current access of an account to one of its universes, read without a lock. */
export interface UniverseAccess {
  readonly revision: number;
  readonly privacyEpoch: number;
  /** Universe and account both active. */
  readonly active: boolean;
}

/** Port: does `accountId` own `universeId`, and is it usable? `undefined` when not owned. */
export type ReadUniverseAccess = (accountId: string, universeId: string) => Promise<UniverseAccess | undefined>;

/** Injection tokens of identity's read ports (bound by the composition roots). */
export const READ_ACCOUNT_UNIVERSE = Symbol('identity.readAccountUniverse');
export const READ_ACCOUNT_ADDRESS = Symbol('identity.readAccountAddress');
export const FIND_ACCOUNT_BY_ADDRESS = Symbol('identity.findAccountByAddress');
export const READ_MASKED_ADDRESSES = Symbol('identity.readMaskedAddresses');
export const READ_UNIVERSE_ACCESS = Symbol('identity.readUniverseAccess');

// ── Sign-in and sessions (S1.3, D-022) ──────────────────────────────────────────────────────
// The use cases are implemented in `application/` and built by `adapters/nest-providers.ts`.

export { deviceLabelOf } from './domain/device-label.js';
export {
  OPERATOR_WORLDS,
  SESSION_TTL_DAYS,
  SIGN_IN_LINK_TTL_MINUTES,
  operatorAddressMatcher,
} from './domain/policy.js';
export { SweepSignInRecordsPayloadSchema, sweepSignInRecordsQueue, type SweepSignInRecordsPayload } from './events.js';

/** Which client a session belongs to: a web cookie or a native bearer token. */
export type SessionClient = 'web' | 'native';

/** A valid session with the authority it carries now: account, universe and current epoch. */
export interface ActiveSession {
  readonly sessionId: string;
  readonly accountId: string;
  /** The account's own address, for showing back to its owner (never logged). */
  readonly address: string;
  readonly universeId: string;
  readonly privacyEpoch: number;
  readonly client: SessionClient;
  readonly expiresAt: Date;
}

/**
 * What one sign-in mail delivery achieved. `failed` carries a fixed reason and, when a response
 * was received, its HTTP status; never the address, link, token, key or a provider body.
 */
export type MailDelivery =
  | { readonly kind: 'sent' }
  | {
      readonly kind: 'failed';
      readonly reason: 'http_error' | 'timeout' | 'network_error' | 'malformed_response' | 'refused_in_transaction';
      readonly status?: number;
    };

/** The budget a refused sign-in request ran into (review M2). */
export type SignInBudget = 'address' | 'domain' | 'world';

export type RequestSignInResult =
  | {
      readonly kind: 'requested';
      /**
       * The mail delivery, already started after the link committed. It never rejects, and its
       * outcome is logged once; callers do not wait for it, so a slow or failing provider never
       * changes or delays the answer (no address oracle, D-007).
       */
      readonly delivery: Promise<MailDelivery>;
    }
  /**
   * `invalid_address`: outside the accepted grammar. `binding_not_enabled`: a native challenge
   * while native sign-in binding is off on this world (re-review N1).
   */
  | { readonly kind: 'refused'; readonly reason: 'invalid_address' | 'binding_not_enabled' }
  | { readonly kind: 'rate_limited'; readonly budget: SignInBudget; readonly retryAfterSeconds: number };

/** Use case: mail a single-use sign-in link (`application/request-sign-in.ts`). */
export type RequestSignIn = (input: {
  readonly email: string;
  /** Native only: base64url SHA-256 of the app's verifier (PKCE-style binding, review m10). */
  readonly codeChallenge?: string;
}) => Promise<RequestSignInResult>;

/**
 * Use case: which address a link signs into, without consuming it (review m8, re-review N6): the
 * full address for a web link, the masked one for a native link and only with its verifier.
 */
export type PeekSignInLink = (request: {
  readonly token: string;
  readonly client: SessionClient;
  readonly codeVerifier?: string;
}) => Promise<{ readonly kind: 'usable'; readonly email: string } | { readonly kind: 'link_invalid' }>;

export interface RedeemSignInCommand {
  /** The link token as presented (its shape is checked by the wire contract). */
  readonly token: string;
  /** Minted by the client once per redemption and reused on its retries. */
  readonly commandId: string;
  readonly client: SessionClient;
  /** Native: the verifier whose challenge the link was requested with (review m10). */
  readonly codeVerifier?: string;
  /** Coarse device label for the session this redemption issues (`deviceLabelOf`). */
  readonly deviceLabel?: string;
}

export type RedeemRefusal =
  /**
   * Unknown, expired, redeemed by another command, bound to another device (PKCE), an operator
   * link where operator sign-in is off or for an address outside the pattern, or a replay whose
   * session has ended: one answer for each (A02).
   */
  | 'link_invalid'
  /** The account or its universe is suspended or missing. */
  | 'account_unavailable'
  | 'command_key_reused'
  | 'outcome_from_newer_release';

export type RedeemSignInResult =
  | {
      readonly kind: 'signed_in';
      readonly outcome: { readonly accountId: string; readonly universeId: string; readonly accountCreated: boolean };
      readonly privacyEpoch: number;
      readonly session: { readonly id: string; readonly token: string; readonly expiresAt: Date };
      readonly replayed: boolean;
      readonly origin: 'email' | 'operator';
      /** The link's address, for showing back to the person it belongs to (never logged). */
      readonly address: string;
    }
  | { readonly kind: 'refused'; readonly reason: RedeemRefusal };

/** Use case: exchange a sign-in link for a session (`application/redeem-sign-in.ts`). */
export type RedeemSignIn = (command: RedeemSignInCommand) => Promise<RedeemSignInResult>;

export type IssueOperatorSignInResult =
  | {
      readonly kind: 'issued';
      readonly outcome: { readonly accountId: string; readonly universeId: string; readonly accountCreated: boolean };
      /** The one-time link to print. Never logged or stored (only its hash is). */
      readonly link: string;
    }
  | {
      readonly kind: 'refused';
      /**
       * `address_not_allowed`: the address does not match the world's operator pattern;
       * `not_disposable`: its account proved the address by a mailed link.
       */
      readonly reason: 'invalid_address' | 'address_not_allowed' | 'not_disposable' | 'account_unavailable';
    };

/** Use case: mint an operator sign-in link for a disposable test account (`application/issue-operator-sign-in.ts`). */
export type IssueOperatorSignIn = (input: { readonly email: string }) => Promise<IssueOperatorSignInResult>;

/** Use case: the authority behind a presented session token, re-read now (`application/sessions.ts`). */
export type ResolveSession = (token: string) => Promise<ActiveSession | undefined>;

/** Use case: whether a session that authenticated a socket still holds. */
export type SessionValid = (session: { readonly sessionId: string; readonly accountId: string }) => Promise<boolean>;

/**
 * Use case: which of these sessions still hold now, asked in one read for the many sockets of a room. The answer maps
 * each one that holds to its account; a session that is missing from it does not hold.
 */
export type ReadLiveSessions = (sessionIds: readonly string[]) => Promise<ReadonlyMap<string, string>>;

/** Why sessions end: the person signed out (here or everywhere), or another sign-in replaced it. */
export type SessionEndReason = 'signed_out' | 'signed_out_everywhere' | 'replaced';

/** Use case: end this session, or every session of the account; drops the account's sockets. */
export type SignOut = (request: {
  readonly sessionId: string;
  readonly accountId: string;
  readonly everywhere: boolean;
  /** Defaults to signed out; an account switch on a device ends the old session as replaced. */
  readonly reason?: 'replaced';
}) => Promise<{ readonly revoked: number }>;

/** Use case: delete sign-in records and export files past their retention (the scheduled sweep, review m12). */
export type SweepSignInRecords = () => Promise<{
  readonly links: number;
  readonly sessions: number;
  /** Exports that expired, timed out or aged out. */
  readonly exports: number;
}>;

/** Injection tokens of identity's sign-in use cases (bound by the composition roots). */
export const REQUEST_SIGN_IN = Symbol('identity.requestSignIn');
export const PEEK_SIGN_IN_LINK = Symbol('identity.peekSignInLink');
export const REDEEM_SIGN_IN = Symbol('identity.redeemSignIn');
export const RESOLVE_SESSION = Symbol('identity.resolveSession');
export const SESSION_VALID = Symbol('identity.sessionValid');
export const READ_LIVE_SESSIONS = Symbol('identity.readLiveSessions');
export const SIGN_OUT = Symbol('identity.signOut');
export const SWEEP_SIGN_IN_RECORDS = Symbol('identity.sweepSignInRecords');

/** Current owning account status inside an already locked personal root, including for system
 * workers. Identity status mutations lock owning roots first. This observes account suspension,
 * not session/device sign-out; epoch/universe fencing remains with withPersonalScope.
 */
export type CheckPersonalOwnerActive = (scope: PersonalScopeTx) => Promise<boolean>;
export const CHECK_PERSONAL_OWNER_ACTIVE = Symbol('identity.checkPersonalOwnerActive');

/**
 * Whether the account behind an already locked personal root is a disposable test account: one whose sign-in address matches the world's
 * operator pattern and was never proved by a mailed link (`identity.email_addresses.disposable`). Shared supply is never fed by one: what a
 * test account reads must not become a signal for the library (#674, D-414). Reads only, adds no lock; a system actor's universe is judged
 * by its account like any other.
 */
export type CheckPersonalAccountDisposable = (scope: PersonalScopeTx) => Promise<boolean>;
export const CHECK_PERSONAL_ACCOUNT_DISPOSABLE = Symbol('identity.checkPersonalAccountDisposable');

/**
 * The addresses of disposable accounts whose local part starts with `localPrefix` and whose domain is `domain`, oldest
 * first, at most `limit`. For the canary's cleanup of its own test accounts: it asks for `canary-` addresses of the
 * operator pattern's domain, and the caller checks each against the exact shape it made. No lock; a read of
 * addresses only, never an account, session or universe.
 */
export type ListDisposableAddresses = (query: {
  readonly localPrefix: string;
  readonly domain: string;
  readonly limit: number;
}) => Promise<readonly string[]>;

/** Current Identity authority, valid only while its account fence transaction stays open.
 * Never use a saved snapshot as a reusable authorization capability.
 */
export interface AccountAccess {
  readonly accountId: string;
  readonly universeId: string;
  readonly privacyEpoch: number;
}
export type AccountAccessResult =
  { readonly kind: 'active'; readonly owner: AccountAccess } | { readonly kind: 'unavailable' };

/** Own root -> sorted exact-two account SHARE locks -> separate fresh authority read.
 * No peer root lock. Caller checks prepared epochs and shared membership before any effect/replay.
 */
export type FenceAccountPair = (
  scope: PersonalScopeTx,
  peerAccountId: string,
) => Promise<
  | { readonly kind: 'active'; readonly owner: AccountAccess; readonly peer: AccountAccess }
  | { readonly kind: 'unavailable' }
>;
/** Own root -> own account UPDATE. Must precede domain rows; never upgrade a pair gate. */
export type FenceOwnAccount = (scope: PersonalScopeTx) => Promise<AccountAccessResult>;
export type AccountInvalidationMode = 'advance_epoch' | 'suspend';
export type AccountInvalidation =
  | { readonly kind: 'invalidated'; readonly privacyEpoch: number; readonly revision: number }
  | { readonly kind: 'unavailable' }
  | { readonly kind: 'counter_exhausted' };
/** Internal authority barrier only: does not erase data or expose an HTTP privacy operation.
 * Suspension also advances epoch; reactivation must retain that newer epoch.
 */
export type InvalidateOwnAccountAccess = (
  authority: PersonalAuthority,
  mode: AccountInvalidationMode,
) => Promise<ScopeOutcome<AccountInvalidation>>;
export const FENCE_ACCOUNT_PAIR = Symbol('identity.fenceAccountPair');
export const FENCE_OWN_ACCOUNT = Symbol('identity.fenceOwnAccount');
export const INVALIDATE_OWN_ACCOUNT_ACCESS = Symbol('identity.invalidateOwnAccountAccess');

// Clear is an opt-in lifecycle. These capabilities never grant ordinary exploration authority.
declare const privacyScopeBrand: unique symbol;
declare const clearCoreBrand: unique symbol;
declare const clearAccountingBrand: unique symbol;
export interface PrivacyAuthority {
  readonly accountId: string;
  readonly universeId: string;
  readonly privacyEpoch: number;
}
export interface PrivacyScopeTx {
  readonly [privacyScopeBrand]: true;
  readonly authority: PrivacyAuthority;
  readonly revisionAtEntry: number;
  readonly barrierId: string | null;
}
export interface ClearBinding {
  readonly operationId: string;
  readonly accountId: string;
  readonly universeId: string;
  readonly commandId: string;
  readonly fromEpoch: number;
  readonly toEpoch: number;
}
export interface ClearCoreTx {
  readonly [clearCoreBrand]: true;
  readonly binding: ClearBinding;
}
export interface ClearAccountingTx {
  readonly [clearAccountingBrand]: true;
  readonly binding: ClearBinding;
  readonly liabilities: readonly ClearLiability[];
  readonly completed: boolean;
  readonly cleanupDueAt: string | null;
}
export interface ClearLiability {
  readonly attemptId: string;
  readonly runId: string;
  readonly roleId: string;
  readonly roleVersion: string;
  readonly provider: string;
  readonly model: string;
  readonly budgetWindow: string;
  readonly reservedTokens: number;
}
export type WithPrivacyScope = <T>(
  authority: PrivacyAuthority,
  work: (scope: PrivacyScopeTx) => Promise<T>,
) => Promise<ScopeOutcome<T>>;
export type WithClearMaintenance = <T>(
  accountId: string,
  commandId: string,
  work: (scope: ClearCoreTx | ClearAccountingTx) => Promise<T>,
) => Promise<T | undefined>;
export { ClearExplorationJobSchema, clearExplorationQueue, type ClearExplorationJob } from './events.js';

export { ClearRecoveryJobSchema, recoverClearOperationsQueue, type ClearRecoveryJob } from './events.js';

// Recording is separate from privacy epoch and ordinary command authority. Prerequisite only.
import type { RecordingPolicyAcceptance, RecordingPolicyRead } from '@knowscroll/contracts';
export type RecordingPolicyResult<T> =
  | { readonly kind: 'ok'; readonly value: T }
  | {
      readonly kind: 'refused';
      readonly code:
        | 'invalid_input'
        | 'unavailable'
        | 'stale_policy'
        | 'command_key_reused'
        | 'generation_exhausted'
        | 'revision_exhausted';
    }
  | { readonly kind: 'scope_refused'; readonly refusal: ScopeRefusal };
export interface RecordingPolicyUseCases {
  set(authority: PersonalAuthority, input: unknown): Promise<RecordingPolicyResult<RecordingPolicyAcceptance>>;
  read(authority: PersonalAuthority, input: unknown): Promise<RecordingPolicyResult<RecordingPolicyRead>>;
}
declare const recordingScopeBrand: unique symbol;
export interface RecordingScopeTx {
  readonly [recordingScopeBrand]: true;
  readonly personal: PersonalScopeTx;
  /** The original generation, checked on/current under the already-held root. Never relabel old work. */
  readonly generation: number;
}
export type FencePersonalRecording = (
  scope: PersonalScopeTx,
  originalGeneration: number | undefined,
) => Promise<
  | { readonly kind: 'recording'; readonly scope: RecordingScopeTx }
  | { readonly kind: 'paused' | 'stale'; readonly currentGeneration: number }
  | { readonly kind: 'generation_required' | 'unavailable' }
>;
/**
 * Where the person's recording is right now, for work that will run later under the generation it started at. `recording` names
 * the generation; `paused` means no run may start. It authorises nothing by itself: the run's own fence (`FencePersonalRecording`)
 * still holds the root and checks the generation again at every private read and write.
 */
export type ReadPersonalRecordingNow = (
  scope: PersonalScopeTx,
) => Promise<{ readonly kind: 'recording'; readonly generation: number } | { readonly kind: 'paused' | 'unavailable' }>;
export const RECORDING_POLICY_USE_CASES = Symbol('identity.recordingPolicy');
export const FENCE_PERSONAL_RECORDING = Symbol('identity.fencePersonalRecording');

/**
 * Recording lifecycle of the root, read only under the caller's genuine recording capability.
 * `fresh` means the root elected the lifecycle (at birth or at a verified Clear) and holds its
 * witness for the current epoch. This is metadata, not another account gate or a reusable
 * authority token.
 */
export type RecordingLifecycle =
  | { readonly kind: 'fresh'; readonly protocolVersion: 1 }
  | { readonly kind: 'legacy_unknown' }
  | { readonly kind: 'not_ready' }
  | { readonly kind: 'unavailable' };
export type ReadRecordingLifecycle = (scope: RecordingScopeTx) => Promise<RecordingLifecycle>;
export const READ_RECORDING_LIFECYCLE = Symbol('identity.readRecordingLifecycle');

// ── Sessions, export and account deletion (#246, D-043) ─────────────────────────────────────

/** One live session as its owner sees it. No token, hash or address. */
export interface SessionSummary {
  readonly id: string;
  readonly client: SessionClient;
  /** Coarse and never empty: "Chrome on macOS", "KnowScroll on Android". */
  readonly deviceLabel: string;
  readonly signedInAt: Date;
  readonly lastUsedAt: Date;
  /** The session that made this request. */
  readonly current: boolean;
}

/** Use case: the account's live sessions, newest use first (`application/sessions.ts`). */
export type ListSessions = (caller: {
  readonly accountId: string;
  readonly sessionId: string;
}) => Promise<readonly SessionSummary[]>;

/** Use case: sign one other session out. The presented session is refused (`signOut` ends it). */
export type EndSession = (request: {
  readonly accountId: string;
  readonly currentSessionId: string;
  readonly sessionId: string;
}) => Promise<{ readonly kind: 'ended' } | { readonly kind: 'not_found' } | { readonly kind: 'current_session' }>;

/** Use case: sign out every session of the account except the presented one. */
export type EndOtherSessions = (request: {
  readonly accountId: string;
  readonly currentSessionId: string;
}) => Promise<{ readonly revoked: number }>;

/**
 * Use case: claims the Universe tab's first-open animation for the account (D-114). `claimed` is true
 * for exactly one call in the lifetime of the account, whichever device makes it. Writes the flag on the
 * account row only.
 */
export type ClaimFirstOpen = (caller: { readonly accountId: string }) => Promise<{ readonly claimed: boolean }>;

export const CLAIM_FIRST_OPEN = Symbol('identity.claimFirstOpen');
export const LIST_SESSIONS = Symbol('identity.listSessions');
export const END_SESSION = Symbol('identity.endSession');
export const END_OTHER_SESSIONS = Symbol('identity.endOtherSessions');

declare const accountDeletionBrand: unique symbol;

/**
 * The capability of one open account-deletion transaction: the deleting universe is locked, then
 * its account, then the operation row (after identity's address lock). `personal` is the scope the
 * universe erasers take; it is a system scope on a universe in status `deleting`, which only this
 * entry may open. Gone when the transaction ends.
 */
export interface AccountDeletionTx {
  readonly [accountDeletionBrand]: true;
  readonly operationId: string;
  readonly accountId: string;
  readonly universeId: string;
  readonly personal: PersonalScopeTx;
}

export type RequestAccountDeletionResult =
  | { readonly kind: 'accepted'; readonly receiptId: string; readonly requestedAt: Date }
  | {
      readonly kind: 'refused';
      /**
       * `receipt_in_use`: the receipt id belongs to another request. `epoch_changed`: the scope
       * was stale. `unavailable`: the account is deleting, suspended or gone, or a Clear has not
       * finished (the person tries again shortly).
       */
      readonly reason: 'receipt_in_use' | 'epoch_changed' | 'unavailable';
    };

/**
 * Use case: delete the caller's account. One transaction fences it (status `deleting`, epoch
 * advanced), ends every session and drops its sockets, records the operation and enqueues the
 * erasure job. The data is removed by the worker; this answer only says the request is durable.
 */
export type RequestAccountDeletion = (
  authority: PersonalAuthority,
  request: { readonly receiptId: string },
) => Promise<RequestAccountDeletionResult>;

/** What a signed-out device may learn from its receipt: nothing about the person. */
export type AccountDeletionState = 'in_progress' | 'needs_retry' | 'completed';

export type ReadAccountDeletion = (receiptId: string) => Promise<AccountDeletionState | undefined>;

/** Asks for the same deletion to be worked on again now. A completed one stays completed. */
export type RetryAccountDeletion = (
  receiptId: string,
) => Promise<{ readonly kind: 'queued' } | { readonly kind: 'completed' } | { readonly kind: 'not_found' }>;

export type DataExportState = 'preparing' | 'ready' | 'downloaded' | 'expired' | 'failed';

/** One export receipt (P02 "Export receipts"). */
export interface DataExportSummary {
  readonly id: string;
  readonly state: DataExportState;
  readonly requestedAt: Date;
  /** When a ready export stops being available; null until it is ready. */
  readonly expiresAt: Date | null;
}

export type DataExportRefusal =
  /** The id belongs to another request, or to another person's export. */
  'id_in_use' | 'not_found' | 'not_ready' | 'scope_refused';

/** Use case: ask for an export. Idempotent by id; one in flight at a time (the pending one is returned). */
export type RequestDataExport = (
  authority: PersonalAuthority,
  request: { readonly exportId: string },
) => Promise<
  | { readonly kind: 'accepted'; readonly export: DataExportSummary }
  | { readonly kind: 'refused'; readonly reason: DataExportRefusal }
>;

/** Use case: the caller's recent exports, newest first. Read-only. */
export type ListDataExports = (
  authority: PersonalAuthority,
) => Promise<
  | { readonly kind: 'ok'; readonly exports: readonly DataExportSummary[] }
  | { readonly kind: 'refused'; readonly reason: DataExportRefusal }
>;

/** Use case: a download link for a ready export. The token is shown once and stored only as a hash. */
export type MintDataExportLink = (
  authority: PersonalAuthority,
  request: { readonly exportId: string },
) => Promise<
  | { readonly kind: 'link'; readonly token: string; readonly expiresAt: Date }
  | { readonly kind: 'refused'; readonly reason: DataExportRefusal }
>;

/**
 * Use case: redeem a download link. The link needs no session (a browser follows it) and works
 * once, for sixty seconds: the file is handed over and removed from the store in one transaction.
 */
export type ConsumeDataExportLink = (
  token: string,
) => Promise<{ readonly kind: 'file'; readonly bytes: Uint8Array } | { readonly kind: 'gone' }>;

export const CONSUME_DATA_EXPORT_LINK = Symbol('identity.consumeDataExportLink');

export {
  DeleteAccountJobSchema,
  BuildDataExportJobSchema,
  buildDataExportQueue,
  deleteAccountQueue,
  recoverAccountDeletionsQueue,
  type BuildDataExportJob,
  type DeleteAccountJob,
} from './events.js';
