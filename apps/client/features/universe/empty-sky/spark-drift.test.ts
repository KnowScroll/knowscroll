import {
  AT_REST,
  BREATH,
  DRIFT_PERIOD_MS,
  DRIFT_REACH,
  driftAt,
  driftFrames,
  INNER,
  SPARK_PHASES,
  sparkPoints,
} from './spark-drift';

describe('how the sparks drift', () => {
  it('takes a slow turn of the clock, so a tap on a spark is never chasing it', () => {
    expect(DRIFT_PERIOD_MS).toBeGreaterThanOrEqual(10_000);
    expect(DRIFT_REACH.x).toBeLessThan(12);
    expect(DRIFT_REACH.y).toBeLessThan(12);
  });

  it('starts each of the three sparks at its own point of the turn', () => {
    expect(SPARK_PHASES).toHaveLength(3);
    expect(new Set(SPARK_PHASES).size).toBe(3);
    expect(driftAt(SPARK_PHASES[0]!, 0.3)).not.toEqual(driftAt(SPARK_PHASES[1]!, 0.3));
  });

  it('stays within its reach and its breath for the whole turn', () => {
    for (const phase of SPARK_PHASES)
      for (let step = 0; step <= 200; step++) {
        const drift = driftAt(phase, step / 200);
        expect(Math.abs(drift.dx)).toBeLessThanOrEqual(DRIFT_REACH.x + 1e-9);
        expect(Math.abs(drift.dy)).toBeLessThanOrEqual(DRIFT_REACH.y + 1e-9);
        expect(drift.scale).toBeGreaterThanOrEqual(1 - BREATH.size - 1e-9);
        expect(drift.scale).toBeLessThanOrEqual(1 + BREATH.size + 1e-9);
        expect(drift.glow).toBeGreaterThan(0);
      }
  });

  it('closes its loop: the end of the turn is the start', () => {
    for (const phase of SPARK_PHASES) {
      const start = driftAt(phase, 0);
      const end = driftAt(phase, 1);
      for (const part of ['dx', 'dy', 'scale', 'glow'] as const) expect(end[part]).toBeCloseTo(start[part], 9);
    }
  });

  it('samples keyframes evenly, the last equal to the first', () => {
    const frames = driftFrames(SPARK_PHASES[1]!, 'dx');
    expect(frames.inputRange[0]).toBe(0);
    expect(frames.inputRange.at(-1)).toBe(1);
    expect(frames.outputRange).toHaveLength(frames.inputRange.length);
    expect(frames.outputRange.at(-1)).toBe(frames.outputRange[0]);
  });

  it('leaves a spark at rest, drawn as it is, when nothing moves', () => {
    expect(AT_REST).toEqual({ dx: 0, dy: 0, scale: 1, glow: 1 });
  });

  it('draws the prototype star: eight points, alternately the radius and a little over a quarter of it', () => {
    const points = sparkPoints(12)
      .split(' ')
      .map((pair) => pair.split(',').map(Number) as [number, number]);
    expect(points).toHaveLength(8);
    points.forEach(([x, y], n) => expect(Math.hypot(x, y)).toBeCloseTo(n % 2 === 0 ? 12 : 12 * INNER, 1));
  });
});
