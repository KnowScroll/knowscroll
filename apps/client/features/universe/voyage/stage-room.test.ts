import { nameBands, ROOM_GAP } from './stage-room';

const fixed = { top: 150, bottom: 196 };

describe('the bands names keep out of', () => {
  it('are the fixed ones where the surface has said nothing', () => {
    expect(nameBands(fixed, 844, null)).toEqual(fixed);
  });

  it('widen to clear a taller header and an open sheet, as measured', () => {
    expect(nameBands(fixed, 844, { top: 190, bottom: 520, globeBottom: null })).toEqual({
      top: 190 + ROOM_GAP,
      bottom: 844 - 520 + ROOM_GAP,
    });
  });

  it('never narrow: a short header or a low stack keeps the fixed bands', () => {
    expect(nameBands(fixed, 844, { top: 60, bottom: 800, globeBottom: null })).toEqual(fixed);
  });
});
