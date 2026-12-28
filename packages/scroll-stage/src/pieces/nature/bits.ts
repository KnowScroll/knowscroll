import { chance, clamp, mix } from '../../pen/numbers.js';
import { YELLOW_RGB } from '../../pen/tones.js';
import type { DrawPiece, PieceLook } from '../look.js';
import { grain } from './grain.js';

type Place = readonly [x: number, y: number];

/** The grains strewn over the whole box: one to a cell of a loose grid, each off its middle. */
function strewn(count: number, columns: number, width: number, height: number, seed: number): Place[] {
  const rows = Math.ceil(count / columns);
  return Array.from({ length: count }, (_, index): Place => {
    const row = Math.floor(index / columns);
    // A short last row spreads over the whole width.
    const inRow = row === rows - 1 ? count - row * columns : columns;
    const x = ((index % columns) + 0.5 + (chance(index + seed) - 0.5) * 0.85) / inRow - 0.5;
    const y = (row + 0.5 + (chance(index * 3 + seed + 1) - 0.5) * 0.85) / rows - 0.5;
    return [x * width, y * height];
  });
}

/** Packed together in the middle, ring upon ring. */
function huddled(count: number, radius: number, seed: number): Place[] {
  return Array.from({ length: count }, (_, index): Place => {
    const reach = radius * 2.05 * Math.sqrt(index + 0.25) * 0.86;
    const turn = index * 2.4 + seed;
    return [Math.cos(turn) * reach, Math.sin(turn) * reach * 0.86];
  });
}

/** In straight rows, evenly. */
function ranked(count: number, columns: number, width: number, height: number): Place[] {
  const rows = Math.ceil(count / columns);
  return Array.from({ length: count }, (_, index): Place => {
    const x = ((index % columns) + 0.5) / columns - 0.5;
    const y = (Math.floor(index / columns) + 0.5) / rows - 0.5;
    return [x * width, y * height];
  });
}

/** How many there are, how big, and how many stand in a row, all from the size of the box. */
function measure({ width, height }: PieceLook): { count: number; radius: number; columns: number } {
  const count = Math.round(clamp(8 + Math.sqrt(width * height) / 25, 9, 14));
  const radius = clamp(Math.sqrt((width * height) / count) * 0.17, 2.2, 6.5);
  const columns = Math.round(clamp(Math.sqrt((count * width) / height), 1, count));
  return { count, radius, columns };
}

/** Tiny grains: strewn about, huddled together or set in rows, and always trembling a little. */
export const drawBits: DrawPiece = (pen, look) => {
  const { width, height, time, seed, thread } = look;
  const { count, radius, columns } = measure(look);
  const room = [Math.max(0, width - radius * 2 - 4), Math.max(0, height - radius * 2 - 4)] as const;
  const loose = strewn(count, columns, room[0], room[1], seed);
  const close = huddled(count, Math.min(radius, Math.min(width, height) / 9), seed);
  const even = ranked(count, columns, room[0], room[1]);
  const crowded = look.is('crowded');
  const ordered = look.is('ordered');
  if (thread) pen.glow(0, 0, Math.max(width, height) * 0.55, YELLOW_RGB, 0.3);
  loose.forEach(([x, y], index) => {
    const [closeX, closeY] = close[index] ?? [0, 0];
    const [evenX, evenY] = even[index] ?? [0, 0];
    const share = clamp(1 - crowded - ordered);
    // Grains in rows hold almost still; loose ones shake.
    const shake = mix(1.4, 0.35, ordered);
    const tremble = [Math.sin(time * 3.1 + index * 2.3), Math.cos(time * 2.7 + index * 1.7)] as const;
    grain(
      pen,
      x * share + closeX * crowded + evenX * ordered + tremble[0] * shake,
      y * share + closeY * crowded + evenY * ordered + tremble[1] * shake,
      radius * (0.86 + chance(index + seed * 2) * 0.28 * (1 - ordered) + 0.14 * ordered),
      thread,
    );
  });
};
