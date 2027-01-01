import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import type { AccountScope } from '@knowscroll/client-core';
import type {
  AccessEdit,
  AccessHistoryEntry,
  AccessImpact,
  AccessOverview,
  AccessRefusal,
  FoundAccessPerson,
} from '@knowscroll/contracts';
import { newCommandId } from '../../platform/command-id';
import { emptyDraft, rebase, setMember, viewOf, type AccessDraft, type KnownPerson } from './access-edit';
import { listsKey, overviewQuery, previewQuery, type StaleAnswer } from './access-queries';
import type { PutBack } from './access-words';

/** What the admin wants to save: their own changes, or one saved change put back. */
export type Wish = { readonly kind: 'draft'; readonly draft: AccessDraft } | ({ readonly kind: 'put_back' } & PutBack);

/** What the server said about the wish. `counting`: it is being asked, so nothing can be saved yet. */
export type WishAnswer =
  | { readonly status: 'counting' }
  | { readonly status: 'offline' }
  | { readonly status: 'ready'; readonly laterChanges: readonly number[] }
  | { readonly status: 'refused'; readonly refusal: AccessRefusal }
  | { readonly status: 'unanswered' };

/** `unread`: it was saved, but what is saved now could not be read, so the page still shows what was there before. */
export type Phase = 'choosing' | 'saving' | 'save_failed' | 'saved' | 'unread';

type Step =
  | { readonly at: 'choosing' | 'saving' | 'save_failed' }
  | { readonly at: 'saved'; readonly revision: number; readonly read: 'under_way' | 'done' | 'failed' };

interface Editing {
  /** From the first change to Save or Cancel. */
  readonly round: string;
  /** What was saved when the admin began, or when they were last told about somebody else's save. */
  readonly seen: AccessOverview;
  readonly wish: Wish | undefined;
  /** What was saved since, newest first. The admin is told and presses Save again. */
  readonly between: readonly AccessHistoryEntry[];
}

interface State {
  readonly step: Step;
  readonly editing: Editing | undefined;
  /** The look-up of a person under way. Nothing is saved until it ends, so the person cannot miss the save. */
  readonly looking: string | undefined;
}

const choosing: Step = { at: 'choosing' };
const atRest: State = { step: choosing, editing: undefined, looking: undefined };

export type LookedUp = { readonly status: 'nobody' | 'unanswered' } | ({ readonly status: 'found' } & KnownPerson);

/** What cannot be done at the moment is `undefined`. */
export interface AccessEditing {
  /** What is saved, as this admin has seen it. It stands still while they are choosing. */
  readonly saved: AccessOverview;
  readonly draft: AccessDraft;
  readonly wish: Wish | undefined;
  /** Which edit this is; `undefined` when leaving loses nothing. */
  readonly unsaved: string | undefined;
  readonly between: readonly AccessHistoryEntry[];
  readonly impact: AccessImpact;
  readonly answer: WishAnswer;
  readonly phase: Phase;
  /** The next draft from the one of that moment, so a slow answer cannot undo what was pressed since. */
  readonly change: (next: (draft: AccessDraft, saved: AccessOverview) => AccessDraft) => void;
  /** Looks up one account by its exact handle or e-mail and puts it into the group. */
  readonly add: ((groupId: string, who: string) => Promise<LookedUp>) | undefined;
  readonly putBack: ((put: PutBack) => void) | undefined;
  readonly cancel: (() => void) | undefined;
  readonly save: (() => void) | undefined;
  readonly countAgain: () => void;
  readonly readAgain: () => void;
}

const noImpact: AccessImpact = [];
/** While a look-up waits nobody can be added and nothing saved, so it ends by itself. */
const LOOK_UP_ENDS_AFTER_MS = 10_000;

function editOf(wish: Wish | undefined): AccessEdit | undefined {
  if (wish === undefined) return undefined;
  return wish.kind === 'draft'
    ? { kind: 'changes', changes: [...wish.draft.changes] }
    : { kind: 'put_back', revision: wish.entry.revision };
}

const draftOf = (wish: Wish | undefined): AccessDraft => (wish?.kind === 'draft' ? wish.draft : emptyDraft);

/** After a save the edit stays until the page has read what is saved now, so the switches never jump back. */
function phaseOf({ step }: State, latest: AccessOverview): Phase {
  if (step.at !== 'saved') return step.at;
  if (step.read !== 'under_way' && latest.revision >= step.revision) return 'saved';
  return step.read === 'failed' ? 'unread' : 'saving';
}

/**
 * The unsaved wish of one admin and its way to the server. Nothing is saved before `save`. The server counts who gains and who
 * loses for every wish; when somebody else saved first it says so, and the wish is laid over what is saved now, with new numbers.
 */
export function useAccessEdit(scope: AccountScope, latest: AccessOverview): AccessEditing {
  const queryClient = useQueryClient();
  const [stored, setStored] = useState(atRest);
  const finished = (now: State): State => (phaseOf(now, latest) === 'saved' ? { ...now, editing: undefined } : now);
  /** The save on its way is of the wish as it is: what is changed now would be lost with it. */
  const isLocked = (now: State): boolean => ['saving', 'unread'].includes(phaseOf(now, latest));
  const phase = phaseOf(stored, latest);
  const state = finished(stored);
  const update = (next: (now: State) => State) => setStored((now) => next(finished(now)));

  const { editing, looking } = state;
  const saved = editing?.seen ?? latest;
  const wish = editing?.wish;
  const edit = editOf(wish);
  const locked = isLocked(stored);

  const overviewKey = overviewQuery(scope).queryKey;
  /** What is saved now, if it could be read. A read that began before that revision is not taken for it. */
  const readSaved = async (revision: number): Promise<AccessOverview | undefined> => {
    await queryClient.refetchQueries({ queryKey: overviewKey });
    const read = queryClient.getQueryData(overviewKey);
    return read !== undefined && read.revision >= revision ? read : undefined;
  };
  /** Somebody saved first: reads what is saved now and lays the wish over it. */
  const catchUp = async ({ revision, changes }: StaleAnswer, asked: 'before_save' | 'at_save') => {
    const fresh = await readSaved(revision);
    if (fresh === undefined) throw new Error('what is saved now could not be read');
    // Saved after the answer and before the read: it is in what was read, so it is told as well.
    const since =
      fresh.revision === revision
        ? []
        : (
            await scope.api.operator.access.history({
              before: fresh.revision + 1,
              limit: Math.min(fresh.revision - revision, 50),
            })
          ).entries;
    const missed = [...since, ...changes];
    void queryClient.invalidateQueries({ queryKey: listsKey(scope) });
    update((now) => {
      if (now.editing === undefined || (asked === 'before_save' && isLocked(now))) return now;
      const { editing: was } = now;
      const next = was.wish?.kind === 'draft' ? rebase(was.seen, fresh, was.wish.draft, missed) : undefined;
      return {
        ...now,
        step: choosing,
        editing: {
          ...was,
          seen: fresh,
          // Two answers can tell of the same save.
          between: [...missed.filter(({ revision: one }) => one > was.seen.revision), ...was.between],
          wish: next === undefined ? was.wish : next.changes.length === 0 ? undefined : { kind: 'draft', draft: next },
        },
      };
    });
  };
  const preview = useQuery({
    ...previewQuery(scope, editing?.round ?? '', saved.revision, edit, (answer) => catchUp(answer, 'before_save')),
    enabled: edit !== undefined && !locked,
  });

  const begin = (now: State): Editing =>
    now.editing ?? { round: newCommandId(), seen: latest, wish: undefined, between: [] };
  const changed = (now: State, next: Parameters<AccessEditing['change']>[0]): State => {
    if (isLocked(now)) return now;
    const from = begin(now);
    const draft = next(draftOf(from.wish), from.seen);
    return {
      ...now,
      step: choosing,
      editing: draft.changes.length === 0 ? undefined : { ...from, wish: { kind: 'draft', draft } },
    };
  };
  const add = async (groupId: string, who: string): Promise<LookedUp> => {
    const id = newCommandId();
    const ended = (now: State): State => (now.looking === id ? { ...now, looking: undefined } : now);
    update((now) => ({ ...now, looking: id }));
    let found: FoundAccessPerson;
    const request = new AbortController();
    const timer = setTimeout(() => request.abort(), LOOK_UP_ENDS_AFTER_MS);
    try {
      found = await scope.api.operator.access.find({ who }, { signal: request.signal });
    } catch {
      update(ended);
      return { status: 'unanswered' };
    } finally {
      clearTimeout(timer);
    }
    if (found.status === 'nobody') {
      update(ended);
      return found;
    }
    const known: KnownPerson = { person: found.person, savedGroupIds: found.groupIds };
    update((now) =>
      // Cancel ends the look-up too, and the group can be gone by now.
      now.looking === id
        ? changed(ended(now), (draft, of) =>
            viewOf(of, draft).groups.some((group) => group.groupId === groupId)
              ? setMember(draft, known, groupId, true)
              : draft,
          )
        : now,
    );
    return { status: 'found', ...known };
  };

  const readAfterSave = async (revision: number) => {
    update((now) => ({ ...now, step: { at: 'saved', revision, read: 'under_way' } }));
    const [read] = await Promise.all([
      readSaved(revision),
      queryClient.invalidateQueries({ queryKey: listsKey(scope) }),
    ]);
    update((now) => ({ ...now, step: { at: 'saved', revision, read: read === undefined ? 'failed' : 'done' } }));
  };
  const save = async (wanted: AccessEdit) => {
    update((now) => ({ ...now, step: { at: 'saving' } }));
    try {
      const result = await scope.api.operator.access.save({ seenRevision: saved.revision, edit: wanted });
      switch (result.status) {
        case 'saved':
          await readAfterSave(result.revision);
          return;
        case 'stale':
          await catchUp(result, 'at_save');
          return;
        case 'refused':
          // The numbers are asked for again, and that answer says why.
          update((now) => ({ ...now, step: choosing }));
      }
    } catch {
      // The save may have gone through. The numbers are asked for again, which finds out: the server then says that it is newer.
      update((now) => ({ ...now, step: { at: 'save_failed' } }));
    }
  };

  const data = preview.data;
  const answer: WishAnswer = preview.isPaused
    ? { status: 'offline' }
    : preview.isError
      ? { status: 'unanswered' }
      : data === undefined || preview.isFetching || preview.isPlaceholderData || data.status === 'stale'
        ? { status: 'counting' }
        : data;
  const busy = locked || looking !== undefined;
  return {
    saved,
    draft: draftOf(wish),
    wish,
    unsaved: wish === undefined || phase === 'unread' ? undefined : editing?.round,
    between: editing?.between ?? [],
    impact: wish !== undefined && data?.status === 'ready' ? data.impact : noImpact,
    answer,
    phase,
    change: (next) => update((now) => changed(now, next)),
    add: busy ? undefined : add,
    putBack:
      busy || wish?.kind === 'draft'
        ? undefined
        : (put) =>
            update((now) => ({
              ...now,
              step: choosing,
              editing: { ...begin(now), wish: { kind: 'put_back', ...put } },
            })),
    cancel: locked ? undefined : () => update(() => atRest),
    save: busy || edit === undefined || answer.status !== 'ready' ? undefined : () => void save(edit),
    countAgain: () => void preview.refetch(),
    readAgain: () => {
      if (stored.step.at === 'saved') void readAfterSave(stored.step.revision);
    },
  };
}
