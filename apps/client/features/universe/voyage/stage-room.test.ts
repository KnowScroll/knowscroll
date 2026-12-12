import { nameBands, ROOM_GAP, safeStrips } from './stage-room';

const fixed = { top: 150, bottom: 196 };

describe('the bands names keep out of', () => {
  it('are the fixed ones where the surface has said nothing', () => {
    expect(nameBands(fixed, 844, null)).toEqual(fixed);
  });

  it('widen to clear a taller header and an open sheet, as measured', () => {
    expect(nameBands(fixed, 844, { top: 190, bottom: 520, globeRoom: null })).toEqual({
      top: 190 + ROOM_GAP,
      bottom: 844 - 520 + ROOM_GAP,
    });
  });

  it('never narrow: a short header or a low stack keeps the fixed bands', () => {
    expect(nameBands(fixed, 844, { top: 60, bottom: 800, globeRoom: null })).toEqual(fixed);
  });
});

describe('the strips a notch takes at the sides', () => {
  const size = { width: 852, height: 393 };

  it('are none where there is no notch, so nothing changes in portrait or on a desktop', () => {
    expect(safeStrips(size, { left: 0, right: 0 })).toEqual([]);
  });

  it('are a strip down each side as wide as its inset, full height', () => {
    expect(safeStrips(size, { left: 59, right: 47 })).toEqual([
      { x: 0, y: 0, width: 59, height: 393 },
      { x: 852 - 47, y: 0, width: 47, height: 393 },
    ]);
  });

  it('are one strip when only one side has a cutout', () => {
    expect(safeStrips(size, { left: 0, right: 32 })).toEqual([{ x: 852 - 32, y: 0, width: 32, height: 393 }]);
  });
});
