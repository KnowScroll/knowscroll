import {
  ARRIVAL_FLASH,
  CUT_VEIL,
  cutStrength,
  decayed,
  decayEasing,
  FRIEND_TINT,
  middleOf,
  nameOpacity,
  SMALL_STAR_NAME_FROM,
  SMALL_STAR_NAME_FULL,
  NAME_LEAST,
  paleOpacity,
  shadedAt,
  smoothStep,
  tintRadius,
  vignetteOf,
} from './screen-effects';

const phone = { width: 390, height: 844 };

describe('the smooth step', () => {
  it('is 0 before its window, 1 after and half way through the middle', () => {
    expect(smoothStep(9, 13, 5)).toBe(0);
    expect(smoothStep(9, 13, 20)).toBe(1);
    expect(smoothStep(9, 13, 11)).toBeCloseTo(0.5, 10);
  });
});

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
  it('is 0.7 on a skip and 1 under reduced motion', () => {
    expect(cutStrength('skip')).toBe(0.7);
    expect(cutStrength('cut')).toBe(1);
  });

  it('lifts as 0.004 to the power of the seconds, and is gone in about 0.8 s', () => {
    expect(decayed(CUT_VEIL.base, 0.8)).toBeLessThan(0.013);
    expect(decayed(CUT_VEIL.base, 0)).toBe(1);
    // After a tenth of a second: 0.004^0.1 is about 0.576.
    expect(decayed(CUT_VEIL.base, 0.1)).toBeCloseTo(0.5757, 3);
  });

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

describe('the crossing’s arrival white', () => {
  it('decays as 0.03 to the power of the seconds: half in 0.2 s, under 0.01 by 1.3 s', () => {
    expect(ARRIVAL_FLASH.base).toBe(0.03);
    expect(decayed(ARRIVAL_FLASH.base, 0.2)).toBeCloseTo(0.496, 2);
    expect(decayed(ARRIVAL_FLASH.base, ARRIVAL_FLASH.seconds)).toBeLessThan(0.011);
    const ease = decayEasing(ARRIVAL_FLASH.base, ARRIVAL_FLASH.seconds);
    expect(1 - ease(0.2 / ARRIVAL_FLASH.seconds)).toBeCloseTo(0.496, 1);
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

describe('a friend’s tint', () => {
  it('is the mock’s teal, 0.55 in the middle to 0.12 at 0.7 of the diagonal', () => {
    expect(FRIEND_TINT).toEqual({ colour: '#0B3A44', centre: 0.55, edge: 0.12, reach: 0.7 });
    expect(tintRadius(phone)).toBeCloseTo(Math.hypot(390, 844) * 0.7, 6);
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
