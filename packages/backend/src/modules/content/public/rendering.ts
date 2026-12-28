import {
  INTERACTION_KINDS,
  INTERACTION_KINDS_V2,
  pictureStyleOfTopic,
  type PictureStyleId,
  type Scroll,
  type ScrollDocument,
  type ScrollDocumentV2,
  type ScrollDocumentV3,
} from '@knowscroll/scroll-model';
import { primaryTopicOf } from '../domain/discovery.js';
import type { TopicAttribution } from '../domain/discovery.js';

/**
 * Why a stored revision cannot be rendered for a client. `unsupported_picture_kind`: a document v3 has a picture of a kind
 * the client did not declare in `capabilities.pictureKinds` (without it, the first six), so an app that has not learned the
 * newer kinds is never sent one (#895).
 */
export type CannotRenderReason =
  'capabilities_invalid' | 'unsupported_document' | 'unsupported_picture_kind' | 'missing_baseline';
/** Where the ids a Scroll's paragraphs had in its earlier revisions lead: to a paragraph of this one, or nowhere (`null`). */
export type EarlierParts = readonly { readonly partId: string; readonly paragraphId: string | null }[];
export type RenderScrollResult =
  | {
      readonly kind: 'rendition';
      /**
       * The document negotiated for the client: unsupported blocks replaced by fallbacks, never provenance.
       * Every format after the first is served whole, to a client that declared the schema.
       */
      readonly document: ScrollDocument | ScrollDocumentV2 | ScrollDocumentV3 | Scroll;
      /** Essential blocks the client will see only as fallback text. */
      readonly degradedEssential: readonly { readonly blockId: string; readonly originalType: string }[];
      /** Only with a `scroll-document.v4` that took the place of another revision (D-527). */
      readonly earlierParts?: EarlierParts;
    }
  | { readonly kind: 'not_found' }
  | { readonly kind: 'cannot_render'; readonly reason: CannotRenderReason };
/**
 * Port: the consumer document of one stored Scroll revision, negotiated for the client's declared
 * capabilities (D-012). Reads shared, immutable content outside any personal transaction. The
 * internal provenance is never read here.
 */
export type RenderScroll = (request: {
  readonly assetId: string;
  readonly revision: number;
  readonly capabilities: unknown;
}) => Promise<RenderScrollResult>;
export const RENDER_SCROLL = Symbol('content.renderScroll');
/** The picture styles a Scroll can be drawn in, as scroll-model names them (re-exported for modules that may not import it). */
export type { PictureStyleId };
/**
 * The style a Scroll's pictures are drawn in: the style of its primary topic ({@link primaryTopicOf}), the same for every
 * Scroll of one topic. `undefined` for a Scroll with no topic. Pure.
 */
export function pictureStyleOfTopics(topics: readonly TopicAttribution[]): PictureStyleId | undefined {
  return pictureStyleOfTopic(primaryTopicOf(topics));
}
/**
 * Whether the admitted block kind (a v1 block type, or a v2 call) declares this value-free
 * interaction in the canonical Scroll registry.
 */
export function isReadingInteractionAllowed(blockType: string, interactionKind: string): boolean {
  const declared: Readonly<Record<string, readonly string[] | undefined>> = {
    ...INTERACTION_KINDS,
    ...INTERACTION_KINDS_V2,
  };
  return Object.hasOwn(declared, blockType) && declared[blockType]?.includes(interactionKind) === true;
}
