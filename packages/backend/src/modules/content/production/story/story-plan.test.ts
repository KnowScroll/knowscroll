import { describe, expect, it } from 'vitest';
import { passages, problems } from './passages.fixture.js';
import { readStory } from './story-plan.js';

describe('the story step', () => {
  const input = { brief: 'Three keepers', passages };
  it('says so when the research holds no story', () => {
    expect(readStory('{"noStory": "Nobody is named."}', input)).toEqual({
      ok: true,
      value: { kind: 'none', why: 'Nobody is named.' },
    });
  });
  const planned = (cite: string, inside: unknown = null): string => {
    const beat = { link: 'but', what: 'The lamp went dark', see: 'a dark lamp', cites: [cite] };
    return JSON.stringify({
      follow: 'the keepers',
      wants: 'to keep the light',
      stake: 'three lives',
      beats: [{ ...beat, link: 'open' }, beat, beat, beat, beat],
      inside,
      thread: { object: 'the lamp', opens: 'dark', closes: 'lit', cites: ['e1'] },
      lastLine: 'The lamp was lit again.',
    });
  };
  it('refuses a passage that does not exist', () => {
    expect(problems(readStory(planned('e9'), input))).toContain('no passage e9');
  });
  it('shows how it works when the subject asks for that', () => {
    expect(problems(readStory(planned('e1'), input))).toBe('');
    const asked = { ...input, brief: 'Three keepers. Show how the lamp turns.' };
    expect(problems(readStory(planned('e1'), asked))).toContain('the subject asks to show how it works');
    const step = { text: 'the lamp turns', cites: ['e1'] };
    // Wrapped in a list, or as the bare steps: it is the same answer.
    for (const inside of [{ beat: 2, steps: [step, step] }, [{ beat: 2, steps: [step, step] }], [step, step]])
      expect(problems(readStory(planned('e1', inside), asked))).toBe('');
  });
  it('is told once that its beats play inside a thing', () => {
    const under = planned('e1').replaceAll('a dark lamp', 'a cutaway of the rock under the lamp');
    expect(problems(readStory(under, input))).toContain(
      '5 of them (1, 2, 3, 4, 5, counted from 1) play inside a thing',
    );
    expect(readStory(under, input, 'let-pass')).toMatchObject({ ok: true });
  });
  it('finds the end of a plan in `inside`, where a model forgot to close that part', () => {
    const { thread, lastLine, ...rest } = JSON.parse(planned('e1')) as Record<string, unknown>;
    const step = { text: 'the lamp turns', cites: ['e1'] };
    const inside = { beat: 2, steps: [step, step], thread, lastLine, quote: null };
    for (const swallowing of [inside, [inside]])
      expect(readStory(JSON.stringify({ ...rest, inside: swallowing }), input)).toMatchObject({
        ok: true,
        value: { plan: { thread: { object: 'the lamp' }, lastLine: 'The lamp was lit again.', inside: { beat: 2 } } },
      });
  });
});
