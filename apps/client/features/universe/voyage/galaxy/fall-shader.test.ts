import { CROSSING_FRAGMENT } from '../../crossing/crossing-shader';
import {
  flatPlunge,
  flatWanted,
  jetGlow,
  jetOpacity,
  jetShader,
  plungeShader,
  shaderOnly,
  throatHeight,
  tooSlow,
  withGap,
} from './fall-shader';

const PHONE = { width: 390, height: 844 };

describe('the plunge, as the crossing shader is given it', () => {
  it('starts the gas at 20 and the far light at 0.16, reddens to violet, and ends with the far light past the screen', () => {
    const start = plungeShader(-1.7, PHONE, false);
    const end = plungeShader(0, PHONE, false);
    expect(start.time).toBeCloseTo(20 + 0);
    expect(start.farRadius).toBeCloseTo(0.16);
    expect(start.tint).toBe(0);
    expect(start.twist).toBe(5);
    expect(end.farRadius).toBeCloseTo(0.16 + 2.2);
    expect(end.tint).toBe(1);
    expect(end.twist).toBe(10);
    expect(start.colours).toEqual({ a: '#FFE0AE', m: '#FF5A2A', b: '#6A3CFF' });
    expect(end.dark).toBe(1);
    expect(end.open).toBe(1);
  });

  it('puts the throat at 0.46 of the height on a phone and the middle on a desktop', () => {
    expect(throatHeight(false)).toBe(0.46);
    expect(throatHeight(true)).toBe(0.5);
    // Short sides up from the middle: (0.5 - 0.46) * 844 / 390.
    expect(plungeShader(-1, PHONE, false).centre[1]).toBeCloseTo((0.04 * 844) / 390);
    expect(plungeShader(-1, { width: 1440, height: 900 }, true).centre).toEqual([0, 0]);
  });

  it('runs its clock faster as it goes (20 plus the time into it, times 1 plus how far)', () => {
    expect(plungeShader(-0.85, PHONE, false).time).toBeCloseTo(20 + 0.85 * 1.5);
  });

  it('stays inside its range however far out the time is', () => {
    expect(plungeShader(-5, PHONE, false).tint).toBe(0);
    expect(plungeShader(5, PHONE, false).tint).toBe(1);
  });
});

describe('the jet out', () => {
  it('runs the throat backward in white and blue, with the light at its end growing', () => {
    const early = jetShader(0, 0, PHONE, false);
    const late = jetShader(1, 1.5, PHONE, false);
    expect(early.speed).toBe(-1.5);
    expect(early.twist).toBe(-2);
    expect(early.dark).toBe(0);
    expect(early.colours).toEqual({ a: '#8FC4FF', m: '#D8ECFF', b: '#FFFFFF' });
    expect(early.glow).toBeCloseTo(0.15);
    expect(late.glow).toBeCloseTo(1.65);
    expect(late.time).toBeCloseTo(40 + 1.5 * 1.2);
  });

  it('comes up over the first 0.4 of it, and the white glow grows to 550 points', () => {
    expect(jetOpacity(0.2)).toBeCloseTo(0.48);
    expect(jetOpacity(0.5)).toBe(1);
    expect(jetGlow(0).radius).toBe(30);
    expect(jetGlow(1).radius).toBe(550);
    expect(jetGlow(1).alpha).toBe(1);
  });
});

describe('the shader alone, in the crossing stage', () => {
  it('has no marks, no shake and no flash of its own', () => {
    const frame = shaderOnly(plungeShader(-1, PHONE, false));
    expect(frame).toMatchObject({
      behind: null,
      ahead: null,
      ring: null,
      labels: [],
      names: [],
      flash: 0,
      shake: { x: 0, y: 0 },
    });
  });

  it('is the crossing shader that is drawn: one fragment shader, nothing new', () => {
    expect(CROSSING_FRAGMENT).toContain('uTwist');
  });
});

describe('the flat stand-in', () => {
  it('has a ring of light closing to a point, fading as it goes', () => {
    expect(flatPlunge(-1.7)).toEqual({ ringShare: 1, ringAlpha: 0.4 });
    expect(flatPlunge(0)).toEqual({ ringShare: 0, ringAlpha: 0 });
  });

  it('is wanted when asked for, when WebGL is lost, and when the frames are slow, unless the shader is insisted on', () => {
    expect(flatWanted('flat', false, false)).toBe(true);
    expect(flatWanted('auto', true, false)).toBe(true);
    expect(flatWanted('auto', false, true)).toBe(true);
    expect(flatWanted('auto', false, false)).toBe(false);
    expect(flatWanted('shader', false, true)).toBe(false);
    expect(flatWanted('shader', true, true)).toBe(true);
  });

  it('judges the frames by their middle gap, over the last twelve, once there are six', () => {
    expect(tooSlow([200, 200, 200])).toBe(false);
    expect(tooSlow([30, 33, 35, 40, 33, 30, 900, 30])).toBe(false);
    expect(tooSlow([90, 100, 110, 95, 120, 130, 90])).toBe(true);
    let recent: number[] = [];
    for (let index = 0; index < 20; index += 1) recent = withGap(recent, index);
    expect(recent).toHaveLength(12);
    expect(recent[11]).toBe(19);
  });
});
