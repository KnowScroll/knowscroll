import { railBoxes, railClearance, railTargets } from './level-rail';
import { railOf, type Box } from './rail-stops';

const stops = railOf('star', { otherUniverses: true, ground: true });
const phone = { width: 390, height: 844 };

const overlaps = (one: Box, other: Box) =>
  one.x < other.x + other.width &&
  one.x + one.width > other.x &&
  one.y < other.y + other.height &&
  one.y + one.height > other.y;

describe('the boxes the rail answers touches in', () => {
  it('is one row of at least 44 points a stop, down the right edge, none over another', () => {
    const rows = railTargets(stops, phone, false);
    expect(rows).toHaveLength(stops.length);
    for (const row of rows) {
      expect(row.width).toBeGreaterThanOrEqual(44);
      expect(row.height).toBe(44);
      expect(row.x + row.width).toBe(phone.width - 8);
    }
    rows.forEach((row, at) => rows.slice(at + 1).forEach((other) => expect(overlaps(row, other)).toBe(false)));
  });

  it('holds what the rail draws: each mark of the rail lies inside its row', () => {
    const rows = railTargets(stops, phone, true);
    railBoxes(stops, phone, true).forEach((mark, at) => {
      const row = rows[at]!;
      expect(mark.x).toBeGreaterThanOrEqual(row.x);
      expect(mark.x + mark.width).toBeLessThanOrEqual(row.x + row.width);
      expect(mark.y).toBeGreaterThanOrEqual(row.y);
      expect(mark.y + mark.height).toBeLessThanOrEqual(row.y + row.height);
    });
  });

  it('is wider for the current stop, whose pill carries its name', () => {
    const rows = railTargets(stops, phone, false);
    const current = stops.findIndex((stop) => stop.current);
    stops.forEach((_, at) => {
      if (at !== current) expect(rows[at]!.width).toBe(44);
    });
    expect(rows[current]!.width).toBeGreaterThan(44);
  });
});

describe('the rail beside a notch', () => {
  it('stands as far in from the right edge as the inset says, boxes and targets alike', () => {
    const flush = railBoxes(stops, phone, false);
    const inside = railBoxes(stops, phone, false, 47);
    inside.forEach((box, at) => expect(box.x).toBe(flush[at]!.x - 47));
    const targets = railTargets(stops, phone, false, 47);
    const flushTargets = railTargets(stops, phone, false);
    targets.forEach((box, at) => expect(box.x).toBe(flushTargets[at]!.x - 47));
  });
});

describe('how far a title must stop short of the rail', () => {
  const planet = railOf('planet', { otherUniverses: true, ground: true, web: true, groups: true });
  const marks = (size: { width: number; height: number }) => railBoxes(planet, size, false);
  const edge = (size: { width: number }) => size.width - 24;

  it('is nothing for lines that no mark reaches', () => {
    const tall = { width: 390, height: 844 };
    // Above the rail's first row, and below its last.
    expect(railClearance(marks(tall), { top: 100, bottom: 140 }, edge(tall))).toBe(0);
    expect(railClearance(marks(tall), { top: 700, bottom: 740 }, edge(tall))).toBe(0);
  });

  it('keeps a title that meets the current stop’s name 12 points short of it, and one that meets a dot short of that', () => {
    const short = { width: 320, height: 640 };
    const row = marks(short).find((mark) => mark.width > 15)!;
    const against = railClearance(marks(short), { top: row.y + 2, bottom: row.y + 20 }, edge(short));
    expect(against).toBe(edge(short) - (row.x - 12));
    expect(row.x - 12).toBeLessThan(edge(short));
    const dot = marks(short).find((mark) => mark.width === 15)!;
    const dotted = railClearance(marks(short), { top: dot.y + 2, bottom: dot.y + 20 }, edge(short));
    expect(dotted).toBeGreaterThan(0);
    expect(dotted).toBeLessThan(against);
  });

  it('only grows as a title wraps to more lines, so wrapping settles', () => {
    const short = { width: 320, height: 640 };
    const one = railClearance(marks(short), { top: 430, bottom: 460 }, edge(short));
    const two = railClearance(marks(short), { top: 430, bottom: 520 }, edge(short));
    expect(two).toBeGreaterThanOrEqual(one);
  });
});
