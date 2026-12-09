import { describe, expect, it } from 'vitest';
import { primaryTopicOf } from './discovery.js';

describe('the topic a Scroll belongs to', () => {
  it('is the primary topic, whatever the weights', () => {
    expect(
      primaryTopicOf([
        { topicId: 'heavy', role: 'supporting', weight: 0.7 },
        { topicId: 'main', role: 'primary', weight: 0.3 },
      ]),
    ).toBe('main');
  });

  it('is the heaviest topic when none is primary, ties broken by name', () => {
    expect(
      primaryTopicOf([
        { topicId: 'b', role: 'supporting', weight: 0.5 },
        { topicId: 'a', role: 'incidental', weight: 0.5 },
      ]),
    ).toBe('a');
  });

  it('is nothing for a Scroll with no topic', () => {
    expect(primaryTopicOf([])).toBeUndefined();
  });
});
