import type { AccentId, BaseAccentId, FontPair, Palette, PictureStyle, StyleDefinition } from '../types';

/**
 * What every style starts from (round 5's "Ink sketch", the prototype's `DEFAULTS`): its colours, its two lettering
 * faces and the one-line defaults a style may override. A style definition (`defineStyle`) gives only what it changes.
 */

// ---------------------------------------------------------------------------------------------------------- colours
// Text colours meet WCAG AA (4.5:1) on paper; shapes that carry meaning meet 3:1. Warm and cool are see-through fills
// with a solid line. Exactly one accent, chosen on the page: Ammer blue, marker yellow or red.
type BaseColours = Omit<
  Palette,
  'dark' | 'accent' | 'acc' | 'accText' | 'accLine' | 'onAcc' | 'swipe' | 'accSee' | 'halo' | 'hatch'
>;
type AccentColours = Pick<Palette, 'acc' | 'accText' | 'accLine' | 'onAcc' | 'swipe' | 'accSee'>;

const BASE: Record<'light' | 'dark', BaseColours> = {
  light: {
    paper: '#FBF7EC',
    ink: '#111111',
    ink2: '#4A463D',
    faint: '#6B6555',
    pencil: '#9A937E',
    dot: '#E0D6B8',
    well: '#EFE8D3',
    rule: '#DCD4BD',
    onInk: '#FBF7EC',
    warm: '#B4510F',
    warmSee: 'rgba(199,91,18,0.20)',
    cool: '#2F66C2',
    coolSee: 'rgba(63,120,214,0.20)',
  },
  dark: {
    paper: '#16140F',
    ink: '#EDE6D3',
    ink2: '#C4BCA7',
    faint: '#A59D88',
    pencil: '#7C7561',
    dot: '#2E2A1F',
    well: '#24201A',
    rule: '#3A352B',
    onInk: '#16140F',
    warm: '#F08A4B',
    warmSee: 'rgba(240,138,75,0.22)',
    cool: '#7FA8F0',
    coolSee: 'rgba(127,168,240,0.22)',
  },
};

const ACCENTS: Record<BaseAccentId, Record<'light' | 'dark', AccentColours>> = {
  blue: {
    light: {
      acc: '#1B2FB8',
      accText: '#1B2FB8',
      accLine: '#1B2FB8',
      onAcc: '#FBF7EC',
      swipe: 'rgba(27,47,184,0.16)',
      accSee: 'rgba(27,47,184,0.16)',
    },
    dark: {
      acc: '#8FA2FF',
      accText: '#A9B7FF',
      accLine: '#8FA2FF',
      onAcc: '#111111',
      swipe: 'rgba(143,162,255,0.22)',
      accSee: 'rgba(143,162,255,0.20)',
    },
  },
  marker: {
    light: {
      acc: '#F2BE22',
      accText: '#111111',
      accLine: '#111111',
      onAcc: '#111111',
      swipe: 'rgba(242,190,34,0.62)',
      accSee: 'rgba(242,190,34,0.45)',
    },
    dark: {
      acc: '#F2C94C',
      accText: '#F7D774',
      accLine: '#F2C94C',
      onAcc: '#111111',
      swipe: 'rgba(242,201,76,0.30)',
      accSee: 'rgba(242,201,76,0.28)',
    },
  },
  red: {
    light: {
      acc: '#C8401A',
      accText: '#B23A16',
      accLine: '#C8401A',
      onAcc: '#FFF8EE',
      swipe: 'rgba(200,64,26,0.15)',
      accSee: 'rgba(200,64,26,0.16)',
    },
    dark: {
      acc: '#FF7B54',
      accText: '#FF936F',
      accLine: '#FF7B54',
      onAcc: '#111111',
      swipe: 'rgba(255,123,84,0.22)',
      accSee: 'rgba(255,123,84,0.20)',
    },
  },
};

const isBaseAccent = (accent: AccentId): accent is BaseAccentId =>
  accent === 'blue' || accent === 'marker' || accent === 'red';

/**
 * The default palette: warm paper, near-black ink, one accent. A style gives its own by overriding `palette`. An accent the
 * default has no colours for (a style's own, such as `amber`) wears Ammer blue.
 */
export function basePalette(dark: boolean, accent: AccentId): Palette {
  const scheme = dark ? 'dark' : 'light';
  return { dark, accent, ...BASE[scheme], ...ACCENTS[isBaseAccent(accent) ? accent : 'blue'][scheme] };
}

/**
 * A style's palette function, remembered by scheme and accent. A style that keeps colours of its own beside the `Palette`
 * (a grid, a shadow, a list of papers) types them in its own interface, and its hooks, which are given the plain `Palette`,
 * ask this function for the full one: one object per scheme and accent, the same one the pen drew with.
 */
export function memoPalette<P extends Palette>(
  make: (dark: boolean, accent: AccentId) => P,
): (dark: boolean, accent: AccentId) => P {
  const known = new Map<string, P>();
  return (dark, accent) => {
    const key = `${dark ? 'dark' : 'light'}:${accent}`;
    const have = known.get(key);
    if (have !== undefined) return have;
    const made = make(dark, accent);
    known.set(key, made);
    return made;
  };
}

// ---------------------------------------------------------------------------------------------------------- lettering
const HAND = '"Patrick Hand", "Comic Neue", "Chalkboard SE", "Segoe Print", sans-serif';
const SERIF = '"Source Serif 4", Georgia, "Times New Roman", serif';
export const FONT_HAND = HAND;
export const FONT_SERIF = SERIF;
export const DEFAULT_FONT: FontPair = { hand: HAND, serif: SERIF };

const DEFAULTS: Omit<PictureStyle, 'id'> = {
  name: 'Ink sketch',
  short: 'Ink sketch',
  blurb: '',
  suits: [],
  font: DEFAULT_FONT,
  fonts: ['Patrick Hand', 'Source Serif 4'],
  // The default style draws numbers in the serif face too, so both are waited for.
  fontLoad: ['16px "Patrick Hand"', '16px "Source Serif 4"', '700 16px "Source Serif 4"'],
  type: { upper: false, spacing: 0, weight: 400, italic: false },
  wobble: 1,
  accent: 'blue',
  accents: ['blue', 'marker', 'red'],
  palette: basePalette,
  halo: 3.5,
  part: null,
  partExtras: null,
  defs: null,
  ground: null,
  swipe: null,
  figure: null,
  css: '',
};

/** Builds a style from its definition: everything it leaves out is the default's, and `type` is merged key by key. */
export function defineStyle(def: StyleDefinition): PictureStyle {
  return { ...DEFAULTS, ...def, type: { ...DEFAULTS.type, ...(def.type ?? {}) } };
}
