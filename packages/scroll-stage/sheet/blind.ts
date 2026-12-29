import type { Cell } from './cells.js';

/**
 * A blind sheet: each picture scaled to fill the same room, as a close shot would show it, with a number under it and no name. The
 * order is mixed, so that one state of a thing does not give away the next.
 */
const ROOM = { width: 230, height: 200 };

function fitted(cell: Cell, number: number): Cell {
  const scale = Math.min(ROOM.width / cell.width, ROOM.height / cell.height);
  return {
    name: String(number),
    ...ROOM,
    draw: (pen) => {
      pen.save();
      pen.translate((ROOM.width - cell.width * scale) / 2, 0);
      pen.scale(scale, scale);
      cell.draw(pen);
      pen.restore();
    },
  };
}

/** The pictures of one blind sheet, and what each number on it is, so that the name is looked up only afterwards. */
export function blindSheet(
  cells: readonly Cell[],
  from: number,
  per: number,
): { readonly cells: readonly Cell[]; readonly key: readonly string[] } {
  // Multiplying by a large odd number scatters neighbours, and does so the same way every time.
  const mixed = cells
    .map((cell, index) => ({ cell, place: Math.imul(index + 1, 2654435761) >>> 0 }))
    .sort((a, b) => a.place - b.place)
    .slice(from, from + per)
    .map(({ cell }) => cell);
  return {
    cells: mixed.map((cell, index) => fitted(cell, from + index + 1)),
    key: mixed.map((cell, index) => `${from + index + 1}\t${cell.name.trim()}`),
  };
}
