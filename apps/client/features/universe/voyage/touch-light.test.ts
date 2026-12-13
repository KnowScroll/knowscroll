import { LIGHT_RATE, stepLights, type Lights } from './touch-light';

describe('the light a touched place takes', () => {
  it('rises toward 1 for the touched place and does not pass it', () => {
    const lights: Lights = new Map();
    for (let frame = 0; frame < 60; frame += 1) stepLights(lights, 'star', 1 / 30, false);
    expect(lights.get('star')).toBeGreaterThan(0.99);
    expect(lights.get('star')).toBeLessThanOrEqual(1);
  });

  it('starts from nothing and takes a share of the way each frame, never all of it at once', () => {
    const lights: Lights = new Map();
    stepLights(lights, 'star', 1 / 30, false);
    expect(lights.get('star')).toBeCloseTo(LIGHT_RATE / 30, 9);
    expect(lights.get('star')!).toBeLessThan(1);
  });

  it('lets the old place fade as the new one rises, and says when the old one is dark', () => {
    const lights: Lights = new Map([['old', 1]]);
    expect(stepLights(lights, 'new', 1 / 30, false)).toEqual([]);
    expect(lights.get('old')!).toBeLessThan(1);
    expect(lights.get('new')!).toBeGreaterThan(0);
    let dropped: string[] = [];
    for (let frame = 0; frame < 90 && lights.has('old'); frame += 1) dropped = stepLights(lights, 'new', 1 / 30, false);
    expect(dropped).toEqual(['old']);
    expect(lights.has('old')).toBe(false);
  });

  it('holds nothing once nothing is touched and every share has gone', () => {
    const lights: Lights = new Map([['star', 1]]);
    for (let frame = 0; frame < 120; frame += 1) stepLights(lights, null, 1 / 30, false);
    expect(lights.size).toBe(0);
  });

  it('is a still state under reduced motion: 1 at once, and gone at once', () => {
    const lights: Lights = new Map();
    stepLights(lights, 'star', 0, true);
    expect(lights.get('star')).toBe(1);
    expect(stepLights(lights, null, 0, true)).toEqual(['star']);
    expect(lights.size).toBe(0);
  });
});
