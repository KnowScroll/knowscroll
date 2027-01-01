import {
  AccessRefusalSchema,
  FEATURE_NEEDS,
  type AccessEdit,
  type AccessImpact,
  type AccessRefusal,
} from '@knowscroll/contracts';
import type { LogEvent } from '../../../infrastructure/observability/index.js';
import { planChanges, putBack, type Change, type Plan, type Refusal } from '../domain/changes.js';
import { ADMIN, type AccessState } from '../domain/state.js';
import { impactOf } from './sights.js';
import type { Actor, AccessTransaction, InAccessTransaction, SavedChange } from './ports.js';

/** How many changes of others a refused save shows. */
export const SHOWN_CHANGES = 20;

/** Who saves, and for an admin what they were looking at. A command on the server has nothing on a screen. */
export type Saver =
  | { readonly kind: 'admin'; readonly accountId: string; readonly seenRevision: number }
  | { readonly kind: 'server'; readonly name: string };

interface Outcome {
  readonly impact: AccessImpact;
  /** For a put back: the later saves that also changed one of these things, newest first. */
  readonly laterChanges: readonly number[];
}
type NotSaved =
  | { readonly status: 'not_admin' }
  | { readonly status: 'stale'; readonly revision: number; readonly changes: readonly SavedChange[] }
  | { readonly status: 'refused'; readonly refusal: AccessRefusal };
export type Looked = NotSaved | ({ readonly status: 'ready' } & Outcome);
export type Saved = NotSaved | ({ readonly status: 'saved'; readonly revision: number } & Outcome);

type Judged =
  | { readonly kind: 'no'; readonly answer: NotSaved }
  | { readonly kind: 'yes'; readonly plan: Extract<Plan, { kind: 'planned' }>; readonly outcome: Outcome };

export interface SaveAccess {
  look(saver: Saver, edit: AccessEdit): Promise<Looked>;
  save(saver: Saver, edit: AccessEdit): Promise<Saved>;
}

/**
 * Use cases: what a save would do, and the save. Both judge the same way, each inside its own transaction, so the numbers an admin
 * is told are true at that moment. A save waits for the one before it; an admin who has not seen that one is told what changed.
 */
export function makeSaveAccess(deps: {
  readonly inTransaction: InAccessTransaction;
  readonly logEvent: LogEvent;
  readonly now: () => Date;
}): SaveAccess {
  const judge = async (tx: AccessTransaction, saver: Saver, edit: AccessEdit, now: Date): Promise<Judged> => {
    const no = (answer: NotSaved): Judged => ({ kind: 'no', answer });
    const refused = (refusal: AccessRefusal): Judged => no({ status: 'refused', refusal });
    const state = await tx.state();
    if (saver.kind === 'admin') {
      if (state.groups.get(ADMIN)?.members.has(saver.accountId) !== true) return no({ status: 'not_admin' });
      if (state.revision !== saver.seenRevision)
        return no({
          status: 'stale',
          revision: state.revision,
          changes: await tx.changes({ after: saver.seenRevision, limit: SHOWN_CHANGES }),
        });
    }
    const wanted = await wantedChanges(tx, state, edit);
    if (typeof wanted === 'string') return refused({ reason: wanted });
    const plan = planChanges(state, wanted, FEATURE_NEEDS, now);
    if (plan.kind === 'refused') return refused(onTheWire(plan.refusal));
    const impact = impactOf(state, plan.after, await tx.countPeople());
    const laterChanges = edit.kind === 'put_back' ? await tx.laterChangesOfSameThings(edit.revision) : [];
    return { kind: 'yes', plan, outcome: { impact, laterChanges } };
  };

  return {
    look: (saver, edit) =>
      deps.inTransaction('look', async (tx) => {
        const judged = await judge(tx, saver, edit, deps.now());
        return judged.kind === 'no' ? judged.answer : { status: 'ready', ...judged.outcome };
      }),
    async save(saver, edit) {
      const saved = await deps.inTransaction('save', async (tx): Promise<Saved> => {
        const now = deps.now();
        const judged = await judge(tx, saver, edit, now);
        if (judged.kind === 'no') return judged.answer;
        const revision = await tx.save({
          after: judged.plan.after,
          items: judged.plan.items,
          actor: actorOf(saver),
          putsBack: edit.kind === 'put_back' ? edit.revision : null,
          gained: judged.outcome.impact.flatMap(({ feature, gain }) => (gain > 0 ? [feature] : [])),
          now,
        });
        return { status: 'saved', revision, ...judged.outcome };
      });
      deps.logEvent('access.save', {
        outcome: saved.status,
        ...(saved.status === 'refused' ? { reasonCode: saved.refusal.reason } : {}),
        ...(saved.status === 'saved' ? { revision: saved.revision } : {}),
      });
      return saved;
    },
  };
}

const actorOf = (saver: Saver): Actor =>
  saver.kind === 'admin' ? { kind: 'admin', accountId: saver.accountId } : { kind: 'server', name: saver.name };

/** A refusal in the contract's words: the features in it are names the caller sent, or what those need. */
const onTheWire = (refusal: Refusal): AccessRefusal => AccessRefusalSchema.parse(refusal);

async function wantedChanges(
  tx: AccessTransaction,
  state: AccessState,
  edit: AccessEdit,
): Promise<readonly Change[] | 'person_missing' | 'change_missing'> {
  switch (edit.kind) {
    case 'changes': {
      const added = edit.changes.flatMap((change) => (isAdding(change, state) ? [change.accountId] : []));
      const active = await tx.holdActive(added);
      return added.every((accountId) => active.has(accountId)) ? edit.changes : 'person_missing';
    }
    case 'put_back': {
      const [saved] = await tx.changes({ before: edit.revision + 1, limit: 1 });
      if (saved?.revision !== edit.revision) return 'change_missing';
      const changes = putBack(saved.items);
      const active = await tx.holdActive(
        changes.flatMap((change) => (isAdding(change, state) ? [change.accountId] : [])),
      );
      // Somebody whose account is gone or closed since cannot come back into a group; the rest is put back.
      return changes.filter((change) => !isAdding(change, state) || active.has(change.accountId));
    }
  }
}

function isAdding(change: Change, state: AccessState): change is Extract<Change, { thing: 'member' }> {
  return (
    change.thing === 'member' && change.to && state.groups.get(change.groupId)?.members.has(change.accountId) !== true
  );
}
