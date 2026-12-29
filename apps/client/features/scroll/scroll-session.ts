import {
  freezeRecordingCommand,
  recordingCommandFields,
  apiProblem,
  ScopeEndedError,
  type AccountScope,
} from '@knowscroll/client-core';
import { DirectActivateExposureResponseSchema } from '@knowscroll/contracts';
import { parseScrollDocument } from '@knowscroll/client-core';
import type { ExposureDocumentResponse } from '@knowscroll/contracts';
import type { Scroll } from '@knowscroll/scroll-model';
import type { ReaderPlace } from '@knowscroll/ui';
import { SCROLL_CAPABILITIES } from './capabilities';

/** A Scroll the server opened for this person: its document, and the lineage the recorder's observations carry. */
export interface OpenedScroll {
  readonly exposureId: string;
  readonly assetId: string;
  readonly assetRevision: number;
  readonly recordingGeneration?: number;
  readonly recordingSessionId?: string;
  readonly document: Scroll;
  /** Where the parts of the revisions before this one went (D-523). */
  readonly earlierParts?: ExposureDocumentResponse['earlierParts'];
}

/** The ids a position in this Scroll can name: those of its paragraphs. */
export function positionIds({ document }: OpenedScroll): readonly string[] {
  return document.paragraphs.map((paragraph) => paragraph.id);
}

/** The paragraph a question is about: the one being read, or on the cover the first. */
export function stopToAsk(scroll: OpenedScroll, place: ReaderPlace | undefined): string | undefined {
  return place?.kind === 'paragraph' ? place.stopId : positionIds(scroll)[0];
}

/**
 * The place that an address with an anchor names. An address does not say which revision it was written for, and two revisions may use one
 * id for two different things, so the map of earlier places is asked before the ids of now (D-527). `undefined` when nothing in the Scroll
 * is that place any more. A place the server resolved is an id of this revision already and does not come here.
 */
export function placeOfAnchor(scroll: OpenedScroll, anchor: string): string | undefined {
  const earlier = scroll.earlierParts?.find(({ partId }) => partId === anchor);
  if (earlier !== undefined) return earlier.paragraphId ?? undefined;
  return positionIds(scroll).includes(anchor) ? anchor : undefined;
}

/**
 * Where opening a Scroll stands. Every state has a screen: loading, unavailable (no such Scroll, or
 * access ended), needs an update (the declared capabilities cannot render it), offline, an error to
 * retry, and ready.
 */
export type ScrollSessionState =
  | { readonly status: 'opening' }
  | { readonly status: 'loading' }
  | { readonly status: 'activating' }
  | { readonly status: 'ready'; readonly scroll: OpenedScroll }
  | { readonly status: 'unavailable' }
  | { readonly status: 'needs_update' }
  | { readonly status: 'offline' }
  | { readonly status: 'error' };

export interface ScrollSessionOptions {
  readonly scope: Pick<AccountScope, 'api' | 'active' | 'recording'>;
  readonly assetId: string;
  /** Mints a UUID per user intent (a command ID); one per step, kept for every retry of that step. */
  readonly newId: () => string;
}

export interface ScrollSession {
  readonly getState: () => ScrollSessionState;
  readonly subscribe: (listener: () => void) => () => void;
  /** Starts (or restarts after a failure) from the first step that has not succeeded. */
  readonly start: () => void;
  readonly dispose: () => void;
}

/** Answers that mean this Scroll is not (or no longer) for this person to open. */
const UNAVAILABLE_PROBLEMS: ReadonlySet<string> = new Set([
  'ASSET_NOT_FOUND',
  'NOT_FOUND',
  'UNIVERSE_UNAVAILABLE',
  'PRIVACY_EPOCH_CHANGED',
]);

/**
 * Opens a Scroll in three steps, each a command or read the API answers durably (blueprint §7):
 * `open` creates the exposure (the lineage root; a command with a receipt), the document is read for
 * that exposure, and `activate` marks the Scroll the active
 * reading surface, after which, and only then, the recorder may start. Each command's ID is minted
 * once and reused when a step is retried, so a retry never opens a second exposure.
 *
 * It never throws into the UI: every failure is a state. A late answer of an ended scope is dropped
 * (`ScopeEndedError`, the scope fences it); `dispose` makes later answers do nothing.
 */
export function createScrollSession(options: ScrollSessionOptions): ScrollSession {
  const listeners = new Set<() => void>();
  let state: ScrollSessionState = { status: 'opening' };
  let disposed = false;
  let running = false;
  let openCommandId: string | undefined;
  let activationBody: { commandId: string; exposureId: string; recordingGeneration?: number } | undefined;
  let opened: { exposureId: string; assetRevision: number } | undefined;
  let loaded: Pick<OpenedScroll, 'document' | 'earlierParts'> | undefined;

  const set = (next: ScrollSessionState): void => {
    if (disposed) return;
    state = next;
    for (const listener of [...listeners]) listener();
  };

  /** A thrown value as the state the person sees. */
  const failure = (error: unknown): ScrollSessionState => {
    const problem = apiProblem(error);
    // No problem document means no answer from the API: the network (offline, refused, timed out).
    if (problem === undefined) return { status: 'offline' };
    if (UNAVAILABLE_PROBLEMS.has(problem.code)) return { status: 'unavailable' };
    // The client's declared capabilities cannot render this document at all.
    if (problem.code === 'UNPROCESSABLE_REQUEST') return { status: 'needs_update' };
    return { status: 'error' };
  };

  async function run(): Promise<void> {
    if (running || disposed) return;
    running = true;
    try {
      if (opened === undefined) {
        set({ status: 'opening' });
        openCommandId ??= options.newId();
        const response = await options.scope.api.experience.openExposure({
          commandId: openCommandId,
          target: { kind: 'scroll', assetId: options.assetId },
          origin: { kind: 'direct' },
          capabilities: SCROLL_CAPABILITIES,
        });
        if (disposed) return;
        // A direct open must return exposure lineage; Composer ready/pending is a different flow.
        if (response.status !== undefined) {
          set({ status: 'error' });
          return;
        }
        opened = { exposureId: response.exposureId, assetRevision: response.assetRevision };
      }
      if (loaded === undefined) {
        set({ status: 'loading' });
        const response = await options.scope.api.experience.exposureDocument({ exposureId: opened.exposureId });
        if (disposed) return;
        // The client path: structure, bounds and cheap checks; the server proved the rest at admission.
        const parsed = parseScrollDocument(response.document);
        if (parsed.kind !== 'valid') {
          set({ status: parsed.kind === 'unsupported' ? 'needs_update' : 'error' });
          return;
        }
        const { earlierParts } = response;
        loaded = { document: parsed.document, ...(earlierParts === undefined ? {} : { earlierParts }) };
      }
      set({ status: 'activating' });
      activationBody ??= freezeRecordingCommand({
        ...(await recordingCommandFields(options.scope)),
        commandId: options.newId(),
        exposureId: opened.exposureId,
      });
      if (disposed || !options.scope.active) return;
      const activated = DirectActivateExposureResponseSchema.parse(
        await options.scope.api.experience.activateExposure(activationBody),
      );
      if (activated.commandId !== activationBody.commandId || activated.exposureId !== activationBody.exposureId)
        throw new Error('activation_lineage');
      const scroll = {
        exposureId: opened.exposureId,
        ...(activationBody.recordingGeneration === undefined
          ? {}
          : { recordingGeneration: activationBody.recordingGeneration }),
        recordingSessionId: activationBody.commandId,
        assetId: options.assetId,
        assetRevision: opened.assetRevision,
        ...loaded,
      };
      set({ status: 'ready', scroll });
    } catch (error) {
      if (error instanceof ScopeEndedError || disposed) return;
      set(failure(error));
    } finally {
      running = false;
    }
  }

  return {
    getState: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    start() {
      void run();
    },
    dispose() {
      disposed = true;
      listeners.clear();
    },
  };
}
