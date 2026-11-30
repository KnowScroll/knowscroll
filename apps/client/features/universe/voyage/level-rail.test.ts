import { railBoxes, railTargets } from './level-rail';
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
