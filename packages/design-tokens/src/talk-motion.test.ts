import { describe, expect, it } from 'vitest';
import { pressScale, talkMotion, talkMove, talkTiming, travelDuration, type TalkMoveName } from './index';

const names = Object.keys(talkMotion) as TalkMoveName[];

describe('Talk motion', () => {
  it('has the six moves of the Round 4 Tokens board', () => {
    expect(talkMotion).toEqual({
      pop: { duration: 320, easing: [0.34, 1.56, 0.64, 1] },
      slide: { duration: 400, easing: [0.2, 0.9, 0.25, 1] },
      exit: { duration: 250, easing: [0.4, 0, 1, 1] },
      fade: { duration: 200, easing: [0.4, 0, 0.2, 1] },
      travel: { duration: 520, easing: [0, 0, 0.58, 1] },
      press: { duration: 120, easing: [0.4, 0, 0.2, 1] },
    });
    expect(talkTiming).toEqual({ stagger: 35, hold: 350, holdRing: 60, lightUp: { in: 200, hold: 1000, out: 400 } });
    expect(pressScale).toEqual({ control: 0.92, row: 0.97 });
  });

  it.each(names)('%s moves things while motion is on', (name) => {
    expect(talkMove(name, false)).toEqual({ ...talkMotion[name], travels: true });
  });

  it.each(names)('%s is a 150 ms fade under reduced motion: no travel and no bounce', (name) => {
    const move = talkMove(name, true);
    expect(move.duration).toBe(150);
    expect(move.travels).toBe(false);
    expect(Math.max(move.easing[1], move.easing[3])).toBeLessThanOrEqual(1);
  });

  it('never bounces on the way out', () => {
    expect(Math.max(talkMotion.exit.easing[1], talkMotion.exit.easing[3])).toBeLessThanOrEqual(1);
  });

  it('gives a longer trip more time, between 420 and 620 ms', () => {
    expect(travelDuration(0)).toBe(420);
    expect(travelDuration(120)).toBe(420);
    expect(travelDuration(380)).toBe(520);
    expect(travelDuration(640)).toBe(620);
    expect(travelDuration(5000)).toBe(620);
  });
});
