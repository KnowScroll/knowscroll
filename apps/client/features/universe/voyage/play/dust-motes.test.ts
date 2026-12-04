import {
  createMotes,
  HOME_SPRING,
  MAX_DT,
  MOTE_COLOURS,
  MOTE_COUNT,
  resetMotes,
  stepMotes,
  STIR_REACH,
  type MotePoint,
  type Motes,
} from './dust-motes';

const FRAME = 1 / 60;
const FINGER: MotePoint = { x: 200, y: 300 };

/** Mote 0 sits `gap` points right of the finger; every other mote is off screen. */
function onlyMoteZeroAt(gap: number): (index: number) => MotePoint | null {
  return (index) => (index === 0 ? { x: FINGER.x + gap, y: FINGER.y } : null);
}

function run(motes: Motes, seconds: number, stir: MotePoint | null, screenOf: (i: number) => MotePoint | null): void {
  for (let t = 0; t < seconds; t += FRAME) stepMotes(motes, FRAME, stir, screenOf);
}

function farthest(motes: Motes): number {
  let far = 0;
  for (let i = 0; i < motes.count; i++) {
    far = Math.max(far, Math.hypot(motes.offset[i * 2]!, motes.offset[i * 2 + 1]!));
  }
  return far;
}

describe('creating the motes', () => {
  it('makes 150 motes by default', () => {
    const motes = createMotes('sky');
    expect(MOTE_COUNT).toBe(150);
    expect(motes.count).toBe(150);
    expect(motes.homes).toHaveLength(450);
    expect(motes.colours).toHaveLength(150);
    expect(motes.sizes).toHaveLength(150);
    expect(motes.offset).toHaveLength(300);
    expect(motes.velocity).toHaveLength(300);
  });

  it('gives the same motes for the same seed and other motes for another seed', () => {
    const a = createMotes('sky');
    const b = createMotes('sky');
    const c = createMotes('night');
    expect(Array.from(a.homes)).toEqual(Array.from(b.homes));
    expect(Array.from(a.colours)).toEqual(Array.from(b.colours));
    expect(Array.from(a.sizes)).toEqual(Array.from(b.sizes));
    expect(Array.from(a.homes)).not.toEqual(Array.from(c.homes));
  });

  it('puts every home on the unit disc with a height and size in range', () => {
    const motes = createMotes('sky');
    for (let i = 0; i < motes.count; i++) {
      expect(Math.hypot(motes.homes[i * 3]!, motes.homes[i * 3 + 1]!)).toBeLessThanOrEqual(1 + 1e-6);
      expect(Math.abs(motes.homes[i * 3 + 2]!)).toBeLessThanOrEqual(0.5);
      expect(motes.sizes[i]!).toBeGreaterThanOrEqual(0.6 - 1e-6);
      expect(motes.sizes[i]!).toBeLessThanOrEqual(1.8 + 1e-6);
    }
  });

  it('spreads the homes over the disc, not into the middle', () => {
    const motes = createMotes('sky', 1000);
    let outer = 0;
    for (let i = 0; i < motes.count; i++) {
      if (Math.hypot(motes.homes[i * 3]!, motes.homes[i * 3 + 1]!) > Math.SQRT1_2) outer += 1;
    }
    // Area-uniform: half the area lies beyond radius 1/sqrt(2).
    expect(outer).toBeGreaterThan(430);
    expect(outer).toBeLessThan(570);
  });

  it('colours the motes roughly 40, 34 and 26 percent white, pink and violet', () => {
    const motes = createMotes('sky', 3000);
    const counts = [0, 0, 0];
    for (const colour of motes.colours) counts[colour] = (counts[colour] ?? 0) + 1;
    expect(counts[0]! / 3000).toBeGreaterThan(0.35);
    expect(counts[0]! / 3000).toBeLessThan(0.45);
    expect(counts[1]! / 3000).toBeGreaterThan(0.29);
    expect(counts[1]! / 3000).toBeLessThan(0.39);
    expect(counts[2]! / 3000).toBeGreaterThan(0.21);
    expect(counts[2]! / 3000).toBeLessThan(0.31);
    expect(MOTE_COLOURS).toEqual(['#FFF4FF', '#FF7AD9', '#C58BFF']);
  });

  it('starts every mote at home and at rest', () => {
    const motes = createMotes('sky');
    expect(farthest(motes)).toBe(0);
    expect(Math.max(...motes.velocity)).toBe(0);
  });
});

describe('stirring', () => {
  it('pulls a near mote round the finger', () => {
    const motes = createMotes('sky', 3);
    const gap = 50;
    run(motes, 0.25, FINGER, onlyMoteZeroAt(gap));
    const dx = motes.offset[0]!;
    const dy = motes.offset[1]!;
    expect(Math.hypot(dx, dy)).toBeGreaterThan(1);
    // The mote started at (gap, 0) from the finger; going round it has a sideways component:
    // the cross product of that radius with the displacement is not zero, and is negative here.
    expect(gap * dy).toBeLessThan(0);
    // And it is also drawn in toward the finger.
    expect(dx).toBeLessThan(0);
  });

  it('leaves a mote beyond the reach alone', () => {
    const motes = createMotes('sky', 3);
    run(motes, 0.5, FINGER, onlyMoteZeroAt(STIR_REACH + 50));
    expect(motes.offset[0]).toBe(0);
    expect(motes.offset[1]).toBe(0);
  });

  it('leaves a mote under the finger alone, since it has no direction', () => {
    const motes = createMotes('sky', 3);
    run(motes, 0.5, FINGER, onlyMoteZeroAt(1));
    expect(motes.offset[0]).toBe(0);
  });

  it('leaves a mote with no screen point unstirred', () => {
    const motes = createMotes('sky', 3);
    run(motes, 0.5, FINGER, () => null);
    expect(farthest(motes)).toBe(0);
  });

  it('keeps feeling the stir from where a swept mote now is', () => {
    const swept = createMotes('sky', 1);
    const sweptOnce = createMotes('sky', 1);
    const screenOf = onlyMoteZeroAt(40);
    // One long call (several sub-steps) against the same time in single-frame calls: close, because
    // both follow the mote's displacement.
    stepMotes(swept, MAX_DT, FINGER, screenOf);
    for (let i = 0; i < 6; i++) stepMotes(sweptOnce, MAX_DT / 6, FINGER, screenOf);
    expect(Math.hypot(swept.offset[0]!, swept.offset[1]!)).toBeGreaterThan(0.5);
    expect(Math.hypot(swept.offset[0]! - sweptOnce.offset[0]!, swept.offset[1]! - sweptOnce.offset[1]!)).toBeLessThan(
      Math.hypot(swept.offset[0]!, swept.offset[1]!),
    );
  });
});

describe('coming home', () => {
  it('springs every mote home once the finger lifts, and then reports rest', () => {
    const motes = createMotes('sky', 5);
    const near = (index: number): MotePoint => ({ x: FINGER.x + 30 + index * 10, y: FINGER.y + index * 5 });
    run(motes, 0.6, FINGER, near);
    expect(farthest(motes)).toBeGreaterThan(1);
    expect(stepMotes(motes, FRAME, FINGER, near)).toBe(true);

    let moving = true;
    let seconds = 0;
    while (moving && seconds < 30) {
      moving = stepMotes(motes, FRAME, null, near);
      seconds += FRAME;
    }
    expect(moving).toBe(false);
    expect(seconds).toBeLessThan(20);
    expect(farthest(motes)).toBeLessThan(0.05);
  });

  it('reports movement while the finger is down even if nothing is near', () => {
    const motes = createMotes('sky', 3);
    expect(stepMotes(motes, FRAME, FINGER, () => null)).toBe(true);
    expect(stepMotes(motes, FRAME, null, () => null)).toBe(false);
  });

  it('pulls a displaced mote back toward home', () => {
    const motes = createMotes('sky', 1);
    motes.offset[0] = 20;
    stepMotes(motes, FRAME, null, () => null);
    expect(motes.offset[0]).toBeLessThan(20);
    expect(motes.velocity[0]!).toBeCloseTo(-HOME_SPRING * 20 * FRAME, 3);
  });
});

describe('a stalled frame', () => {
  it('keeps every displacement finite and small', () => {
    const motes = createMotes('sky', 20);
    const crowd = (index: number): MotePoint => ({ x: FINGER.x + 10 + index * 5, y: FINGER.y - index * 3 });
    for (let i = 0; i < 5; i++) stepMotes(motes, 1, FINGER, crowd);
    for (const value of motes.offset) expect(Number.isFinite(value)).toBe(true);
    for (const value of motes.velocity) expect(Number.isFinite(value)).toBe(true);
    expect(farthest(motes)).toBeLessThan(300);
  });

  it('treats a negative or zero dt as no time passing', () => {
    const motes = createMotes('sky', 3);
    stepMotes(motes, -1, FINGER, onlyMoteZeroAt(50));
    stepMotes(motes, 0, FINGER, onlyMoteZeroAt(50));
    expect(farthest(motes)).toBe(0);
  });
});

describe('resetting', () => {
  it('puts every mote home at rest', () => {
    const motes = createMotes('sky', 5);
    run(motes, 0.4, FINGER, (index) => ({ x: FINGER.x + 20 + index * 8, y: FINGER.y }));
    expect(farthest(motes)).toBeGreaterThan(0);
    resetMotes(motes);
    expect(Math.max(...motes.offset.map(Math.abs))).toBe(0);
    expect(Math.max(...motes.velocity.map(Math.abs))).toBe(0);
    expect(stepMotes(motes, FRAME, null, () => null)).toBe(false);
  });
});
