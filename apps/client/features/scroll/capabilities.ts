import type { ClientCapabilities } from '@knowscroll/contracts';
import {
  LIVE_PICTURES_CAPABILITY,
  PICTURE_KINDS,
  SCROLL_DOCUMENT_V2_SCHEMA_VERSION,
  SCROLL_DOCUMENT_V3_SCHEMA_VERSION,
  SCROLL_SCHEMA,
} from '@knowscroll/scroll-model';
import { LIVE_PICTURES, SCROLL_RENDERER_CAPABILITIES } from '@knowscroll/ui';

/** Every supported block/version declared by the actual Scroll renderer registry (D-012). */
export { SCROLL_RENDERER_CAPABILITIES as SCROLL_CAPABILITIES };

/**
 * What a surface that draws every Scroll declares: the same blocks, `scroll-document.v2` (D-129),
 * `scroll-document.v3` (#762, #763) and `scroll-document.v4` (#1130). None of them has block types to substitute, so a client that does not declare one is
 * never sent it (the server offers it an earlier revision of the same Scroll in a version it declared, or nothing).
 * It also names every picture kind its renderer can draw (`pictureKinds`, #895): the classic renderer draws the kinds
 * whose styled drawing has not landed yet as a plain list, so every kind is declared and none is refused.
 */
export const SCROLL_FOLIO_CAPABILITIES: ClientCapabilities = {
  ...SCROLL_RENDERER_CAPABILITIES,
  // The web draws a live code picture (a model-written program) in its sandboxed frame (#895, D-480); native has no frame and says nothing,
  // so it is never sent one. The server sends programs only in a world whose switch is on (dev), whatever a client declares.
  ...(LIVE_PICTURES ? { livePictures: LIVE_PICTURES_CAPABILITY } : {}),
  documentSchemas: [
    ...SCROLL_RENDERER_CAPABILITIES.documentSchemas,
    SCROLL_DOCUMENT_V2_SCHEMA_VERSION,
    SCROLL_DOCUMENT_V3_SCHEMA_VERSION,
    SCROLL_SCHEMA,
  ],
  pictureKinds: [...PICTURE_KINDS],
};
