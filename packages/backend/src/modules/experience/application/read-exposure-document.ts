import {
  LIVE_PICTURES_CAPABILITY,
  pictureStyleOfTopics,
  type LivePicture,
  type CannotRenderReason,
  type EarlierParts,
  type PictureStyleId,
  type RenderScrollResult,
} from '../../content/public.js';
import type { PersonalAuthority } from '../../identity/public.js';
import type { ReadExposureDocumentPorts } from './ports.js';

/** The document content negotiated for the client (the consumer document, never provenance). */
type RenderedDocument = Extract<RenderScrollResult, { kind: 'rendition' }>['document'];

export type ReadExposureDocumentResult =
  | {
      readonly kind: 'document';
      readonly exposureId: string;
      readonly assetId: string;
      readonly assetRevision: number;
      readonly document: RenderedDocument;
      readonly degradedEssential: readonly { readonly blockId: string; readonly originalType: string }[];
      /**
       * The style the Scroll's pictures are drawn in, chosen by its primary topic; absent when it has no topic, and
       * for a `scroll-document.v4`, whose pictures carry their own colours. */
      readonly pictureStyle?: PictureStyleId;
      /** Live code programs for pictures of the document; only for a client that declared `livePictures: 1`, in a world with the switch on. */
      readonly livePictures?: readonly LivePicture[];
      /** Where a link or a moment that names a part of an earlier revision leads (D-527). */
      readonly earlierParts?: EarlierParts;
    }
  | {
      readonly kind: 'refused';
      readonly reason: 'exposure_not_found' | 'universe_unavailable' | 'epoch_changed' | 'cannot_render';
      readonly cannotRender?: CannotRenderReason;
    };

/**
 * `readExposureDocument`: the consumer document an exposure presents, negotiated for the
 * capabilities the client declared when it opened it (`GET /v1/experience/exposures/{id}/document`).
 *
 * Authority: the caller's account and universe at a privacy epoch, rechecked without a lock (a read
 *   never waits behind commands); the exposure must belong to that universe and epoch.
 * Steps: one statement reads the exposure (and rechecks the universe), then content renders the
 *   stored immutable revision: parsed on the client path, negotiated (unsupported blocks become
 *   fallbacks; essential ones are reported). Nothing is written.
 *   The Scroll's primary topic (public catalogue data) gives the picture style the reader draws it in, so every
 *   Scroll of one topic looks alike; a Scroll with no topic gets none.
 *   Live code programs (#895, D-480) are read only when the world's switch is on (the port exists) and the exposure's declared
 *   capabilities say `livePictures: 1`; otherwise nothing is read and nothing is sent. They are shared content of the exact revision.
 * Failure/retry: reads are safe to repeat. A document the client's declared capabilities cannot
 *   render at all (no baseline blocks, an unsupported schema) is `cannot_render` with its reason.
 * Invariants: only the consumer document is returned; the internal provenance is never read here.
 */
export function makeReadExposureDocument(ports: ReadExposureDocumentPorts) {
  return async function readExposureDocument(
    authority: PersonalAuthority,
    exposureId: string,
  ): Promise<ReadExposureDocumentResult> {
    const read = await ports.readExposure(authority, exposureId);
    if (read.kind === 'refused') return { kind: 'refused', reason: read.reason };
    const { exposure } = read;
    if (!(await ports.audienceHolds({ pool: true }, authority, exposure.assetId)))
      return { kind: 'refused', reason: 'exposure_not_found' };
    const rendered = await ports.renderScroll({
      assetId: exposure.assetId,
      revision: exposure.assetRevision,
      capabilities: exposure.capabilities,
    });
    switch (rendered.kind) {
      case 'not_found':
        return { kind: 'refused', reason: 'exposure_not_found' };
      case 'cannot_render':
        return { kind: 'refused', reason: 'cannot_render', cannotRender: rendered.reason };
      case 'rendition': {
        const ref = { assetId: exposure.assetId, assetRevision: exposure.assetRevision };
        const pictureStyle = drawnInOneStyle(rendered.document)
          ? pictureStyleOfTopics(await ports.readTopics(ref))
          : undefined;
        const livePictures =
          ports.readLivePictures !== undefined && declaresLivePictures(exposure.capabilities)
            ? await ports.readLivePictures(ref)
            : [];
        return {
          kind: 'document',
          exposureId: exposure.id,
          assetId: exposure.assetId,
          assetRevision: exposure.assetRevision,
          document: rendered.document,
          degradedEssential: rendered.degradedEssential,
          ...(pictureStyle === undefined ? {} : { pictureStyle }),
          ...(livePictures.length === 0 ? {} : { livePictures }),
          ...(rendered.earlierParts === undefined ? {} : { earlierParts: rendered.earlierParts }),
        };
      }
    }
  };
}

/** The picture styles belong to the formats before `scroll-document.v4`. */
const drawnInOneStyle = (document: RenderedDocument): boolean => document.schemaVersion !== 'scroll-document.v4';

/** Whether the client said, when it opened the exposure, that it can run a live code picture. The capabilities are stored data, read loosely. */
function declaresLivePictures(capabilities: unknown): boolean {
  return (
    typeof capabilities === 'object' &&
    capabilities !== null &&
    (capabilities as { readonly livePictures?: unknown }).livePictures === LIVE_PICTURES_CAPABILITY
  );
}

export type ReadExposureDocument = ReturnType<typeof makeReadExposureDocument>;
