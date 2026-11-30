import { dialWords } from './dial-words';

describe('what the orbit dial calls a system', () => {
  it('says star in the new look, in every word that names the kind', () => {
    const words = dialWords(true);
    expect(words.position(4, 7)).toBe('Star 4 of 7');
    expect(words.matches(1, 3)).toBe('1 of 3 stars match');
    expect(words.entry('Tides', 3, false)).toBe('Tides, a star, 3 planets');
    expect(words.entry('Tides', 1, true)).toBe('Tides, a star, 1 planet, hypothetical');
    expect(words.chooseAnother('Tides', false)).toBe('Tides, choose another star');
    expect([words.wheel, words.searchField, words.searchButton, words.filterButton]).toEqual([
      'Stars',
      'Search your stars',
      'Search stars',
      'Filter stars',
    ]);
    expect([words.tapHint, words.noMatch, words.noneYet]).toEqual([
      'Tap a star to choose · turn for the next',
      'No star has that name.',
      'No stars here yet.',
    ]);
  });

  it('keeps system with the switch off', () => {
    const words = dialWords(false);
    expect(words.position(4, 7)).toBe('System 4 of 7');
    expect(words.matches(1, 3)).toBe('1 of 3 systems match');
    expect(words.entry('Tides', 3, false)).toBe('Tides, a system, 3 planets');
    expect(words.chooseAnother('Tides', false)).toBe('Tides, choose another system');
    expect([words.wheel, words.searchField, words.searchButton, words.filterButton]).toEqual([
      'Systems',
      'Search your systems',
      'Search systems',
      'Filter systems',
    ]);
    expect([words.tapHint, words.noMatch, words.noneYet]).toEqual([
      'Tap a system to choose · turn for the next',
      'No system has that name.',
      'No systems here yet.',
    ]);
  });
});
