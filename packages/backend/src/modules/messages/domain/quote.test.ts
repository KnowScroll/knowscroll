import { describe, expect, it } from 'vitest';
import { QUOTE_PREVIEW_UNITS, quotePreview } from './quote.js';

const hasLoneSurrogate = (text: string): boolean =>
  /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/u.test(text);

describe('the first words a reply quotes', () => {
  it('keeps a short message whole, with its spaces collapsed', () => {
    expect(quotePreview('  the big ones\n\n die   young ')).toBe('the big ones die young');
  });

  it('cuts a long message to 120 UTF-16 units, the last one an ellipsis', () => {
    const preview = quotePreview('a'.repeat(130));
    expect(preview).toBe(`${'a'.repeat(119)}…`);
    expect(preview.length).toBe(QUOTE_PREVIEW_UNITS);
  });

  it('counts an emoji as the two units the wire schema counts, and never splits one', () => {
    const preview = quotePreview('🌟'.repeat(100));
    expect(preview.length).toBeLessThanOrEqual(QUOTE_PREVIEW_UNITS);
    expect(preview.endsWith('…')).toBe(true);
    expect(hasLoneSurrogate(preview)).toBe(false);
    expect(preview).toBe(`${'🌟'.repeat(59)}…`);
  });

  it('keeps a message of exactly 120 units whole', () => {
    const text = `${'🌟'.repeat(50)}${'b'.repeat(20)}`;
    expect(text.length).toBe(120);
    expect(quotePreview(text)).toBe(text);
  });
});
