import { placeNames, type NameToPlace } from './galaxy-names';

const name = (id: string, x: number, y: number): NameToPlace => ({
  id,
  x,
  y,
  width: 80,
  height: 16,
  below: 10,
  above: 10,
});

describe('where the names on a galaxy go', () => {
  it('writes each name under its light when nothing is in the way', () => {
    expect(placeNames([name('a', 100, 100), name('b', 300, 100)])).toEqual([
      { id: 'a', x: 100, top: 110 },
      { id: 'b', x: 300, top: 110 },
    ]);
  });

  it('moves a name over its light when under would overlap one already placed', () => {
    const [, second] = placeNames([name('heart', 100, 100), name('star', 110, 105)]);
    expect(second).toEqual({ id: 'star', x: 110, top: 105 - 10 - 16 });
  });

  it('leaves a name out when it fits neither under nor over, and keeps the order as priority', () => {
    const placed = placeNames([name('heart', 100, 100), name('over', 100, 64), name('star', 100, 100)]);
    expect(placed.map((each) => each.id)).toEqual(['heart', 'over']);
  });

  it('keeps names out of boxes it is told to', () => {
    const placed = placeNames([name('star', 100, 100)], [{ left: 0, right: 200, top: 100, bottom: 140 }]);
    expect(placed).toEqual([{ id: 'star', x: 100, top: 74 }]);
  });
});
