import {
  freezeRecordingCommand,
  recordingCommandFields,
  apiProblem,
  ScopeEndedError,
  type AccountScope,
} from '@knowscroll/client-core';
import { DirectActivateExposureResponseSchema } from '@knowscroll/contracts';
import { parseScrollDocument } from '@knowscroll/client-core';
import type { ClientCapabilities, ExposureDocumentResponse } from '@knowscroll/contracts';
import {
  beatsOfV3,
  SCROLL_DOCUMENT_SCHEMA_VERSION,
  SCROLL_DOCUMENT_V2_SCHEMA_VERSION,
  SCROLL_DOCUMENT_V3_SCHEMA_VERSION,
  SCROLL_SCHEMA,
  type LivePicture,
  type PictureStyleId,
  type Scroll,
  type ScrollDocument,
  type ScrollDocumentV2,
  type ScrollDocumentV3,
} from '@knowscroll/scroll-model';
import { ARTICLE_ONLY, capabilitiesFor, readerFor, type ScrollReaderKind, type ScrollToDraw } from './scroll-readers';

/** The lineage the recorder's observations carry. */
export interface OpenedScroll {
  readonly exposureId: string;
  readonly assetId: string;
  readonly assetRevision: number;
  readonly recordingGeneration?: number;
  readonly recordingSessionId?: string;
  readonly document: ScrollDocument;
  /** Essential blocks the client shows only as fallback text ("this part needs an app update"). */
  readonly degradedEssential: readonly { readonly blockId: string; readonly originalType: string }[];
  /** The style the Scroll's pictures are drawn in, chosen by its topic; the server sends none for a Scroll with no topic. */
  readonly pictureStyle?: PictureStyleId;
  /**
   * The live code programs the server sent for pictures of this Scroll (#895, D-480): only to a client that declared `livePictures`, only in a
   * world whose switch is on. A picture with one is drawn by it in a sandboxed frame, and as always if the frame cannot.
   */
  readonly livePictures?: readonly LivePicture[];
  /** Where the parts of the revisions before this one went (D-523); only for a `scroll-document.v4`. */
  readonly earlierParts?: ExposureDocumentResponse['earlierParts'];
}

/** A v2 Scroll, opened for Folio's essay: the same lineage, a stop-based document. */
export type OpenedScrollV2 = Omit<OpenedScroll, 'document'> & { readonly document: ScrollDocumentV2 };

/** A v3 Scroll, opened for Folio's essay: the same lineage, a document of beats and pictures (#762). */
export type OpenedScrollV3 = Omit<OpenedScroll, 'document'> & { readonly document: ScrollDocumentV3 };

/** What Folio's essay draws: a v2 or a v3 Scroll. */
export type OpenedEssay = Omit<OpenedScroll, 'document'> & { readonly document: ScrollDocumentV2 | ScrollDocumentV3 };

/** A `scroll-document.v4`: paragraphs and the pictures above them. */
export type OpenedStory = Omit<OpenedScroll, 'document'> & { readonly document: Scroll };

/**
 * What `ScrollReaderSurface` draws: every Scroll but a v1 one. One object type with a union document (not a union of the opened
 * kinds), so a Scroll that `readerFor` chose this reader for is assignable to it without being told which version it is.
 */
export type OpenedScrollFolio = Omit<OpenedScroll, 'document'> & {
  readonly document: ScrollDocumentV2 | ScrollDocumentV3 | Scroll;
};

/** Any kind of opened Scroll, for the places that only need what all share (lineage, keep positions). */
export type AnyOpenedScroll = OpenedScroll | OpenedScrollFolio;

/** Whether an opened Scroll is a v2 document: the one kind with stops, calls, a stage and a landmark. */
export function isScrollV2(scroll: AnyOpenedScroll): scroll is OpenedScrollV2 {
  return scroll.document.schemaVersion === SCROLL_DOCUMENT_V2_SCHEMA_VERSION;
}

/** Whether an opened Scroll is a v3 document. */
export function isScrollV3(scroll: AnyOpenedScroll): scroll is OpenedScrollV3 {
  return scroll.document.schemaVersion === SCROLL_DOCUMENT_V3_SCHEMA_VERSION;
}

/** Whether an opened Scroll is an essay: a v2 or a v3 document. */
export function isEssay(scroll: AnyOpenedScroll): scroll is OpenedEssay {
  return isScrollV2(scroll) || isScrollV3(scroll);
}

/** Whether an opened Scroll is a `scroll-document.v4`. */
export function isStory(scroll: AnyOpenedScroll): scroll is OpenedStory {
  return scroll.document.schemaVersion === SCROLL_SCHEMA;
}

/** Whether `ScrollReaderSurface` draws an opened Scroll (v1 keeps the article). */
export function isScrollFolio(scroll: AnyOpenedScroll): scroll is OpenedScrollFolio {
  return isEssay(scroll) || isStory(scroll);
}

/** The ids a position in this Scroll can name: block ids in v1, stop ids in v2, beat ids in v3, paragraph ids in v4. */
export function positionIds(scroll: AnyOpenedScroll): readonly string[] {
  const { document } = scroll;
  switch (document.schemaVersion) {
    case SCROLL_DOCUMENT_V2_SCHEMA_VERSION:
      return document.stops.map((stop) => stop.id);
    case SCROLL_DOCUMENT_V3_SCHEMA_VERSION:
      return beatsOfV3(document).map((beat) => beat.id);
    case SCROLL_DOCUMENT_SCHEMA_VERSION:
      return document.sections.flatMap((section) => section.blocks.map((block) => block.id));
    case SCROLL_SCHEMA:
      return document.paragraphs.map((paragraph) => paragraph.id);
  }
}

/**
 * The place that an address with an anchor names. An address does not say which revision it was written for, and two revisions may use one
 * id for two different things, so the map of earlier places is asked before the ids of now (D-527). `undefined` when nothing in the Scroll
 * is that place any more. A place the server resolved is an id of this revision already and does not come here.
 */
export function placeOfAnchor(scroll: AnyOpenedScroll, anchor: string): string | undefined {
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
  /** Opened, with the reader of those the caller offers that draws it. */
  | ({ readonly status: 'ready' } & ScrollToDraw<AnyOpenedScroll>)
  | { readonly status: 'unavailable' }
  | { readonly status: 'needs_update' }
  | { readonly status: 'offline' }
  | { readonly status: 'error' };

export interface ScrollSessionOptions {
  readonly scope: Pick<AccountScope, 'api' | 'active' | 'recording'>;
  readonly assetId: string;
  /** Mints a UUID per user intent (a command ID); one per step, kept for every retry of that step. */
  readonly newId: () => string;
  /** The readers the caller can draw with (`scroll-readers.ts`); the article alone unless it says otherwise. */
  readonly readers?: readonly ScrollReaderKind[];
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
 * that exposure (negotiated for the readers the caller offers), and `activate` marks the article the active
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
  let loaded:
    | {
        document: AnyOpenedScroll['document'];
        degradedEssential: OpenedScroll['degradedEssential'];
        pictureStyle: OpenedScroll['pictureStyle'];
        livePictures: OpenedScroll['livePictures'];
        earlierParts: OpenedScroll['earlierParts'];
      }
    | undefined;
  const readers = options.readers ?? ARTICLE_ONLY;
  const capabilities: ClientCapabilities = capabilitiesFor(readers);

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
          capabilities,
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
        if (parsed.kind !== 'valid' || readerFor({ document: parsed.document }, readers) === undefined) {
          set({ status: parsed.kind === 'valid' ? 'needs_update' : 'error' });
          return;
        }
        loaded = {
          document: parsed.document,
          degradedEssential: response.degradedEssential,
          pictureStyle: response.pictureStyle,
          livePictures: response.livePictures,
          earlierParts: response.earlierParts,
        };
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
      const lineage = {
        exposureId: opened.exposureId,
        ...(activationBody.recordingGeneration === undefined
          ? {}
          : { recordingGeneration: activationBody.recordingGeneration }),
        recordingSessionId: activationBody.commandId,
        assetId: options.assetId,
        assetRevision: opened.assetRevision,
        degradedEssential: loaded.degradedEssential,
        ...(loaded.pictureStyle === undefined ? {} : { pictureStyle: loaded.pictureStyle }),
        ...(loaded.livePictures === undefined ? {} : { livePictures: loaded.livePictures }),
        ...(loaded.earlierParts === undefined ? {} : { earlierParts: loaded.earlierParts }),
      };
      const drawn = readerFor({ ...lineage, document: loaded.document }, readers);
      set(drawn === undefined ? { status: 'needs_update' } : { status: 'ready', ...drawn });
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
