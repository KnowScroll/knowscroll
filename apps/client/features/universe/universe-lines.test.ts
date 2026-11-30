import { starLine, universeLine } from './universe-lines';

describe('the star’s mono line', () => {
  it('counts what the star holds', () => {
    expect(starLine({ planets: 3, rooms: 1, quiet: false })).toBe('A star · 3 planets · 1 room');
    expect(starLine({ planets: 1, rooms: 2, quiet: false })).toBe('A star · 1 planet · 2 rooms');
  });

  it('says so when there is no planet yet, and names no room when there is none or the star is a friend’s', () => {
    expect(starLine({ planets: 0, rooms: 0, quiet: false })).toBe('A star · no planets yet');
    expect(starLine({ planets: 2, rooms: 0, quiet: false })).toBe('A star · 2 planets');
    expect(starLine({ planets: 2, quiet: false })).toBe('A star · 2 planets');
  });

  it('ends with "quiet lately" for a quiet star', () => {
    expect(starLine({ planets: 3, rooms: 1, quiet: true })).toBe('A star · 3 planets · 1 room · quiet lately');
    expect(starLine({ planets: 0, quiet: true })).toBe('A star · no planets yet · quiet lately');
  });
});

describe('the whole universe’s mono line', () => {
  it('counts the stars, and has nothing to say before the first has formed', () => {
    expect(universeLine(7)).toBe('All of it · 7 stars');
    expect(universeLine(1)).toBe('All of it · 1 star');
    expect(universeLine(0)).toBeUndefined();
  });
});
