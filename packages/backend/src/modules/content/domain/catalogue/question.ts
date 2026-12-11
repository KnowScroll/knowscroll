import { CATALOGUE_LIMITS } from './types.js';

/**
 * The question of a catalogue node (#976, D-490): the one sentence a galaxy's black hole shows for a subject (its title) or a topic
 * (one floating inside). The owner approves each one. Pure rules, shared by a release (which checks every question it stores), by topic
 * growth (which checks the question the model drafts) and by the operator's `set-question`.
 */

/** Text a question may not carry: control characters (a line break too), markup, backticks and web addresses. */
const FORBIDDEN_TEXT = /[\p{C}<>`]|:\/\//u;
/** A full stop, exclamation mark or ellipsis followed by a space: a second sentence begins. */
const SENTENCE_BREAK = /[.!…]\s/u;

/**
 * Whether a text is a catalogue question: 8 to 120 characters, with no space at either end, one sentence that ends in "?" and
 * has no other "?", and no control character, markup, backtick or web address. The same bounds the table's check holds (the
 * table checks length and the closing "?" only).
 */
export function isCatalogueQuestion(text: string): boolean {
  const length = Array.from(text).length;
  return (
    length >= CATALOGUE_LIMITS.questionMin &&
    length <= CATALOGUE_LIMITS.questionMax &&
    text === text.trim() &&
    text.endsWith('?') &&
    text.indexOf('?') === text.length - 1 &&
    !SENTENCE_BREAK.test(text) &&
    !FORBIDDEN_TEXT.test(text)
  );
}
