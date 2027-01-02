import type { Scroll } from '@knowscroll/scroll-model';

/** Why a stored revision cannot be rendered for a client. */
export type CannotRenderReason = 'capabilities_invalid' | 'unsupported_document';
/** Where the ids a Scroll's paragraphs had in its earlier revisions lead: to a paragraph of this one, or nowhere (`null`). */
export type EarlierParts = readonly { readonly partId: string; readonly paragraphId: string | null }[];
export type RenderScrollResult =
  | {
      readonly kind: 'rendition';
      /** The document, whole and without its provenance, for a client that declared its format. */
      readonly document: Scroll;
      /** Always empty: nothing of a Scroll is left out for a client. An app that was built before D-536 reads it. */
      readonly degradedEssential: readonly { readonly blockId: string; readonly originalType: string }[];
      /** Only with a Scroll that took the place of another revision (D-527). */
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
