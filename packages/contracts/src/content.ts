/**
 * Public content schemas. The canonical Scroll document lives in `@knowscroll/scroll-model` and is
 * re-exported here, never copied (blueprint §6). Its evidence is backend-only and is not part of the wire contracts.
 *
 * `ClientCapabilities` is what a client says it can render when it opens an exposure
 * (`POST /v1/experience/open`); the server refuses a client that cannot read a Scroll (D-012).
 */
export { ClientCapabilities, LocalId, Scroll, SCROLL_SCHEMA } from '@knowscroll/scroll-model';
