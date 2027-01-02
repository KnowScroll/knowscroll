import { createLight } from './light';
import { SCENES, veil, type Moment } from './scenes';

const FRAME = 1 / 30;
const run = (light: ReturnType<typeof createLight>, seconds: number) => {
  let now = light.step(0);
  for (let passed = 0; passed < seconds - 1e-9; passed += FRAME) now = light.step(FRAME);
  return now;
};

describe('the light of a coming page', () => {
  it('follows the finger and goes back when it is let go', () => {
    const light = createLight();
    light.hold(5);
    expect(run(light, 1).pull).toBeCloseTo(1, 2);
    light.letGo();
    expect(run(light, 3).pull).toBeCloseTo(0, 2);
  });

  it('comes in over a second and a half, and says so once', () => {
    const light = createLight();
    const arrived = jest.fn();
    expect(run(light, 5).open).toBe(0);
    light.comeIn(arrived);
    expect(run(light, 1.4).open).toBeLessThan(1);
    expect(arrived).not.toHaveBeenCalled();
    expect(run(light, 1).open).toBe(1);
    expect(arrived).toHaveBeenCalledTimes(1);
  });

  it('goes back when the feature is switched off again, and can come in anew', () => {
    const light = createLight();
    const arrived = jest.fn();
    light.comeIn(arrived);
    run(light, 0.7);
    light.goBack();
    expect(run(light, 5).open).toBe(0);
    expect(arrived).not.toHaveBeenCalled();
    light.comeIn(arrived);
    expect(run(light, 2).open).toBe(1);
    expect(arrived).toHaveBeenCalledTimes(1);
  });
});

describe('the drawings', () => {
  const sizes = [
    [320, 480],
    [360, 692],
    [1280, 800],
  ] as const;
  const moments = sizes.flatMap(([width, height]) =>
    [0, 3.2, 700.4].flatMap((time) =>
      [0, 0.4, 1].flatMap((open) => [-1, 0, 1].map((pull): Moment => ({ width, height, time, open, pull }))),
    ),
  );

  // A canvas draws nothing, without a word, for a path or a gradient with a NaN in it; a negative radius throws.
  it.each(Object.entries(SCENES))('%s has only real numbers at every size and moment', (_, scene) => {
    for (const moment of moments) {
      const drawn = JSON.stringify([...scene(moment), veil(moment)]);
      expect(drawn).not.toMatch(/NaN|Infinity|null|"(r|radius|width)":-/);
    }
  });
});
