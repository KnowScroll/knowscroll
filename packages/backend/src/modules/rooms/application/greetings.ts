import { withoutMentions } from '../../messages/public.js';

/**
 * Only social words, never a factual request containing a greeting. The names a message mentions are not words: they are left out
 * first, whatever the handle looks like. Used solely for quiet-room starter admission.
 */
export function isSocialOnly(text: string): boolean {
  const body = withoutMentions(text)
    .replaceAll(/[\s!.,;:…?]+/gu, ' ')
    .trim();
  return /^(?:(?:hi|hello|hey+|yo+|good (?:morning|afternoon|evening)|thanks(?: a lot)?|thank you(?: so much)?|cheers|nice one|great|that helps(?: a lot)?)(?:\s+|$))+$/iu.test(
    body,
  );
}

/** Gratitude can end an exchange; only a greeting invites a quiet room to begin one. */
export const isGreetingOnly = (text: string): boolean =>
  isSocialOnly(text) && /^(?:hi|hello|hey+|yo+|good (?:morning|afternoon|evening))\b/iu.test(text.trim());
