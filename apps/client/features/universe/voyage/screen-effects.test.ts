import {
  CUT_VEIL,
  decayed,
  decayEasing,
  middleOf,
  nameOpacity,
  SMALL_STAR_NAME_FROM,
  SMALL_STAR_NAME_FULL,
  NAME_LEAST,
  paleOpacity,
  shadedAt,
  vignetteOf,
} from './screen-effects';

const phone = { width: 390, height: 844 };

describe('the edges of the sky closing in', () => {
  it('is clear to 0.34 of the shorter side and darkest at 0.62 of the diagonal', () => {
    const vignette = vignetteOf(phone, false);
    expect(vignette.innerRadius).toBeCloseTo(390 * 0.34, 6);
    expect(vignette.outerRadius).toBeCloseTo(Math.hypot(390, 844) * 0.62, 6);
    expect(vignette.clearShare).toBeCloseTo(vignette.innerRadius / vignette.outerRadius, 10);
    expect(vignette.clearShare).toBeGreaterThan(0);
    expect(vignette.clearShare).toBeLessThan(1);
  });

  it('is centred where the universe rests: a little above the middle of a phone, right of it on a desktop', () => {
    expect(middleOf(phone, false)).toEqual({ x: 195, y: 844 * 0.45 });
    expect(middleOf({ width: 1200, height: 800 }, true)).toEqual({ x: 636, y: 400 });
  });
});

describe('the dark veil over a cut', () => {
  it('is eased so that a timing from the strength to 0 follows that curve and ends on 0', () => {
    const ease = decayEasing(CUT_VEIL.base, CUT_VEIL.seconds);
    expect(ease(0)).toBe(0);
    expect(ease(1)).toBe(1);
    for (const second of [0.1, 0.25, 0.5, 0.7]) {
      const left = 1 - ease(second / CUT_VEIL.seconds);
      // Shifted a hair so that it ends on 0: within 0.015 of the prototype's curve.
      expect(Math.abs(left - decayed(CUT_VEIL.base, second))).toBeLessThan(0.015);
    }
    let before = 0;
    for (let step = 1; step <= 20; step += 1) {
      const now = ease(step / 20);
      expect(now).toBeGreaterThan(before);
      before = now;
    }
  });
});

describe('the pale veil of landing', () => {
  it('is half of the entry, which the controller keeps between 0 and 0.55', () => {
    expect(paleOpacity(0)).toBe(0);
    expect(paleOpacity(0.55)).toBeCloseTo(0.275, 10);
    expect(paleOpacity(0.3)).toBeCloseTo(0.15, 10);
    expect(paleOpacity(-1)).toBe(0);
    expect(paleOpacity(3)).toBeCloseTo(0.275, 10);
  });
});

describe('the shades behind the chrome', () => {
  it('are drawn at the star and beyond, and not at the planet or the ground', () => {
    expect(shadedAt('star')).toBe(true);
    expect(shadedAt('universe')).toBe(true);
    expect(shadedAt('outer')).toBe(true);
    expect(shadedAt('planet')).toBe(false);
    expect(shadedAt('ground')).toBe(false);
  });
});

describe('a name’s light by the size of what it names', () => {
  it('brings a planet’s name in from 9 to 13 points across (4.5 to 6.5 of radius)', () => {
    expect(nameOpacity('planet', 4)).toBe(0);
    expect(nameOpacity('planet', 4.5)).toBe(0);
    expect(nameOpacity('planet', 5.5)).toBeCloseTo(0.5, 10);
    expect(nameOpacity('planet', 6.5)).toBe(1);
    expect(nameOpacity('planet', 40)).toBe(1);
  });

  it('brings a star’s in from 2 to 4 across at a stop that names its stars however small, and still takes it out from 58', () => {
    expect(SMALL_STAR_NAME_FROM).toBeLessThan(SMALL_STAR_NAME_FULL);
    expect(SMALL_STAR_NAME_FULL).toBeLessThan(8);
    // A sun 5 points across: unnamed by the usual rule, named in full at a cluster.
    expect(nameOpacity('system', 2.5)).toBe(0);
    expect(nameOpacity('system', 2.5, true)).toBe(1);
    expect(nameOpacity('system', 0.5, true)).toBe(0);
    expect(nameOpacity('system', 1.5, true)).toBeCloseTo(0.5, 10);
    // Out again as the camera comes onto it: half at 69 across, gone past 80.
    expect(nameOpacity('system', 34.5, true)).toBeCloseTo(0.5, 10);
    expect(nameOpacity('system', 45, true)).toBe(0);
    // A planet's and anything else's are as they were.
    expect(nameOpacity('planet', 4, true)).toBe(nameOpacity('planet', 4));
    expect(nameOpacity('region', 1, true)).toBe(1);
  });

  it('brings a star’s in from 8 to 13 across and takes it out again from 58 to 80', () => {
    expect(nameOpacity('system', 3)).toBe(0);
    expect(nameOpacity('system', 6.5)).toBe(1);
    expect(nameOpacity('system', 20)).toBe(1);
    expect(nameOpacity('system', 29)).toBe(1);
    expect(nameOpacity('system', 34.5)).toBeGreaterThan(0.2);
    expect(nameOpacity('system', 34.5)).toBeLessThan(0.8);
    expect(nameOpacity('system', 40)).toBe(0);
    expect(nameOpacity('system', 400)).toBe(0);
  });

  it('rises smoothly: each step of a body’s size gives at least as much light, never a jump', () => {
    let before = 0;
    for (let radius = 3; radius <= 7; radius += 0.1) {
      const now = nameOpacity('planet', radius);
      expect(now).toBeGreaterThanOrEqual(before);
      expect(now - before).toBeLessThan(0.25);
      before = now;
    }
  });

  it('leaves a region, a room and dust as they are', () => {
    expect(nameOpacity('region', 0)).toBe(1);
    expect(nameOpacity('station', 0)).toBe(1);
    expect(nameOpacity('dust', 0)).toBe(1);
  });

  it('has a cut-off under which a name is not drawn', () => {
    expect(NAME_LEAST).toBeGreaterThan(0);
    expect(nameOpacity('planet', 4.6)).toBeLessThan(NAME_LEAST);
  });
});
