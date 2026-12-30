import { STAGE_LANGUAGE_VERSION, type Staging } from '@knowscroll/scroll-model/stage';
import { describe, expect, it } from 'vitest';
import { readVerdicts, withRepeats, type Verdicts } from './picture-check.js';

const good = { verdict: 'good' as const, why: '', do: '' };
const staging = (...beats: object[]): Staging =>
  ({
    language: STAGE_LANGUAGE_VERSION,
    thread: 'screen',
    colour: 'yellow',
    drawings: [],
    stages: [
      {
        kind: 'scene',
        place: 'room',
        light: 'day',
        weather: 'clear',
        moon: 'none',
        things: {
          screen: { is: 'screen', state: 'empty' },
          tew: { is: 'person', look: 'modern-man', state: 'sitting' },
        },
        beats,
      },
    ],
  }) as unknown as Staging;
const both = (p: string, now: object) => ({ p, shot: 'meet', left: 'tew', right: 'screen', now });
const verdicts: Verdicts = {
  p1: good,
  p2: good,
  p3: good,
  p4: { ...good, verdict: 'false', why: 'No phone.' },
  p5: good,
};

describe('a picture that comes again', () => {
  it('is weak, also when the person in it sat before and stands now', () => {
    const pictures = staging(
      both('p1', {}),
      both('p2', { tew: 'standing' }),
      both('p3', { screen: 'full' }),
      both('p4', { tew: 'sitting' }),
      { p: 'p5', shot: 'alone', main: 'screen' },
    );
    const { p2, ...others } = withRepeats(pictures, verdicts);
    expect(p2?.verdict).toBe('weak');
    expect(p2?.why).toContain('the picture of p1 again');
    expect(others).toEqual({ p1: good, p3: good, p4: verdicts.p4, p5: good });
  });
  it('may end the story as it began it', () => {
    const alone = { shot: 'alone', main: 'screen' };
    const pictures = staging(both('p1', {}), { p: 'p2', ...alone }, both('p3', {}));
    const all = { p1: good, p2: good, p3: good };
    expect(withRepeats(pictures, all)).toEqual(all);
  });
  it('is another picture in another place', () => {
    const [stage] = staging(both('p1', {})).stages;
    if (stage?.kind !== 'scene') throw new Error('not a scene');
    const alone = {
      ...staging(),
      stages: [stage, { ...stage, place: 'road', beats: [both('p2', {}), both('p3', {})] }],
    };
    const moved = JSON.parse(JSON.stringify(alone)) as Staging;
    const checked = withRepeats(moved, { p1: good, p2: good, p3: good });
    expect(checked.p2).toEqual(good);
    expect(checked.p3?.why).toContain('the picture of p2 again');
  });
  it('is one that stays from the page before, too', () => {
    const pictures = staging(both('p1', {}), { p: 'p2', shot: 'hold' });
    const checked = withRepeats(pictures, { p1: good, p2: good });
    expect(checked).toMatchObject({ p1: good, p2: { verdict: 'weak' } });
    expect(checked.p2?.why).toContain('the picture of p1 again');
  });
});

describe('the answer of a judge', () => {
  it('counts only for the pictures that were asked about', () => {
    const reply = '{"p5": {"verdict": "good"}, "p3": {"verdict": "good"}, "note": "all fine"}';
    expect(readVerdicts(reply, ['p5'])).toEqual({ ok: true, value: { p5: good } });
  });
  it('is asked for again when a picture is missing in it', () => {
    expect(readVerdicts('{"p5": {"verdict": "good"}}', ['p5', 'p6'])).toMatchObject({
      ok: false,
      faults: [{ at: 'p6' }],
    });
  });
});
