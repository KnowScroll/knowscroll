import { describe, expect, it } from 'vitest';
import { hasAnswerCheck, isHeldForReview } from './review-hold.js';

describe('the review hold', () => {
  it('holds the Scroll of every recipe, whoever sent the job, so that none is published unread', () => {
    expect(isHeldForReview({ attribution: 'library' })).toBe(true);
  });

  it('publishes an order as before', () => {
    expect(isHeldForReview({ attribution: 'none' })).toBe(false);
  });
});

describe('the answer check', () => {
  it('is recorded for exactly the Scrolls the review gate holds', () => {
    expect(hasAnswerCheck({ attribution: 'library' })).toBe(true);
    expect(hasAnswerCheck({ attribution: 'none' })).toBe(false);
  });
});
