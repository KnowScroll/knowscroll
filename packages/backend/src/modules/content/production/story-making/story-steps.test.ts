import { describe, expect, it } from 'vitest';
import { STORY_EDITOR_VERSION, STORY_WRITER_VERSION, THING_MAKER_VERSION } from '../story/index.js';
import { askForPictures } from '../story/stage-writer.js';
import { askedAs, itemsOf, versionOfStep } from './story-steps.js';

describe('the steps of a story', () => {
  it('names a repair of the words after the writer, whose rules it is asked with', () => {
    expect(versionOfStep('edit')).toBe(STORY_EDITOR_VERSION);
    expect(versionOfStep('edit-mended')).toBe(STORY_WRITER_VERSION);
    expect(versionOfStep('thing-boat-seen-1-mended')).toBe(THING_MAKER_VERSION);
    expect(() => versionOfStep('sing')).toThrow('no version');
  });

  it('cuts a long question between its lines and loses nothing', () => {
    const text = Array.from({ length: 900 }, (_, index) => `[e${String(index)}] ${'word '.repeat(15)}`).join('\n');
    const items = itemsOf(text);
    expect(items.length).toBeGreaterThan(1);
    expect(items.join('')).toBe(text);
    expect(items.every((item) => item.length <= 32_000)).toBe(true);
    expect(items.slice(1).every((item) => item.startsWith('\n['))).toBe(true);
  });

  it('puts what a role cannot hold of its instructions before the question', () => {
    const line = 'A rule of the guide, said in one line.';
    const system = Array.from({ length: 900 }, () => line).join('\n');
    const { instructions, items } = askedAs({ system, user: 'THE STORY' });
    expect(instructions.length).toBeLessThanOrEqual(32_000);
    expect(instructions.endsWith(line)).toBe(true);
    expect(`${instructions}\n${items.join('')}`).toBe(`${system}\n\nTHE STORY`);
    expect(askedAs({ system: line, user: 'THE STORY' })).toEqual({ instructions: line, items: ['THE STORY'] });
  });

  it('asks for the pictures of a story within what a role holds', () => {
    const request = askForPictures({
      title: 'A title',
      paragraphs: [],
      thread: { object: 'the strongbox', opens: 'It leaves.', closes: 'It stays.' },
    });
    const { instructions, items } = askedAs(request);
    expect([instructions, ...items].every((part) => part.length <= 32_000)).toBe(true);
    expect(items.at(-1)?.endsWith(request.user)).toBe(true);
  });
});
