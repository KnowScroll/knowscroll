import {
  SCROLL_DOCUMENT_SCHEMA_VERSION,
  SCROLL_DOCUMENT_V2_SCHEMA_VERSION,
  SCROLL_DOCUMENT_V3_SCHEMA_VERSION,
  SCROLL_SCHEMA,
  type Scroll,
} from '@knowscroll/scroll-model';
import { describeStaging } from '@knowscroll/scroll-model/stage';
import { proseOf } from '../domain/release-policy.js';
import { NON_PROSE_KEYS_V3 } from '../domain/release-sensitive-data.js';
import { readStoredScroll } from './stored-scroll.js';

/**
 * What the release policy reads of a stored Scroll document (D-418, D-435): whether it parses as a document the policy can judge, and the words a
 * reader (or an operator) would read in it. A document v2 and a document v3 are both judged, each under its own schema's parse; a v1 document, a
 * document that does not parse and anything else is unreadable and stays held for a person. Reads nothing but the document it is given.
 */
export interface PolicyDocument {
  /** The document parses on the client path as a Scroll of a format the policy judges. */
  readonly readable: boolean;
  /** Every string of its own fields that is words (`proseOf`); empty when the document is unreadable. */
  readonly prose: string;
}

const UNREADABLE: PolicyDocument = { readable: false, prose: '' };

/** The words of a `scroll-document.v4`, what its pictures show included: a name in a picture is read like one in the text. */
const wordsOfScroll = ({ title, dek, paragraphs, questions, staging }: Scroll): string =>
  proseOf([
    title,
    dek,
    paragraphs.map((paragraph) => (paragraph.kind === 'quote' ? [paragraph.text, paragraph.by] : paragraph.text)),
    questions,
    Object.values(describeStaging(staging)),
  ]);

export function policyDocumentOf(stored: unknown): PolicyDocument {
  const document = readStoredScroll(stored);
  switch (document?.schemaVersion) {
    case SCROLL_SCHEMA:
      return { readable: true, prose: wordsOfScroll(document) };
    // A document v3 is read with its own list of keys that are not words (its parts refer to one another by id); a v2's list is as it was.
    case SCROLL_DOCUMENT_V3_SCHEMA_VERSION:
      return { readable: true, prose: proseOf(document, NON_PROSE_KEYS_V3) };
    case SCROLL_DOCUMENT_V2_SCHEMA_VERSION:
      return { readable: true, prose: proseOf(document) };
    case SCROLL_DOCUMENT_SCHEMA_VERSION:
    case undefined:
      return UNREADABLE;
  }
}
