import { chance, clamp, mix } from '../pen/numbers.js';
import type { Pen } from '../pen/pen.js';

/**
 * Many of one small thing, drawn inside the room of one: they shrink as more arrive, and stand or fly in rows.
 * The count may be between two numbers while it changes, and then everyone is on the way from one place to the next.
 */
export interface Room {
  /** The box the whole herd must stay in, and the box one of them fills. */
  readonly width: number;
  readonly height: number;
  readonly one: readonly [width: number, height: number];
  /** 0 they stand in ranks, 1 they are strewn about as birds in the air. */
  readonly strew: number;
}

export interface Member {
  readonly x: number;
  readonly y: number;
  readonly size: number;
  readonly index: number;
}

/** Where the member at `index` is when there are `total` of them. The first is in front. */
function placeAt(index: number, total: number, { width, height, one, strew }: Room): Member {
  const [ownWidth, ownHeight] = one;
  if (total <= 1) return { x: 0, y: -(height - ownHeight) * 0.5 * strew, size: 1, index };
  const rows = total <= 2 ? 1 : total <= 6 ? 2 : total <= 15 ? 3 : 4;
  const perRow = Math.ceil(total / rows);
  // A little overlap is how a herd looks; rows stand half a body apart.
  const size = Math.min(1, width / (ownWidth * (perRow * 0.9 + 0.2)), height / (ownHeight * (1 + (rows - 1) * 0.62)));
  const row = index % rows;
  const column = Math.floor(index / rows);
  const step = perRow > 1 ? (width - ownWidth * size) / (perRow - 1 + 0.4) : 0;
  const jog = (share: number): number => (chance(index * 2 + share) - 0.5) * strew;
  const x = -(step * (perRow - 0.6)) / 2 + (column + (row % 2) * 0.4) * step + jog(1) * step * 0.7;
  const spread = rows > 1 ? (height - ownHeight * size) / (rows - 1) : 0;
  const lift = mix(ownHeight * size * 0.55, spread, strew);
  return {
    x: clamp(x, -(width - ownWidth * size) / 2, (width - ownWidth * size) / 2),
    y: clamp(-row * lift + jog(2) * lift * 0.6, -(height - ownHeight * size), 0),
    size,
    index,
  };
}

/** Draws each member in its place, the furthest first. */
export function herd(pen: Pen, count: number, room: Room, draw: (member: Member) => void): void {
  const low = Math.max(1, Math.floor(count));
  const high = Math.max(low, Math.ceil(count));
  const share = clamp(count - low);
  const members = Array.from({ length: high }, (_, index) => {
    const to = placeAt(index, high, room);
    const from = index < low ? placeAt(index, low, room) : to;
    return {
      x: mix(from.x, to.x, share),
      y: mix(from.y, to.y, share),
      size: mix(from.size, to.size, share),
      index,
      alpha: index < low ? 1 : share,
    };
  });
  for (const member of members.sort((a, b) => a.y - b.y)) {
    if (member.alpha < 0.02) continue;
    pen.save();
    pen.fade(member.alpha);
    pen.translate(member.x, member.y);
    pen.scale(member.size);
    draw(member);
    pen.restore();
  }
}
