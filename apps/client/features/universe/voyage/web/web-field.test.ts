import { OWN_WEB_SEED, WEB_POINTS, webField } from './web-field';

describe('the web your universe is', () => {
  const field = webField();

  it('is a few thousand points, no more, as arrays a Points can take', () => {
    expect(field.count).toBe(WEB_POINTS);
    expect(WEB_POINTS).toBeLessThanOrEqual(6000);
    expect(WEB_POINTS).toBeGreaterThanOrEqual(2000);
    expect(field.positions).toHaveLength(WEB_POINTS * 3);
    expect(field.colours).toHaveLength(WEB_POINTS * 3);
    expect(field.ranks).toHaveLength(WEB_POINTS);
  });

  it('is the same web for the same seed, and another for another', () => {
    expect(Array.from(webField(OWN_WEB_SEED).positions.slice(0, 60))).toEqual(Array.from(field.positions.slice(0, 60)));
    expect(Array.from(webField('someone').positions.slice(0, 60))).not.toEqual(
      Array.from(field.positions.slice(0, 60)),
    );
  });

  it('lies in a ball of radius 1 and spreads through it, not in one corner', () => {
    let widest = 0;
    const mean = [0, 0, 0];
    for (let at = 0; at < field.count; at += 1) {
      const x = field.positions[at * 3]!;
      const y = field.positions[at * 3 + 1]!;
      const z = field.positions[at * 3 + 2]!;
      expect(Number.isFinite(x + y + z)).toBe(true);
      widest = Math.max(widest, Math.hypot(x, y, z));
      mean[0]! += x / field.count;
      mean[1]! += y / field.count;
      mean[2]! += z / field.count;
    }
    expect(widest).toBeLessThanOrEqual(1 + 1e-6);
    expect(widest).toBeGreaterThan(0.6);
    expect(Math.hypot(...mean)).toBeLessThan(0.2);
  });

  it('gathers round your stars’ knot at the middle', () => {
    let near = 0;
    for (let at = 0; at < field.count; at += 1)
      if (Math.hypot(field.positions[at * 3]!, field.positions[at * 3 + 1]!, field.positions[at * 3 + 2]!) < 0.1)
        near += 1;
    // A uniform ball would put a tenth of one per cent of its points there; the knot puts several times that.
    expect(near / field.count).toBeGreaterThan(0.005);
  });

  it('colours every point in the three light colours of a bubble, all of them used, and ranks each between 0 and 1', () => {
    const seen = new Set<string>();
    for (let at = 0; at < field.count; at += 1) {
      seen.add(
        `${field.colours[at * 3]!.toFixed(2)},${field.colours[at * 3 + 1]!.toFixed(2)},${field.colours[at * 3 + 2]!.toFixed(2)}`,
      );
      expect(field.ranks[at]!).toBeGreaterThanOrEqual(0);
      expect(field.ranks[at]!).toBeLessThan(1);
    }
    expect(seen.size).toBe(3);
  });

  it('has ranks spread evenly, so keeping those under a share keeps about that share of the points', () => {
    for (const share of [0.25, 0.5, 0.75]) {
      let kept = 0;
      for (let at = 0; at < field.count; at += 1) if (field.ranks[at]! <= share) kept += 1;
      expect(kept / field.count).toBeGreaterThan(share - 0.05);
      expect(kept / field.count).toBeLessThan(share + 0.05);
    }
  });
});
