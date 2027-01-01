import { shipBoundsOf } from './ship-parking';

describe('the room the ship may go in', () => {
  it('ends under the header and above the chips of a phone', () => {
    expect(shipBoundsOf({ width: 390, height: 844 }, false)).toEqual({ left: 26, right: 364, top: 150, bottom: 640 });
  });

  it('is larger on a desktop, which has neither', () => {
    expect(shipBoundsOf({ width: 1280, height: 800 }, true)).toEqual({ left: 26, right: 1254, top: 70, bottom: 740 });
  });

  it('keeps nearly half the height of a low screen', () => {
    expect(shipBoundsOf({ width: 844, height: 400 }, false)).toMatchObject({ top: 100, bottom: 280 });
  });
});
