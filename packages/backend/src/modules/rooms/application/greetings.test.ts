import { describe, expect, it } from 'vitest';
import { isGreetingOnly, isSocialOnly } from './greetings.js';

describe('social words', () => {
  it('separates social-only words from factual questions and contextual follow-ups', () => {
    for (const text of ['yooo', 'hello!', '@Nova thanks, that helps', 'thank you so much'])
      expect(isSocialOnly(text)).toBe(true);
    for (const text of ['Hi, why does Earth have seasons?', 'thanks but why?', 'thanks for explaining tides', 'why?'])
      expect(isSocialOnly(text)).toBe(false);
  });

  it('ignores a mention of a dotted handle or of everyone, as it ignores a name', () => {
    expect(isSocialOnly('@asha.rao thanks')).toBe(true);
    expect(isSocialOnly('thanks @everyone')).toBe(true);
    expect(isSocialOnly('@asha.rao why?')).toBe(false);
  });

  it('calls only a greeting that opens the message a greeting', () => {
    expect(isGreetingOnly('hello!')).toBe(true);
    expect(isGreetingOnly('  Good morning')).toBe(true);
    expect(isGreetingOnly('thanks')).toBe(false);
    expect(isGreetingOnly('@Nova hi')).toBe(false);
  });
});
