import { freezeRecordingCommand, recordingCommandFields, type AccountScope } from '@knowscroll/client-core';
import type { ApplyActionRequest } from '@knowscroll/contracts';
import type { EncounterEntry } from './encounter-history';

interface EntryActionsHost {
  readonly scope: AccountScope;
  readonly newId: () => string;
  /** False once the session or its account scope has ended. */
  readonly valid: () => boolean;
  readonly current: () => EncounterEntry | undefined;
  /** A move to another entry is under way. */
  readonly moving: () => boolean;
  readonly publish: (patch: { actionPending?: boolean; actionFailed?: boolean }) => void;
  /** A Save the server confirmed, on the entry still on screen. */
  readonly saved: (entry: EncounterEntry) => void;
  readonly rereadContext: (entry: EncounterEntry) => Promise<void>;
}

/**
 * Like, Hide and Save on an entry: one command at a time, shown at once and rolled back if it fails. A command whose
 * outcome is unknown is kept, and asking again sends exactly the same one.
 */
export function createEntryActions(host: EntryActionsHost) {
  const { scope, newId, valid, current, moving, publish } = host;
  let action: { readonly input: ApplyActionRequest; readonly entry: EncounterEntry } | undefined;
  let actionRunning = false;
  /** The person left while the command was being sent. When it fails, nobody is there to ask for it again. */
  let left = false;

  async function run() {
    const pending = action;
    if (!pending || !valid() || actionRunning) return;
    const { input, entry } = pending;
    actionRunning = true;
    const before = entry.context.actions;
    const optimistic = { ...before };
    if (input.kind === 'like' || input.kind === 'unlike') optimistic.liked = input.kind === 'like';
    if (input.kind === 'hide') optimistic.hidden = true;
    entry.context = { ...entry.context, actions: optimistic };
    publish({ actionPending: true, actionFailed: false });
    try {
      const result = await scope.api.experience.applyAction(input);
      if (!valid()) return;
      if (
        result.commandId !== input.commandId ||
        result.assetId !== input.target.assetId ||
        result.assetRevision !== input.target.assetRevision ||
        result.kind !== input.kind
      )
        throw new Error('action_lineage');
      action = undefined;
      entry.context = {
        ...entry.context,
        actions:
          'saved' in result
            ? { ...before, saved: result.saved }
            : { ...before, liked: result.liked, hidden: result.hidden },
      };
      publish({ actionFailed: false });
      if (input.kind === 'save' && 'saved' in result && result.saved && current() === entry) host.saved(entry);
      // A failed reconciliation cannot roll back a confirmed command or mint a replacement intent.
      await scope.queryClient.invalidateQueries({ queryKey: scope.queryKey('saved') }).catch(() => undefined);
      await host.rereadContext(entry).catch(() => undefined);
    } catch {
      if (!valid()) return;
      entry.context = { ...entry.context, actions: before };
      if (left) action = undefined;
      publish({ actionFailed: !left }); // Unknown outcome retains exactly the same command for retry.
    } finally {
      actionRunning = false;
      left = false;
      if (valid()) publish({ actionPending: false });
    }
  }
  return {
    running: () => actionRunning,
    /** A command is waiting for its outcome; until it has one, the session makes no new move. */
    waiting: () => action !== undefined,
    /** Sends `kind` for the entry, or the command still waiting, unchanged. */
    send(entry: EncounterEntry, kind: ApplyActionRequest['kind']) {
      if (action) {
        void run();
        return;
      }
      actionRunning = true;
      void recordingCommandFields(scope)
        .then((fields) => {
          if (!valid() || current() !== entry || moving()) return;
          action = {
            entry,
            input: freezeRecordingCommand({
              ...fields,
              commandId: newId(),
              kind,
              target: { assetId: entry.offer.assetId, assetRevision: entry.offer.assetRevision },
              exposureId: entry.exposureId,
            }),
          };
        })
        .catch(() => {
          if (valid()) publish({ actionFailed: !left });
        })
        .finally(() => {
          actionRunning = false;
          if (action && valid()) void run();
          else left = false;
        });
    },
    retry() {
      void run();
    },
    /**
     * The person left the page that shows a failure and its retry. A command on its way still goes; what the server made of it is seen when the
     * entry opens again.
     */
    giveUp() {
      if (actionRunning) left = true;
      else action = undefined;
      publish({ actionFailed: false });
    },
    end() {
      action = undefined;
    },
  };
}
