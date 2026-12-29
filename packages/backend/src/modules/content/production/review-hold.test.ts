import { describe, expect, it } from 'vitest';
import { isHeldForReview } from './review-hold.js';

describe('the review hold', () => {
  it('holds the Scroll of every recipe, whoever sent the job, so that none is published unread', () => {
    expect(isHeldForReview({ attribution: 'library' })).toBe(true);
  });

  it('publishes an order as before', () => {
    expect(isHeldForReview({ attribution: 'none' })).toBe(false);
  });
});
