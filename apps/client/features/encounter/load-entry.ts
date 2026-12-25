import {
  createReelRecorder,
  createScrollRecorder,
  parseScrollDocument,
  ScopeEndedError,
  type AccountScope,
} from '@knowscroll/client-core';
import type { EncounterOffer, ExposureContextResponse } from '@knowscroll/contracts';
import type { AnyOpenedScroll } from '../scroll/scroll-session';
import { readResume, type EncounterEntry } from './encounter-history';

export type OfferActivation = Extract<
  Awaited<ReturnType<AccountScope['api']['experience']['activateExposure']>>,
  { sessionId: string }
>;
/** What the move that opens an entry says about it. */
export interface EntryOrigin {
  /** Opened from Keep: its place comes from there, never from this device's resume record. */
  readonly fromKeep: boolean;
  readonly fromCover?: EncounterEntry['fromCover'];
  /** Only when the offer's original producer and its activation belong to the same recording generation. */
  readonly recording?: { readonly recordingGeneration: number; readonly recordingSessionId: string };
}
interface EntryLoader {
  readonly scope: AccountScope;
  readonly newId: () => string;
  /** False once the session or its account scope has ended. */
  readonly valid: () => boolean;
  /** Read after the context has arrived: a move given up by then leaves an entry that records nothing. */
  readonly origin: () => EntryOrigin;
  readonly contextLoaded: (response: ExposureContextResponse) => void;
}

/** Reads what an activated offer shows (context, then its document or media) and checks that every answer is about it. */
export async function loadEntry(
  { scope, newId, valid, origin, contextLoaded }: EntryLoader,
  offer: EncounterOffer,
  activation: OfferActivation,
): Promise<EncounterEntry> {
  const exposureId = activation.exposureId;
  const response = await scope.api.experience.exposureContext({ exposureId });
  if (!valid()) throw new ScopeEndedError();
  if (
    response.exposureId !== exposureId ||
    response.assetId !== offer.assetId ||
    response.assetRevision !== offer.assetRevision ||
    response.session?.sessionId !== activation.sessionId
  )
    throw new Error('context_lineage');
  contextLoaded(response);
  scope.queryClient.setQueryData(scope.queryKey('encounter', 'context', exposureId), response);
  const { fromKeep, fromCover, recording } = origin();
  const common = {
    offer,
    exposureId,
    sessionId: activation.sessionId,
    context: response,
    position: fromKeep ? undefined : readResume(scope, offer.assetId, offer.assetRevision),
    ...(fromKeep ? { keepOrigin: true } : {}),
    ...(fromCover ? { fromCover } : {}),
    restored: offer.relation.kind === 'return',
    started: false,
    suspended: false,
    disposed: false,
  };
  const exposure = {
    exposureId,
    assetId: offer.assetId,
    assetRevision: offer.assetRevision,
    ...recording,
  };
  if (offer.metadata.kind === 'scroll') {
    const loaded = await scope.api.experience.exposureDocument({ exposureId });
    if (!valid()) throw new ScopeEndedError();
    const parsed = parseScrollDocument(loaded.document);
    if (
      parsed.kind !== 'valid' ||
      loaded.exposureId !== exposureId ||
      loaded.assetId !== offer.assetId ||
      loaded.assetRevision !== offer.assetRevision ||
      parsed.document.assetId !== offer.assetId ||
      parsed.document.revision !== offer.assetRevision
    )
      throw new Error('document_lineage');
    const lineage = {
      ...exposure,
      degradedEssential: loaded.degradedEssential,
      ...(loaded.pictureStyle === undefined ? {} : { pictureStyle: loaded.pictureStyle }),
      ...(loaded.livePictures === undefined ? {} : { livePictures: loaded.livePictures }),
    };
    const scroll: AnyOpenedScroll =
      parsed.schema === 'v2'
        ? { ...lineage, document: parsed.document }
        : parsed.schema === 'v3'
          ? { ...lineage, document: parsed.document }
          : { ...lineage, document: parsed.document };
    return {
      ...common,
      kind: 'scroll',
      scroll,
      recorder: createScrollRecorder({ exposure, scope, newId }),
    };
  }
  const grant = await scope.api.media.grant({ exposureId });
  if (!valid()) throw new ScopeEndedError();
  if (grant.document.assetId !== offer.assetId || grant.document.revision !== offer.assetRevision)
    throw new Error('media_lineage');
  return {
    ...common,
    kind: 'reel',
    document: grant.document,
    mediaGrant: { path: grant.path, expiresAt: grant.expiresAt },
    recorder: createReelRecorder({ exposure, durationMs: grant.document.durationMs, scope, newId }),
  };
}
