import { PICTURE_STYLE_IDS } from '../types';
import { isPictureStyleId, pictureStyleOf, portedStyleIds } from './index';

describe('the picture style registry', () => {
  it('lists the nine styles the owner chose, as a closed set', () => {
    expect([...PICTURE_STYLE_IDS]).toEqual([
      'ink',
      'sketch',
      'blueprint',
      'chalk',
      'riso',
      'engraving',
      'cutout',
      'notebook',
      'mix',
    ]);
    expect(isPictureStyleId('ink')).toBe(true);
    expect(isPictureStyleId('comic')).toBe(false);
    expect(isPictureStyleId(undefined)).toBe(false);
    expect(isPictureStyleId(3)).toBe(false);
  });

  it('resolves the ported styles to themselves', () => {
    for (const id of ['ink', 'sketch', 'mix'] as const) expect(pictureStyleOf(id)?.id).toBe(id);
    expect(portedStyleIds()).toEqual(['ink', 'sketch', 'mix']);
  });

  it('resolves a style that is listed but not ported yet, an unknown id and no id to null, so callers fall back', () => {
    for (const id of ['blueprint', 'chalk', 'riso', 'engraving', 'cutout', 'notebook'])
      expect(pictureStyleOf(id)).toBeNull();
    expect(pictureStyleOf('nope')).toBeNull();
    expect(pictureStyleOf(undefined)).toBeNull();
    expect(pictureStyleOf(null)).toBeNull();
  });

  it('gives each ported style its lettering, fonts and palettes in both appearances', () => {
    for (const id of portedStyleIds()) {
      const style = pictureStyleOf(id);
      if (style === null) throw new Error(id);
      expect(style.fonts.length).toBeGreaterThan(0);
      expect(style.fontLoad.length).toBeGreaterThan(0);
      for (const dark of [false, true]) {
        const pal = style.palette(dark, style.accent);
        expect(pal.dark).toBe(dark);
        expect(pal.paper).toMatch(/^#[0-9A-Fa-f]{6}$/);
        expect(pal.accent).toBe(style.accent);
      }
    }
  });

  it('keeps Ink on one serif face with no wobble, Sketchbook on handwriting with its marker, and Ink sketch on both', () => {
    const ink = pictureStyleOf('ink');
    const sketch = pictureStyleOf('sketch');
    const mix = pictureStyleOf('mix');
    expect(ink?.wobble).toBe(0);
    expect(ink?.fonts).toEqual(['Source Serif 4']);
    expect(sketch?.accents).toEqual(['marker']);
    expect(sketch?.fonts).toEqual(['Patrick Hand']);
    expect(sketch?.palette(false, 'marker').acc).toBe('#F5B700');
    expect(mix?.fonts).toEqual(['Patrick Hand', 'Source Serif 4']);
    expect(mix?.accent).toBe('red');
  });
});
