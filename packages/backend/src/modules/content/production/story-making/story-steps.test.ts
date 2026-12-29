import { describe, expect, it } from 'vitest';
import {
  STORY_EDITOR_VERSION,
  STORY_WRITER_VERSION,
  SKETCH_CHECK_VERSION,
  THING_MAKER_VERSION,
  WORDS_TO_PICTURES_VERSION,
} from '../story/index.js';
import { itemsOf, versionOfStep } from './story-steps.js';

describe('the steps of a story', () => {
  it('names a repair of the words after the writer, whose rules it is asked with', () => {
    expect(versionOfStep('edit')).toBe(STORY_EDITOR_VERSION);
    expect(versionOfStep('edit-mended')).toBe(STORY_WRITER_VERSION);
    expect(versionOfStep('fit-mended')).toBe(WORDS_TO_PICTURES_VERSION);
    expect(versionOfStep('shorten')).toBe(WORDS_TO_PICTURES_VERSION);
    expect(versionOfStep('mended-fitted')).toBe(STORY_WRITER_VERSION);
    expect(versionOfStep('thing-boat-seen-1-mended')).toBe(THING_MAKER_VERSION);
    expect(versionOfStep('right-sketch-first-p4-0')).toBe(SKETCH_CHECK_VERSION);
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
});
