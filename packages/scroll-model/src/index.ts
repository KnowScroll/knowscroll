/**
 * `@knowscroll/scroll-model`: the one format of a Scroll, `scroll-document.v4`.
 * Pure TypeScript and Zod, no platform APIs: the API, the worker and the app (web and native) run this same code.
 * What a Scroll rests on (`./internal`), what is asked of its words while it is made (`./producer`) and the checks
 * before it is stored (`./admission`) are entries of their own, for the backend only.
 */
export { canonicalJson, canonicalSha256, utf8ByteLength } from './canonical.js';
export { ClientCapabilities, parseCapabilities } from './capabilities.js';
export { anchorIsMoment, LIMITS, momentAnchorOf, quoteHash, type Moment } from './moment.js';
export { LocalId, Sha256Hex } from './primitives.js';
export * from './scroll/index.js';
export { CATALOGUE_EDITION, editionFor } from './stage/edition.js';
