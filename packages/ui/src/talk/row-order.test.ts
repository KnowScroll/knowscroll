import { passed } from './row-order';

describe('which row passed the others', () => {
  it('is the one that moved up', () => {
    expect(passed(['ravi', 'asha', 'meera'], ['meera', 'ravi', 'asha'])).toBe('meera');
    expect(passed(['ravi', 'asha', 'meera'], ['ravi', 'meera', 'asha'])).toBe('meera');
  });

  it('is none when a row only came or went', () => {
    expect(passed(['ravi', 'asha'], ['kenji', 'ravi', 'asha'])).toBeUndefined();
    expect(passed(['ravi', 'asha', 'meera'], ['ravi', 'meera'])).toBeUndefined();
    expect(passed([], ['ravi'])).toBeUndefined();
  });
});
