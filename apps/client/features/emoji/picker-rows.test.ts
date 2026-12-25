import { cellAfter, pickerRows, rowsInView, type PickerSection } from './picker-rows';

const section = (name: string, count: number): PickerSection<string> => ({
  name,
  emoji: Array.from({ length: count }, (_, n) => `${name}${String(n)}`),
});
const rows = pickerRows([section('a', 10), section('b', 3)], 8);

test('each group has its title, then rows of as many as fit', () => {
  expect(rows.rows.map((row) => (row.kind === 'title' ? row.name : row.emoji.length))).toEqual(['a', 8, 2, 'b', 3]);
  expect(rows.rows.map(({ top }) => top)).toEqual([0, 34, 76, 118, 152]);
  expect(rows.height).toBe(194);
  expect(rows.starts).toEqual([0, 118]);
  expect(pickerRows([section('', 2)], 8).rows.map(({ kind }) => kind)).toEqual(['emoji']);
});

test('only the rows in view are drawn, and one more screen each way', () => {
  const many = pickerRows([section('a', 800)], 8);
  const shown = rowsInView(many, 1000, 300);
  expect(shown[0]?.top).toBeGreaterThanOrEqual(1000 - 300 - 42);
  expect(shown.at(-1)?.top).toBeLessThanOrEqual(1000 + 600);
  expect(shown.length).toBeLessThan(26);
  expect(rowsInView(rows, 0, 300)).toEqual(rows.rows);
});

describe('the arrow keys', () => {
  it('go from row to row in the same column, also into another group', () => {
    expect(cellAfter(rows, undefined, 'ArrowDown')).toBe(0);
    expect(cellAfter(rows, 1, 'ArrowDown')).toBe(9);
    expect(cellAfter(rows, 9, 'ArrowDown')).toBe(11);
    expect(cellAfter(rows, 12, 'ArrowUp')).toBe(8 + 1);
    expect(cellAfter(rows, 7, 'ArrowDown')).toBe(9);
  });

  it('go along the row and on to the next one, and stop at both ends', () => {
    expect(cellAfter(rows, 7, 'ArrowRight')).toBe(8);
    expect(cellAfter(rows, 0, 'ArrowLeft')).toBe(0);
    expect(cellAfter(rows, 12, 'ArrowRight')).toBe(12);
    expect(cellAfter(rows, 12, 'ArrowDown')).toBe(12);
    expect(cellAfter(rows, 3, 'ArrowUp')).toBe(3);
  });

  it('do nothing where nothing was found', () =>
    expect(cellAfter(pickerRows([], 8), undefined, 'ArrowDown')).toBeUndefined());
});
