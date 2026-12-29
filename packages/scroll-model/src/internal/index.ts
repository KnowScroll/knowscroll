/**
 * `@knowscroll/scroll-model/internal`: what a stored Scroll rests on, for the backend only. Client packages must
 * never import this entry (dependency-cruiser `clients-never-import-scroll-internals`).
 */
export { SCROLL_EVIDENCE_SCHEMA, ScrollEvidence } from './evidence-of-scroll.js';
