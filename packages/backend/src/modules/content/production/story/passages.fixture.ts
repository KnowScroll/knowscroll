import type { EvidencePassage } from '../evidence.js';
import type { Page } from './pages.js';

/** The research of a small made-up story that the tests of its steps share. */
export const passage = (handle: string, text: string): EvidencePassage => ({
  handle,
  text,
  claimId: `claim-${handle}`,
  pageId: 'page-1',
});
export const passages = [
  passage('e1', 'The lamp of the lighthouse was reported dark on 15 December 1900 by a passing steamer.'),
  passage('e2', 'The relief keeper said: "The clock was stopped, the beds were empty and the gate was shut."'),
  passage('e3', 'That day, he said, was the longest of his life. He called and nobody came.'),
];
export const page = (id: string, text: string): Page => ({ id, text, see: text, quote: false });
export const problems = (result: {
  readonly ok: boolean;
  readonly faults?: readonly { readonly problem: string }[];
}): string => (result.faults ?? []).map((fault) => fault.problem).join(' | ');
