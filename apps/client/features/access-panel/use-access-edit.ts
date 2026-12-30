import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import type { AccountScope } from '@knowscroll/client-core';
import type {
  AccessEdit,
  AccessHistoryEntry,
  AccessImpact,
  AccessOverview,
  AccessRefusal,
} from '@knowscroll/contracts';
import { newCommandId } from '../../platform/command-id';
import { emptyDraft, rebase, type AccessDraft } from './access-edit';
import { listsKey, overviewQuery, previewQuery, savedKey } from './access-queries';

/** What the admin wants to save: their own changes, or one saved change put back. */
export type Wish =
  | { readonly kind: 'draft'; readonly draft: AccessDraft }
  /** `newer`: the saved changes after it that the admin has loaded, to name the ones that go with it. */
  | { readonly kind: 'put_back'; readonly entry: AccessHistoryEntry; readonly newer: readonly AccessHistoryEntry[] };

/** What the server said about the wish. `counting`: it is being asked, so nothing can be saved yet. */
export type WishAnswer =
  | { readonly status: 'counting' }
  | { readonly status: 'ready'; readonly laterChanges: readonly number[] }
  | { readonly status: 'refused'; readonly refusal: AccessRefusal }
  | { readonly status: 'unanswered' };

interface Editing {
  /** From the first change to Save or Cancel. */
  readonly round: string;
  /** What was saved when the admin began, or when they were last told about somebody else's save. */
  readonly seen: AccessOverview;
  readonly wish: Wish | undefined;
  /** What was saved since, newest first. The admin is told and presses Save again. */
  readonly between: readonly AccessHistoryEntry[];
}

export interface AccessEditing {
  /** What is saved, as this admin has seen it. It stands still while they are choosing. */
  readonly saved: AccessOverview;
  readonly draft: AccessDraft;
  readonly wish: Wish | undefined;
  readonly between: readonly AccessHistoryEntry[];
  readonly impact: AccessImpact;
  readonly answer: WishAnswer;
  readonly saving: boolean;
  /** The last press of Save got no answer. */
  readonly saveFailed: boolean;
  /** Something was saved and nothing was changed since. */
  readonly justSaved: boolean;
  /** The next draft from the one of that moment, so a slow answer cannot undo what was pressed since. */
  readonly change: (next: (draft: AccessDraft, saved: AccessOverview) => AccessDraft) => void;
  readonly putBack: (entry: AccessHistoryEntry, newer: readonly AccessHistoryEntry[]) => void;
  readonly cancel: () => void;
  readonly save: () => void;
  readonly countAgain: () => void;
}

const noImpact: AccessImpact = [];

function editOf(wish: Wish | undefined): AccessEdit | undefined {
  if (wish === undefined) return undefined;
  return wish.kind === 'draft'
    ? { kind: 'changes', changes: [...wish.draft.changes] }
    : { kind: 'put_back', revision: wish.entry.revision };
}

const draftOf = (wish: Wish | undefined): AccessDraft => (wish?.kind === 'draft' ? wish.draft : emptyDraft);

/**
 * The unsaved wish of one admin and its way to the server. Nothing is saved before `save`. The server counts who gains and who
 * loses for every wish; when somebody else saved first it says so, and the wish is laid over what is saved now, with new numbers.
 */
export function useAccessEdit(scope: AccountScope, latest: AccessOverview): AccessEditing {
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState<Editing>();
  const [step, setStep] = useState<'choosing' | 'saving' | 'save_failed' | 'saved'>('choosing');
  const saved = editing?.seen ?? latest;
  const wish = editing?.wish;
  const edit = editOf(wish);
  /** Somebody saved first: reads what is saved now and lays the wish over it. */
  const catchUp = async (between: readonly AccessHistoryEntry[]) => {
    const fresh = await queryClient.fetchQuery(overviewQuery(scope));
    void queryClient.invalidateQueries({ queryKey: listsKey(scope) });
    setEditing((now) => {
      if (now === undefined) return now;
      const next = now.wish?.kind === 'draft' ? rebase(now.seen, fresh, now.wish.draft, between) : undefined;
      return {
        ...now,
        seen: fresh,
        // Two answers can tell of the same save.
        between: [...between.filter(({ revision }) => revision > now.seen.revision), ...now.between],
        wish: next === undefined ? now.wish : next.changes.length === 0 ? undefined : { kind: 'draft', draft: next },
      };
    });
    setStep((now) => (now === 'save_failed' ? 'choosing' : now));
  };
  const preview = useQuery(previewQuery(scope, editing?.round ?? '', saved.revision, edit, catchUp));

  const begin = (now: Editing | undefined): Editing =>
    now ?? { round: newCommandId(), seen: latest, wish: undefined, between: [] };
  const change: AccessEditing['change'] = (next) => {
    // The save on its way is of the draft as it is; what is pressed now would be lost with it.
    if (step === 'saving') return;
    setStep('choosing');
    setEditing((now) => {
      const from = begin(now);
      const draft = next(draftOf(from.wish), from.seen);
      return draft.changes.length === 0 ? undefined : { ...from, wish: { kind: 'draft', draft } };
    });
  };
  const finish = (how: 'choosing' | 'saved') => {
    setEditing(undefined);
    setStep(how);
  };
  const save = async (wanted: AccessEdit) => {
    setStep('saving');
    try {
      const result = await scope.api.operator.access.save({ seenRevision: saved.revision, edit: wanted });
      switch (result.status) {
        case 'saved':
          await queryClient.invalidateQueries({ queryKey: savedKey(scope) });
          finish('saved');
          return;
        case 'stale':
          await catchUp(result.changes);
          break;
        case 'refused':
          await preview.refetch();
      }
      setStep('choosing');
    } catch {
      // The save may have gone through. Asking for the numbers again finds out: the server then answers that it is newer.
      setStep('save_failed');
      void preview.refetch();
    }
  };

  const data = preview.data;
  const answer: WishAnswer = preview.isError
    ? { status: 'unanswered' }
    : data === undefined || preview.isFetching || preview.isPlaceholderData || data.status === 'stale'
      ? { status: 'counting' }
      : data;
  return {
    saved,
    draft: draftOf(wish),
    wish,
    between: editing?.between ?? [],
    impact: wish !== undefined && data?.status === 'ready' ? data.impact : noImpact,
    answer,
    saving: step === 'saving',
    saveFailed: step === 'save_failed',
    justSaved: step === 'saved',
    change,
    putBack: (entry, newer) => {
      setStep('choosing');
      setEditing((now) => ({ ...begin(now), wish: { kind: 'put_back', entry, newer } }));
    },
    cancel: () => finish('choosing'),
    save: () => {
      if (edit !== undefined && answer.status === 'ready' && step !== 'saving') void save(edit);
    },
    countAgain: () => void preview.refetch(),
  };
}
