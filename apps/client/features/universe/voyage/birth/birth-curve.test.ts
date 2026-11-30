import {
  BIRTH_SECONDS,
  BURST_ENDS_AT,
  BURST_REACH,
  PLATE_COUNT,
  PLANET_STARTS_AT,
  REDUCED_CUT,
  SHARDS,
  SKIP_TO,
  SPARK_COUNT,
  birthCurve,
  burstDone,
  coreOpacity,
  coreShown,
  plateAt,
  planetAloneScale,
  planetScale,
  sparkAt,
  sunScale,
} from './birth-curve';

const series = (from: number, to: number, step = 0.05): number[] => {
  const out: number[] = [];
  for (let t = from; t <= to + 1e-9; t += step) out.push(t);
  return out;
};

describe('the birth curve', () => {
  it('has the prototype times', () => {
    expect(BIRTH_SECONDS).toBe(5.2);
    expect(SKIP_TO).toBe(4.6);
    expect(PLANET_STARTS_AT).toBe(2.6);
    expect(REDUCED_CUT).toBe(1.3);
    // Reduced motion cuts with the shell well open and the flash at its height, so the cut hides behind the light.
    expect(birthCurve(REDUCED_CUT).open).toBeGreaterThan(0.7);
    expect(birthCurve(REDUCED_CUT).flash).toBeGreaterThan(0.95);
  });

  it('gathers over 1.15 s, the core shrinking by 9 %, and is at rest at t = 0', () => {
    const start = birthCurve(0);
    expect(start).toMatchObject({ gather: 0, open: 0, hot: 0, flash: 0, energy: 2, scale: 1 });
    const gathered = birthCurve(1.15);
    expect(gathered.gather).toBeCloseTo(1);
    expect(gathered.scale).toBeCloseTo(0.91);
    expect(gathered.energy).toBeCloseTo(2.9);
    expect(gathered.open).toBeCloseTo(0.06);
    expect(gathered.plates).toBeCloseTo(0);
    expect(birthCurve(1.5).plates).toBeCloseTo(0.35);
  });

  it('opens the shell from 1.15 to 1.6 s and is fully open after', () => {
    expect(birthCurve(1.0).open).toBeLessThan(0.06);
    expect(birthCurve(1.6).open).toBeCloseTo(1);
    expect(birthCurve(3).open).toBe(1);
    const opens = series(1.15, 1.6).map((t) => birthCurve(t).open);
    expect(opens).toEqual([...opens].sort((a, b) => a - b));
  });

  it('blazes the seams 0.95 to 1.25 s, flashes 1.08 to 1.28 s and has both gone by 2.7 and 2.3 s', () => {
    expect(birthCurve(0.9).hot).toBe(0);
    expect(birthCurve(1.25).hot).toBeCloseTo(1);
    expect(birthCurve(2.7).hot).toBeCloseTo(0);
    expect(birthCurve(1.05).flash).toBe(0);
    expect(birthCurve(1.3).flash).toBeCloseTo(1);
    expect(birthCurve(2.3).flash).toBeCloseTo(0);
    expect(birthCurve(5.2).flash).toBe(0);
  });

  it('has shafts that burst as the shell opens and end by 2.8 s', () => {
    expect(birthCurve(0).rays).toBeCloseTo(1.25);
    expect(birthCurve(1.3).rays).toBeGreaterThan(birthCurve(0.6).rays);
    expect(birthCurve(2.8).rays).toBeCloseTo(0);
  });

  it('draws the core only before 1.62 s, fading it out just ahead of that', () => {
    expect(coreShown(1.61)).toBe(true);
    expect(coreShown(1.62)).toBe(false);
    expect(coreOpacity(1.3)).toBe(1);
    expect(coreOpacity(1.62)).toBe(0);
    const fade = series(1.4, 1.62, 0.02).map(coreOpacity);
    expect(fade).toEqual([...fade].sort((a, b) => b - a));
  });
});

describe('the shell of plates and the sparks', () => {
  it('has 44 plates and 70 sparks, directions on the unit sphere, spread over both halves', () => {
    expect(SHARDS.plates).toHaveLength(PLATE_COUNT);
    expect(SHARDS.sparks).toHaveLength(SPARK_COUNT);
    for (const one of [...SHARDS.plates, ...SHARDS.sparks]) expect(Math.hypot(one.x, one.y, one.z)).toBeCloseTo(1);
    expect(SHARDS.plates.filter((plate) => plate.z > 0).length).toBeGreaterThan(15);
    expect(SHARDS.plates.filter((plate) => plate.z <= 0).length).toBeGreaterThan(15);
  });

  it('keeps every plate and spark in the prototype ranges, with six corners a plate', () => {
    for (const plate of SHARDS.plates) {
      expect(plate.speed).toBeGreaterThanOrEqual(0.7);
      expect(plate.speed).toBeLessThan(1.8);
      expect(plate.size).toBeGreaterThanOrEqual(0.045);
      expect(plate.size).toBeLessThan(0.115);
      expect(plate.corners).toHaveLength(6);
      for (const corner of plate.corners) expect(corner.reach).toBeGreaterThanOrEqual(0.7);
    }
    for (const spark of SHARDS.sparks) {
      expect(spark.speed).toBeGreaterThanOrEqual(1.6);
      expect(spark.speed).toBeLessThan(4.2);
      expect(spark.size).toBeGreaterThanOrEqual(0.6);
      expect(spark.life).toBeGreaterThanOrEqual(0.8);
      expect(spark.life).toBeLessThan(2);
    }
  });

  it('is the same on every device: the seed pins the shell', () => {
    const sum = SHARDS.plates.reduce((all, plate) => all + plate.speed + plate.size + plate.spin + plate.turn, 0);
    const sparks = SHARDS.sparks.reduce((all, spark) => all + spark.speed + spark.size + spark.life, 0);
    expect(sum.toFixed(4)).toBe('176.0048');
    expect(sparks.toFixed(4)).toBe('395.7481');
  });

  it('shows no plate before the shell opens or after the burst ends, and sits on the core as it opens', () => {
    const plate = SHARDS.plates[3]!;
    expect(plateAt(plate, 44, 1.14)).toBeNull();
    expect(plateAt(plate, 44, BURST_ENDS_AT + 0.01)).toBeNull();
    const first = plateAt(plate, 44, 1.15)!;
    expect(Math.hypot(first.dx, first.dy)).toBeGreaterThan(44 * 0.9);
    expect(Math.hypot(first.dx, first.dy)).toBeLessThan(44 * 1.2);
    expect(first.opacity).toBeGreaterThan(0.7);
    expect(first.heat).toBe(1);
  });

  it('flies a plate outwards, slowing, and fades it to nothing', () => {
    const plate = SHARDS.plates[10]!;
    const away = series(1.2, 3.2, 0.2).map((t) => {
      const at = plateAt(plate, 44, t);
      return at === null ? Infinity : Math.hypot(at.dx, at.dy);
    });
    for (let index = 1; index < away.length; index++) expect(away[index]!).toBeGreaterThan(away[index - 1]! - 1e-9);
    const early = plateAt(plate, 44, 1.65)!;
    const late = plateAt(plate, 44, 3.9)!;
    expect(late.opacity).toBeLessThan(early.opacity);
    expect(late.size).toBeLessThan(early.size * 1.2);
    expect(plateAt(plate, 44, 1.5)!.heat).toBeGreaterThan(plateAt(plate, 44, 2.4)!.heat);
  });

  it('dims a plate behind the core by a quarter, and points its lit side at the core', () => {
    const back = SHARDS.plates.find((plate) => plate.z < -0.5)!;
    const front = SHARDS.plates.find((plate) => plate.z > 0.5)!;
    expect(plateAt(back, 44, 1.2)!.opacity).toBeLessThanOrEqual(0.75);
    expect(plateAt(front, 44, 1.2)!.opacity).toBeGreaterThan(0.75);
    const at = plateAt(front, 44, 2)!;
    expect(Math.cos(at.toward)).toBeCloseTo(-at.dx / Math.hypot(at.dx, at.dy));
  });

  it('scales what a plate does with the core, so a core of 88 is the same picture twice as large', () => {
    const plate = SHARDS.plates[7]!;
    const small = plateAt(plate, 44, 2)!;
    const large = plateAt(plate, 88, 2)!;
    expect(large.dx).toBeCloseTo(small.dx * 2);
    expect(large.dy).toBeCloseTo(small.dy * 2);
    expect(large.size).toBeCloseTo(small.size * 2);
  });

  it('lives a spark only as long as its own life from the opening', () => {
    const spark = SHARDS.sparks[0]!;
    expect(sparkAt(spark, 44, 1.14)).toBeNull();
    const born = sparkAt(spark, 44, 1.15)!;
    expect(born.opacity).toBeCloseTo(0.85);
    expect(sparkAt(spark, 44, 1.15 + spark.life - 0.01)!.opacity).toBeLessThan(0.05);
    expect(sparkAt(spark, 44, 1.15 + spark.life + 0.001)).toBeNull();
    expect(SHARDS.sparks.every((one) => sparkAt(one, 44, 1.15 + 2.01) === null)).toBe(true);
  });

  it('is all gone when the burst ends, and the picture box holds every plate and spark at rest', () => {
    expect(burstDone(BURST_ENDS_AT - 0.01)).toBe(false);
    expect(burstDone(BURST_ENDS_AT)).toBe(true);
    expect(BURST_ENDS_AT).toBeCloseTo(4.55);
    let farthest = 0;
    for (const t of series(1.15, BURST_ENDS_AT, 0.05)) {
      for (const plate of SHARDS.plates) {
        const at = plateAt(plate, 1, t);
        if (at) farthest = Math.max(farthest, Math.hypot(at.dx, at.dy) + at.size * 1.2);
      }
      for (const spark of SHARDS.sparks) {
        const at = sparkAt(spark, 1, t);
        if (at) farthest = Math.max(farthest, Math.hypot(at.dx, at.dy) + at.size);
      }
    }
    expect(BURST_REACH).toBeGreaterThanOrEqual(farthest);
  });
});

describe('the new sun and the first planet', () => {
  it('has no sun before the system is made at 1.25 s, then grows it to full over 1.5 s, easing in and out', () => {
    expect(sunScale(0)).toBe(0);
    expect(sunScale(1.25)).toBe(0);
    expect(sunScale(1.25 + 0.75)).toBeCloseTo(0.5);
    expect(sunScale(2.75)).toBe(1);
    expect(sunScale(BIRTH_SECONDS)).toBe(1);
    // Slow at both ends: in the first tenth of its time it has grown less than a tenth.
    expect(sunScale(1.25 + 0.15)).toBeLessThan(0.1);
    expect(sunScale(2.75 - 0.15)).toBeGreaterThan(0.9);
    const growth = series(1.25, 2.75).map(sunScale);
    expect(growth).toEqual([...growth].sort((a, b) => a - b));
  });

  it('starts the first planet when the sun is nearly full, and has it whole before a skip lands', () => {
    expect(sunScale(PLANET_STARTS_AT)).toBeGreaterThan(0.95);
    expect(planetScale(PLANET_STARTS_AT)).toBe(0);
    expect(planetScale(PLANET_STARTS_AT + 1.4)).toBe(1);
    expect(planetScale(SKIP_TO)).toBe(1);
    expect(sunScale(SKIP_TO)).toBe(1);
    expect(planetScale(PLANET_STARTS_AT + 0.3)).toBeGreaterThan(0.2);
  });

  it('grows a planet alone in a system from t = 0 to 1.4 s', () => {
    expect(planetAloneScale(-1)).toBe(0);
    expect(planetAloneScale(0)).toBe(0);
    expect(planetAloneScale(0.7)).toBeGreaterThan(0.5);
    expect(planetAloneScale(1.4)).toBe(1);
    expect(planetAloneScale(9)).toBe(1);
  });
});
