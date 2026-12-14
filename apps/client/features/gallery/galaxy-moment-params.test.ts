import { readMomentParams } from './galaxy-moment-params';

describe('what the galaxy gallery reads of the moment a star becomes a galaxy', () => {
  it('plays no moment, with four stars, by default', () => {
    expect(readMomentParams({})).toEqual({ moment: false, stars: 4, skip: null });
  });

  it('reads whether it plays, the star count and where a tap skips', () => {
    expect(readMomentParams({ moment: '1', stars: '6', skip: '2.5' })).toEqual({ moment: true, stars: 6, skip: 2.5 });
    expect(readMomentParams({ moment: ['1', '0'], stars: '3' })).toEqual({ moment: true, stars: 3, skip: null });
  });

  it('falls back to the default for anything else', () => {
    expect(readMomentParams({ moment: 'a', stars: '5', skip: 'soon' })).toEqual({
      moment: false,
      stars: 4,
      skip: null,
    });
    expect(readMomentParams({ moment: '', stars: '', skip: '-3' })).toEqual({ moment: false, stars: 4, skip: 0 });
  });
});
