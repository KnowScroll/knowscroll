import { PICTURE_STYLE_IDS } from '../types';
import { isPictureStyleId, pictureStyleOf, portedStyleIds } from './index';

/** The WCAG contrast ratio of two `#RRGGBB` colours. */
function contrast(a: string, b: string): number {
  const luminance = (colour: string): number => {
    const [r = 0, g = 0, bl = 0] = [1, 3, 5].map((i) => {
      const c = parseInt(colour.slice(i, i + 2), 16) / 255;
      return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return ((hi ?? 0) + 0.05) / ((lo ?? 0) + 0.05);
}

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

  it('resolves every one of the nine to itself: all are drawn', () => {
    for (const id of PICTURE_STYLE_IDS) expect(pictureStyleOf(id)?.id).toBe(id);
    expect(portedStyleIds()).toEqual([...PICTURE_STYLE_IDS]);
  });

  it('resolves an unknown id and no id to null, so callers draw as without a style', () => {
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

  it('gives every accent of every style its own palette, in both appearances', () => {
    for (const id of PICTURE_STYLE_IDS) {
      const style = pictureStyleOf(id);
      if (style === null) throw new Error(id);
      for (const dark of [false, true]) {
        const accents = style.accents.map((accent) => style.palette(dark, accent));
        accents.forEach((pal, i) => expect(pal.accent).toBe(style.accents[i]));
        // more than one accent is more than one colour
        expect(new Set(accents.map((pal) => pal.acc)).size).toBe(style.accents.length);
      }
    }
  });

  it('keeps every style legible: its words reach 4.5:1 on its paper, in both appearances and every accent', () => {
    for (const id of PICTURE_STYLE_IDS) {
      const style = pictureStyleOf(id);
      if (style === null) throw new Error(id);
      for (const dark of [false, true])
        for (const accent of style.accents) {
          const pal = style.palette(dark, accent);
          for (const name of ['ink', 'ink2', 'faint', 'accText', 'warm', 'cool'] as const)
            expect([id, dark, accent, name, contrast(pal[name], pal.paper) >= 4.5]).toEqual([
              id,
              dark,
              accent,
              name,
              true,
            ]);
        }
    }
  });

  it('keeps the six new styles apart: capitals for the blueprint, each on the fonts the brief gives it', () => {
    const fonts = Object.fromEntries(PICTURE_STYLE_IDS.map((id) => [id, pictureStyleOf(id)?.fonts]));
    expect(fonts).toEqual({
      ink: ['Source Serif 4'],
      sketch: ['Patrick Hand'],
      blueprint: ['Barlow Condensed'],
      chalk: ['Schoolbell'],
      riso: ['Bricolage Grotesque'],
      engraving: ['Old Standard TT'],
      cutout: ['Nunito', 'Fredoka'],
      notebook: ['Edu SA Beginner'],
      mix: ['Patrick Hand', 'Source Serif 4'],
    });
    expect(pictureStyleOf('blueprint')?.type.upper).toBe(true);
    expect(pictureStyleOf('notebook')?.type.italic).toBe(true);
    expect(pictureStyleOf('cutout')?.accents).toEqual(['tomato', 'teal', 'indigo']);
    expect(pictureStyleOf('notebook')?.accents).toEqual(['vermilion', 'ultramarine', 'viridian']);
    // only the cut-out and the notebook add something to every part
    const extras = PICTURE_STYLE_IDS.filter((id) => (pictureStyleOf(id)?.partExtras ?? null) !== null);
    expect(extras).toEqual(['cutout', 'notebook']);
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
