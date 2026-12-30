import type { Bounds } from '../drawing.js';
import type { MapFrame, MapSpot, PlacedWords } from './frame.js';
import { clamp, fitLetters, STAGE_MARGIN, STAGE_WIDTH, wordWidth } from './measure.js';

const RING = { rx: 186, ry: 146 };
const WORDS = { width: 150, size: 15, under: 5, lowest: -12 };
/** The lowest point of the ring, as an angle. */
const LOWEST = Math.PI / 2;
/** Where on the ring its words may stand: at its lowest point, or as near to it as they are free, a little further each time. */
const STEPS = 48;
const ROUND = Array.from({ length: STEPS }, (_, step) => {
  const aside = Math.ceil(step / 2) * (step % 2 === 0 ? -1 : 1);
  return LOWEST + (aside / STEPS) * 2 * Math.PI;
});

const overlap = (one: Bounds, other: Bounds): boolean =>
  one.left < other.right && other.left < one.right && one.top < other.bottom && other.top < one.bottom;

function boxOf({ text, x, y, size }: Pick<PlacedWords, 'text' | 'x' | 'y' | 'size'>): Bounds {
  const half = (wordWidth(text) * size) / 2;
  return { left: x - half, right: x + half, top: y - size, bottom: y + size / 4 };
}

interface RingRoom {
  /** What the places take that are seen now, each with its houses and its name. */
  readonly rooms: readonly Bounds[];
  readonly names: readonly PlacedWords[];
  /** How high the words may stand. */
  readonly top: number;
}

/** The ring around a place, with its size written on its edge: beside all places, or where they leave no room, at least beside their names. */
export function ringOf(
  text: string,
  spot: MapSpot,
  { rooms, names, top }: RingRoom,
  alpha: number,
): NonNullable<MapFrame['ring']> {
  const size = fitLetters(text, WORDS.width, WORDS.size);
  const half = (wordWidth(text) * size) / 2;
  const wordsAt = (angle: number) => ({
    text,
    size,
    x: clamp(spot.x + Math.cos(angle) * RING.rx, STAGE_MARGIN + half, STAGE_WIDTH - STAGE_MARGIN - half),
    y: clamp(spot.y + Math.sin(angle) * RING.ry + WORDS.under, top, WORDS.lowest),
  });
  const places = ROUND.map(wordsAt);
  const beside = (taken: readonly Bounds[]) =>
    places.find((words) => !taken.some((room) => overlap(boxOf(words), room)));
  const words = beside(rooms) ?? beside(names.map(boxOf)) ?? wordsAt(LOWEST);
  return { ...spot, ...RING, alpha, words: { ...words, alpha } };
}
