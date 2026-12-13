import { describe, expect, it } from 'vitest';
import { pointedKind, residentForAsk } from './asks.js';

describe('which resident an ask is for', () => {
  it('sends a challenge or the other side to the Skeptic and a question about a message to the Explainer', () => {
    expect(residentForAsk('challenge')).toBe('skeptic');
    expect(residentForAsk('other_side')).toBe('skeptic');
    expect(residentForAsk('about')).toBe('explainer');
  });

  it('calls a plain ask and an unprompted turn not pointed at a message', () => {
    expect(pointedKind('ask')).toBeUndefined();
    expect(pointedKind(null)).toBeUndefined();
    expect(pointedKind('challenge')).toBe('challenge');
    expect(pointedKind('mention')).toBe('mention');
  });
});
