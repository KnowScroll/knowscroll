import { describe, expect, it } from 'vitest';
import { isCatalogueQuestion } from './question.js';

describe('what a catalogue question is (#976, D-490)', () => {
  it('accepts the questions the owner approved', () => {
    for (const text of [
      'Can a machine come to understand?',
      'How does a model decide what to look at?',
      'Why did one design take over almost every language model?',
      'How do you make a huge model cheap enough to use?',
      'What really happens between your screen and the world?',
      'Where does a page come from?',
    ])
      expect(isCatalogueQuestion(text), text).toBe(true);
  });

  it('holds 8 to 120 characters', () => {
    expect(isCatalogueQuestion('Why not?')).toBe(true);
    expect(isCatalogueQuestion('Why so?')).toBe(false);
    const long = `${'a'.repeat(119)}?`;
    expect(isCatalogueQuestion(long)).toBe(true);
    expect(isCatalogueQuestion(`a${long}`)).toBe(false);
  });

  it('is one sentence that ends in a question mark and has no other', () => {
    expect(isCatalogueQuestion('How does a model decide what to look at')).toBe(false);
    expect(isCatalogueQuestion('How does a model decide what to look at.')).toBe(false);
    expect(isCatalogueQuestion('Why? Because models learn from mistakes?')).toBe(false);
    expect(isCatalogueQuestion('Models learn. How does a model learn?')).toBe(false);
    expect(isCatalogueQuestion('Models learn! How does a model learn?')).toBe(false);
    expect(isCatalogueQuestion('How does a model learn?!')).toBe(false);
    // A full stop inside a number is not a second sentence; one followed by a space is, so an abbreviation is written out.
    expect(isCatalogueQuestion('What changed in version 2.0 of the web?')).toBe(true);
    expect(isCatalogueQuestion('What did U.S. history teach the world?')).toBe(false);
  });

  it('carries no space at the ends, line break, markup, backtick or web address', () => {
    expect(isCatalogueQuestion(' How does a model learn?')).toBe(false);
    expect(isCatalogueQuestion('How does a model learn? ')).toBe(false);
    expect(isCatalogueQuestion('How does a model\nlearn?')).toBe(false);
    expect(isCatalogueQuestion('How does <b>a model</b> learn?')).toBe(false);
    expect(isCatalogueQuestion('How does `a model` learn?')).toBe(false);
    expect(isCatalogueQuestion('How does https://example.org learn?')).toBe(false);
  });
});
