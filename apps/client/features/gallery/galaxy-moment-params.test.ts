import { readMomentParams } from './galaxy-moment-params';

describe('what the galaxy gallery reads of the moment a star becomes a galaxy', () => {
  it('plays no moment, with four stars, by default', () => {
    expect(readMomentParams({})).toEqual({ moment: null, stars: 4, skip: null });
  });

  it('reads the version, the star count and where a tap skips', () => {
    expect(readMomentParams({ moment: 'b', stars: '6', skip: '2.5' })).toEqual({ moment: 'b', stars: 6, skip: 2.5 });
    expect(readMomentParams({ moment: ['c', 'a'], stars: '3' })).toEqual({ moment: 'c', stars: 3, skip: null });
  });

  it('falls back to the default for anything else', () => {
    expect(readMomentParams({ moment: 'd', stars: '5', skip: 'soon' })).toEqual({ moment: null, stars: 4, skip: null });
    expect(readMomentParams({ moment: '', stars: '', skip: '-3' })).toEqual({ moment: null, stars: 4, skip: 0 });
  });
});
