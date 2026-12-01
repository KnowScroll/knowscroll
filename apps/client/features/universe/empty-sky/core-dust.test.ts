import { SPECKS, speckAt, speckColour, speckFrames, speckRadius, speckStill } from './core-dust';

describe('the dust falling into a stirring core', () => {
  it('falls from far out to just outside the core, and is unseen at both ends', () => {
    const far = speckAt(0, 0, 40);
    const near = speckAt(0, 1, 40);
    expect(Math.hypot(far.x, far.y)).toBeGreaterThan(Math.hypot(near.x, near.y) * 3);
    expect(Math.hypot(near.x, near.y)).toBeGreaterThan(20);
    expect(far.opacity).toBe(0);
    expect(near.opacity).toBe(0);
    expect(speckAt(0, 0.5, 40).opacity).toBeCloseTo(0.8, 5);
  });

  it('gives every speck keyframes the animation can follow: rising inputs from 0 to 1, one value each', () => {
    for (let index = 0; index < SPECKS; index++)
      for (const value of ['x', 'y', 'opacity'] as const) {
        const { inputRange, outputRange } = speckFrames(index, 40, value);
        expect(inputRange[0]).toBe(0);
        expect(inputRange[inputRange.length - 1]).toBe(1);
        expect(outputRange).toHaveLength(inputRange.length);
        for (let step = 1; step < inputRange.length; step++)
          expect(inputRange[step]!).toBeGreaterThanOrEqual(inputRange[step - 1]!);
      }
  });

  it('wraps unseen: where a speck jumps from the core back out, it is invisible on both sides', () => {
    for (let index = 0; index < SPECKS; index++) {
      const { inputRange, outputRange } = speckFrames(index, 40, 'opacity');
      for (let step = 1; step < inputRange.length; step++)
        if (inputRange[step] === inputRange[step - 1]) {
          expect(outputRange[step - 1]!).toBeLessThan(0.01);
          expect(outputRange[step]!).toBe(0);
        }
    }
  });

  it('stands still under reduced motion where the clock starts it, and scales with the core', () => {
    const frames = speckFrames(3, 40, 'x');
    expect(speckStill(3, 40).x).toBeCloseTo(frames.outputRange[0]!, 5);
    expect(speckRadius(10)).toBe(0.6);
    expect(speckRadius(40)).toBeCloseTo(1.2, 5);
    expect(new Set(Array.from({ length: SPECKS }, (_, index) => speckColour(index))).size).toBe(2);
  });
});
