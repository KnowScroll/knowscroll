import { describe, expect, it } from 'vitest';
import type { awardStar } from './sky.js';

describe('awarding a star', () => {
  it('takes only the acts that earn one: the compiler refuses any other', () => {
    const act = (value: Parameters<typeof awardStar>[3]) => value;
    expect(act('answer_useful')).toBe('answer_useful');
    // @ts-expect-error an act that does not earn a star does not typecheck
    act('daily_solved');
  });
});
