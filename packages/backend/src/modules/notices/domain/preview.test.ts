import { describe, expect, it } from 'vitest';
import { PREVIEW_MAX_CHARS, previewOf } from './preview.js';

describe('the words a notice quotes', () => {
  it('quotes a short message as it is, on one line', () => {
    expect(previewOf('@Mira did Part 2 yet?')).toBe('@Mira did Part 2 yet?');
    expect(previewOf('  two\n\nlines   here ')).toBe('two lines here');
  });

  it('says nothing for an empty message', () => {
    expect(previewOf('   \n ')).toBeUndefined();
  });

  it('cuts a long message at a word and marks the cut', () => {
    const preview = previewOf(`${'word '.repeat(60)}end`)!;
    expect([...preview].length).toBeLessThanOrEqual(PREVIEW_MAX_CHARS);
    expect(preview.endsWith('word…')).toBe(true);
  });

  it('cuts a long run with no spaces without splitting a character', () => {
    const preview = previewOf('😀'.repeat(300))!;
    expect([...preview]).toHaveLength(PREVIEW_MAX_CHARS);
    expect(preview.endsWith('…')).toBe(true);
  });
});
