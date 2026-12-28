import {
  negotiate,
  negotiateV2,
  negotiateV3,
  SCROLL_DOCUMENT_SCHEMA_VERSION,
  SCROLL_DOCUMENT_V2_SCHEMA_VERSION,
  SCROLL_DOCUMENT_V3_SCHEMA_VERSION,
  type ScrollDocument,
} from '@knowscroll/scroll-model';
import type { RenderScrollResult } from '../../public.js';
import type { OlderScroll } from '../stored-scroll.js';

/**
 * An older Scroll for a client with these capabilities (D-012). A v1 has the blocks the client cannot draw replaced by fallbacks, and the
 * essential ones reported; a v2 or v3 is served whole to a client that declares its schema and to no other.
 */
export function renderOlder(document: OlderScroll, capabilities: unknown): RenderScrollResult {
  switch (document.schemaVersion) {
    case SCROLL_DOCUMENT_V3_SCHEMA_VERSION: {
      const offered = negotiateV3(document, capabilities);
      switch (offered.kind) {
        case 'negotiated':
          return { kind: 'rendition', document: offered.document, degradedEssential: [] };
        case 'invalid-capabilities':
          return { kind: 'cannot_render', reason: 'capabilities_invalid' };
        case 'unsupported-document':
          return { kind: 'cannot_render', reason: 'unsupported_document' };
        case 'unsupported-picture-kind':
          return { kind: 'cannot_render', reason: 'unsupported_picture_kind' };
      }
      break;
    }
    case SCROLL_DOCUMENT_V2_SCHEMA_VERSION: {
      const offered = negotiateV2(document, capabilities);
      switch (offered.kind) {
        case 'negotiated':
          return { kind: 'rendition', document: offered.document, degradedEssential: [] };
        case 'invalid-capabilities':
          return { kind: 'cannot_render', reason: 'capabilities_invalid' };
        case 'unsupported-document':
          return { kind: 'cannot_render', reason: 'unsupported_document' };
      }
      break;
    }
    case SCROLL_DOCUMENT_SCHEMA_VERSION:
      return renderV1(document, capabilities);
  }
}

function renderV1(document: ScrollDocument, capabilities: unknown): RenderScrollResult {
  const negotiated = negotiate(document, capabilities);
  switch (negotiated.kind) {
    case 'negotiated':
      return {
        kind: 'rendition',
        document: negotiated.document,
        degradedEssential: negotiated.degradedEssential.map((entry) => ({
          blockId: entry.blockId,
          originalType: entry.originalType,
        })),
      };
    case 'invalid-capabilities':
      return { kind: 'cannot_render', reason: 'capabilities_invalid' };
    case 'unsupported-document':
      return { kind: 'cannot_render', reason: 'unsupported_document' };
    case 'missing-baseline':
      return { kind: 'cannot_render', reason: 'missing_baseline' };
  }
}

/** The kinds of picture a client must know to be given this document: only a v3 has any. */
export function pictureKindsOf(document: OlderScroll): readonly string[] {
  return document.schemaVersion === SCROLL_DOCUMENT_V3_SCHEMA_VERSION
    ? [...new Set(document.pictures.map((picture) => picture.kind))]
    : [];
}

/** An older document that holds what decides who can be given it and nothing else, for the negotiation in scroll-model. */
export function bareOlder(schemaVersion: OlderScroll['schemaVersion'], pictureKinds: readonly string[]): OlderScroll {
  const bare: unknown = { schemaVersion, sections: [], pictures: pictureKinds.map((kind) => ({ kind })) };
  return bare as OlderScroll;
}
