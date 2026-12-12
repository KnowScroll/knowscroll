import { HARNESS_PROMPT_VERSION } from '../../../../reasoning/public.js';
import type {
  ProductionAuthority,
  ProductionReasoningHarness,
  ProductionScopeTx,
  WithProductionScope,
} from '../../../../reasoning/public.js';
import type { Catalogue, ReadLibraryFinds } from '../../../content/public.js';
import {
  FEED_RULES,
  findTitle,
  noteProblem,
  pickFind,
  routeFeed,
  slotOf,
  type FeedCap,
  type FeedCounts,
  type FindCandidate,
} from '../../domain/residents/feed.js';
import { roomAcceptsPosts } from '../../domain/membership.js';
import type { AllowanceRates } from '../../domain/residents/allowance.js';
import { roleOf } from '../../domain/residents/cast.js';
import { UNPROMPTED_CAPS } from '../../domain/residents/router.js';
import type { FeedRoom, FeedRoomRef, FeedStore, FeedTurn, FindAuthor } from './feed-ports.js';
import { makeSettle } from './feed-settle.js';
import {
  FIND_POLICY_VERSION,
  FIND_ROLE_VERSION,
  findContext,
  findRole,
  findVerdict,
  type FindVerdict,
} from './feed-role.js';

export interface FeedPassPorts {
  /** The topic catalogue: the room's topic meaning. */
  readonly catalogue: Catalogue;
  readonly store: FeedStore;
  readonly readFinds: ReadLibraryFinds;
  /** The model the worker is configured for; recorded on every find. */
  readonly model: string;
  /** The generation of the `rooms` root this process works under. */
  readonly generation: number;
  /** What a human message and a person-hour earn the room's residents (`KS_ROOMS_RESIDENT_TURNS_*`). */
  readonly rates: AllowanceRates;
  /** One ID for the same room, kind and heartbeat slot: a repeated look finds its turn and never pays twice. */
  readonly turnIdFor: (roomId: string, kind: 'feed_find' | 'memory_refresh', slot: string) => string;
  readonly newId: () => string;
  readonly now: () => Date;
}

/** What one look at a room's finds came to. */
export type FindLook =
  /** Nothing to decide, or nobody may post now; nothing was recorded and no model was asked. */
  | { readonly kind: 'dropped'; readonly reason: string }
  /** A cap said no: a quiet ledger row, no call. */
  | { readonly kind: 'refused'; readonly cap: FeedCap }
  | { readonly kind: 'posted'; readonly discussionId: string }
  /** The author had nothing worth posting about the asset. */
  | { readonly kind: 'declined' }
  /** The call came to nothing, or the note failed the checks: nothing is posted. */
  | { readonly kind: 'not_made'; readonly reason: string };

/** The turn a look will make a call for, with what the model reads. */
interface Call {
  readonly turn: FeedTurn;
  readonly room: FeedRoom;
  readonly memory: string | undefined;
}

type Claim =
  | { readonly kind: 'dropped'; readonly reason: string }
  | { readonly kind: 'refused'; readonly cap: FeedCap }
  | { readonly kind: 'call'; readonly call: Call };

/** The one decision of a look: nothing to do, a quiet refusal, or a post by `author`. */
type Verdict =
  | { readonly kind: 'drop'; readonly reason: string }
  | {
      readonly kind: 'refuse';
      readonly cap: FeedCap;
      readonly author: FindAuthor;
      readonly counts: FeedCounts;
    }
  | { readonly kind: 'post'; readonly author: FindAuthor; readonly counts: FeedCounts };

/**
 * One look at one room for something to post (v3 R-8, D-248). Three steps, the model call outside any transaction: (1) the
 * library is read for assets of the room's topic that the room has not seen, and code picks one; in the room scope's
 * transaction, with the room locked, the pure router decides from rows whether anyone may post, and writes the turn's ledger
 * row (allowed, or refused by the cap that said no); (2) one model call, plus at most one repair, writes the note, on a run
 * whose ID is the turn's; (3) one transaction checks the note and who may still post, makes the discussion and its first
 * message and settles the turn, or settles it without a post, and the run is closed.
 *
 * Zero calls: a room nobody listens to, a closed room, a library with nothing new, every resident resting, and every cap that
 * refuses all end before step 2. A refusal posts nothing and shows nothing.
 */
export function makeFeedPass(
  p: FeedPassPorts,
  harness: ProductionReasoningHarness,
  withRoomScope: WithProductionScope,
) {
  const authority: ProductionAuthority = { scopeId: 'rooms', generation: p.generation };
  const caps = { roomPerHour: UNPROMPTED_CAPS.roomPerHour };

  /** Who may post and whether they do, read under the room's lock. */
  async function decide(
    scope: ProductionScopeTx,
    locked: FeedRoom,
    candidate: FindCandidate | undefined,
    now: Date,
  ): Promise<Verdict> {
    const { lastFindAt, counts, afterScene, scopeSpent } = await p.store.feedFacts(scope, locked.roomId, now);
    const decision = routeFeed(
      {
        now,
        room: {
          open: roomAcceptsPosts(locked.status),
          cast: locked.cast.map((member) => member.residentId),
          listeners: locked.listeners,
        },
        presentPeople: locked.present,
        scopeSpent,
        afterScene,
        rates: p.rates,
        candidate,
        lastFindAt,
        counts,
      },
      caps,
    );
    if (decision.kind === 'drop') return decision;
    const author = { kind: 'resident', residentId: decision.residentId } as const;
    return decision.kind === 'refuse'
      ? { kind: 'refuse', cap: decision.cap, author, counts: decision.counts }
      : { kind: 'post', author, counts: decision.counts };
  }

  /** Step 1: decide, under the room lock, and write the ledger row. */
  async function claim(
    scope: ProductionScopeTx,
    room: FeedRoomRef,
    candidate: FindCandidate | undefined,
    turnId: string,
    now: Date,
  ): Promise<Claim> {
    const locked = await p.store.lockRoom(scope, room.roomId, now);
    if (locked === undefined) return { kind: 'dropped', reason: 'room_closed' };
    await p.store.lapseLost(scope, room.roomId, new Date(now.getTime() - FEED_RULES.lapsesAfterMs), now);
    // What the room remembers helps a resident write.
    const memoryOf = async () => (await p.store.memory(scope, room.roomId))?.body ?? undefined;
    const earlier = await p.store.turn(scope, turnId);
    // The same look ran before: finish what it left, or leave what it ended.
    if (earlier !== undefined)
      return earlier.state === 'queued'
        ? { kind: 'call', call: { turn: earlier, room: locked, memory: await memoryOf() } }
        : { kind: 'dropped', reason: 'already_looked' };
    // The room may have seen the asset since the pool read: the lock makes this read exact.
    const fresh =
      candidate !== undefined && !(await p.store.seen(scope, room.roomId, candidate.assetId)) ? candidate : undefined;
    const decision = await decide(scope, locked, fresh, now);
    if (decision.kind === 'drop' || fresh === undefined)
      return { kind: 'dropped', reason: decision.kind === 'drop' ? decision.reason : 'nothing_new' };
    const asset = { assetId: fresh.assetId, assetRevision: fresh.assetRevision };
    const kind = 'feed_find';
    await p.store.insertTurn(scope, {
      turnId,
      roomId: room.roomId,
      kind,
      author: decision.author,
      asset,
      decision: decision.kind === 'refuse' ? { kind: 'refused', cap: decision.cap } : { kind: 'allowed' },
      counts: decision.counts,
      now,
    });
    if (decision.kind === 'refuse') return { kind: 'refused', cap: decision.cap };
    return {
      kind: 'call',
      call: {
        turn: { turnId, kind, author: decision.author, state: 'queued', asset, createdAt: now },
        room: locked,
        memory: await memoryOf(),
      },
    };
  }

  const settle = makeSettle(p.store, harness, withRoomScope, authority, p.now);

  /** Whether the author may still post, read under the room's lock just before the post. Who is here is part of it: see `post`. */
  function stillStands(locked: FeedRoom | undefined, author: FindAuthor): boolean {
    if (locked === undefined || !roomAcceptsPosts(locked.status)) return false;
    return locked.cast.some((member) => member.residentId === author.residentId);
  }

  /** Step 3 for a note: the checks again, the asset again, then the post. */
  async function post(call: Call, asset: FindCandidate, text: string, attemptId: string): Promise<FindLook> {
    const { turn } = call;
    // The model's note passed the answer schema; it is checked again where it is stored.
    if (noteProblem(text) !== undefined) {
      await settle(turn.turnId, { state: 'failed', dispatched: true }, 'failed');
      return { kind: 'not_made', reason: 'invalid_output' };
    }
    // The asset must still be a current, served one: a post that links nothing is not made.
    const [still] = await p.readFinds(call.room.topic, 1, {
      assetId: asset.assetId,
      assetRevision: asset.assetRevision,
    });
    if (still === undefined) {
      await settle(turn.turnId, { state: 'failed', dispatched: true }, 'completed');
      return { kind: 'not_made', reason: 'asset_withdrawn' };
    }
    const discussionId = p.newId();
    const result = await withRoomScope(authority, async (scope) => {
      // The time is read once the room is locked: a wait for the lock must not leave the lease tested against the time it began.
      const locked = await p.store.lockRoom(scope, call.room.roomId, p.now);
      const at = p.now();
      // The turn may have ended while the model was called (a Clear fails the queued turns of its owner's universe).
      const current = await p.store.turn(scope, turn.turnId);
      if (current?.state !== 'queued' || !stillStands(locked, turn.author)) {
        await p.store.settleTurn(scope, turn.turnId, { state: 'failed', at, dispatched: true });
        await harness.closeProductionRun(scope, { runId: turn.turnId, state: 'completed' });
        return 'gone';
      }
      // The last person left while the model worked: the note was paid for and is dropped before anything is written.
      if (locked!.present === 0) {
        await p.store.settleTurn(scope, turn.turnId, {
          state: 'failed',
          at,
          dispatched: true,
          dropped: 'nobody_here_at_post',
        });
        await harness.closeProductionRun(scope, { runId: turn.turnId, state: 'completed' });
        return 'nobody_here';
      }
      await p.store.postFind(scope, {
        turnId: turn.turnId,
        roomId: call.room.roomId,
        discussionId,
        messageId: p.newId(),
        author: turn.author,
        asset: { assetId: still.assetId, assetRevision: still.assetRevision },
        title: findTitle(still.title),
        note: text,
        at,
        provenance: {
          roleVersion: FIND_ROLE_VERSION,
          promptVersion: HARNESS_PROMPT_VERSION,
          model: p.model,
          attemptId,
        },
      });
      await harness.closeProductionRun(scope, { runId: turn.turnId, state: 'completed' });
      return 'posted';
    });
    if (result.kind !== 'entered') return { kind: 'not_made', reason: 'room_changed' };
    if (result.value === 'nobody_here') return { kind: 'dropped', reason: 'nobody_here_at_post' };
    if (result.value === 'gone') return { kind: 'not_made', reason: 'room_changed' };
    return { kind: 'posted', discussionId };
  }

  /** Step 3 for any verdict. */
  async function finish(call: Call, asset: FindCandidate, verdict: FindVerdict): Promise<FindLook> {
    if (verdict.kind === 'find') return post(call, asset, verdict.text, verdict.attemptId);
    if (verdict.kind === 'nothing_to_add') {
      await settle(call.turn.turnId, { state: 'declined', dispatched: true }, 'completed');
      return { kind: 'declined' };
    }
    // The world's day, the room scope's day or the ambient share is spent: residents rest until it is over.
    if (verdict.scopeSpent === true) await withRoomScope(authority, (scope) => p.store.noteScopeSpent(scope, p.now()));
    await settle(call.turn.turnId, { state: 'failed', dispatched: verdict.dispatched }, verdict.end);
    return { kind: 'not_made', reason: 'call_failed' };
  }

  /** The asset of a turn the look resumes, read afresh: a find about something no longer served is not made. */
  async function assetOfTurn(call: Call): Promise<FindCandidate | undefined> {
    const target = call.turn.asset;
    if (target === undefined) return undefined;
    const [found] = await p.readFinds(call.room.topic, 1, target);
    return found;
  }

  /** Step 2: the one model call. */
  async function propose(call: Call, asset: FindCandidate, signal: AbortSignal) {
    const { turn } = call;
    const catalogue = await p.catalogue.current();
    const topic = catalogue.concept(call.room.topic.id);
    return harness.proposeProduction(
      {
        run: {
          id: turn.turnId,
          authority,
          ownerModule: 'rooms',
          purpose: 'feed-find',
          policyVersion: FIND_POLICY_VERSION,
        },
        role: findRole(roleOf(call.room.cast, turn.author.residentId) ?? 'explainer'),
        context: findContext({
          turnId: turn.turnId,
          roomName: call.room.name,
          topicMeaning: topic?.meaning,
          find: asset,
          memory: call.memory,
        }),
        limits: { allowRepair: true },
      },
      signal,
    );
  }

  return async function lookForFind(room: FeedRoomRef, signal: AbortSignal): Promise<FindLook> {
    const now = p.now();
    const turnId = p.turnIdFor(room.roomId, 'feed_find', slotOf(now));
    // Before any transaction: what the library holds for the room's topic, and which of it the room has not seen.
    const candidates = await p.readFinds(room.topic, FEED_RULES.candidatesRead);
    const seen = await p.store.seenAmong(
      room.roomId,
      candidates.map((candidate) => candidate.assetId),
    );
    const candidate = pickFind(candidates, seen);
    const claimed = await withRoomScope(authority, (scope) => claim(scope, room, candidate, turnId, now));
    if (claimed.kind !== 'entered') return { kind: 'dropped', reason: claimed.refusal.kind };
    const outcome = claimed.value;
    if (outcome.kind === 'dropped' || outcome.kind === 'refused') return outcome;
    const asset = await assetOfTurn(outcome.call);
    if (asset === undefined) {
      // Nothing was asked of the provider and no run was opened: the turn is handed back and a later look may try another asset.
      await settle(turnId, { state: 'failed', dispatched: false }, undefined);
      return { kind: 'not_made', reason: 'asset_withdrawn' };
    }
    return finish(outcome.call, asset, findVerdict(await propose(outcome.call, asset, signal)));
  };
}
