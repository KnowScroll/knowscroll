/**
 * Colour tokens, in two registers (Tokens.html: "Content screens use content.*; the universe uses
 * space.*. A component never mixes raw hexes from both"). Values are copied from the v2.1 export;
 * values the frames draw without a name are named here or recorded as dropped in README.md
 * (D-006 p).
 *
 * Appearance (#666): the roles of `content` that describe a surface and what is drawn on it follow
 * the person's Light or Dark choice (`appearance.ts`); the rest keep one value. `printed` holds the
 * Light values for things that are drawn, not chrome: Scroll artwork and controls over media.
 */
import { adaptive, pageAdaptive } from './adaptive';
import { appearancePalettes } from './appearance';

const light = appearancePalettes.light;

/**
 * The content register with the export's Light values, never following Appearance. For authored
 * artwork (a Scroll's figures and kits) and anything drawn over media or the sky, where the colour
 * belongs to the picture rather than to the page around it.
 */
export const printed = {
  paper: light.paper,
  paper2: light.paper2,
  ink: light.ink,
  ink2: light.ink2,
  accent: '#2C46E8',
  accentDeep: light.accentDeep,
  onAccent: '#FFFBF0',
  continue: '#FFE44D',
  onContinue: '#111111',
  fresh: '#14C79B',
  freshInk: light.freshInk,
  freshTint: light.freshTint,
  rule: light.rule,
  muted: light.muted,
  nav: light.nav,
  highlight: light.highlight,
} as const;

/** The content ("poster") register: Reel, Scroll, Talk, Keep, settings and every ordinary control. */
export const content = {
  /** Ground. Follows Appearance. */
  paper: adaptive('paper'),
  /** Sunken surfaces and inputs. Follows Appearance. */
  paper2: adaptive('paper2'),
  /** Text and the 2 px outline. Follows Appearance. */
  ink: adaptive('ink'),
  /** Secondary text. Follows Appearance. */
  ink2: adaptive('ink2'),
  /** Primary action; cream text on it. One value in both appearances. */
  accent: printed.accent,
  /** Accent as text and pressed/hover accent (was unnamed `#1B2FB8`). Follows Appearance. */
  accentDeep: adaptive('accentDeep'),
  /** Text and icons on `accent`. */
  onAccent: printed.onAccent,
  /** Horizontal continuation / Part cue only (D-006 b); ink on it. */
  continue: printed.continue,
  onContinue: printed.onContinue,
  /** Ready / sent; ink on it. */
  fresh: printed.fresh,
  /** Teal as text: a done or right mark, "Pinned by the maker", a friend line. Follows Appearance. */
  freshInk: adaptive('freshInk'),
  /** Success receipt ground (was unnamed `#E3F6EF`). Follows Appearance. */
  freshTint: adaptive('freshTint'),
  /** Hairline divider; decoration only, never a component boundary. Follows Appearance. */
  rule: adaptive('rule'),
  /**
   * Quiet component edges: preparing dashed border, episode divider, upcoming episode and
   * suggested-branch borders (merges unnamed `#7D7563`, `#9A9382`, `#8F887A`). Follows Appearance.
   */
  muted: adaptive('muted'),
  /** Floating nav pill and nav rails. Follows Appearance. */
  nav: adaptive('nav'),
  /** Text and icons on the nav pill, which is dark in both appearances. */
  onNav: printed.paper,
  /** Restored-anchor flash and row hover. Follows Appearance. */
  highlight: adaptive('highlight'),
} as const;

/**
 * The roles a Scroll's page adds for its figures (D-424). Inside a page on the web they follow the page's appearance;
 * elsewhere, and on native, they are the printed Light values.
 */
export const scrollPage = {
  /** The plate a figure is drawn on. */
  plate: pageAdaptive('plate'),
  /** A body drawn dark in both appearances: a planet, a black hole, the night side. */
  solid: pageAdaptive('solid'),
  /** What is drawn light in both appearances: the lit side of the Moon or of Earth. */
  lit: pageAdaptive('lit'),
} as const;

/** Status colours. Status labels are only Hypothetical and Corrected (D-006 a). Their grounds and text follow Appearance. */
export const status = {
  hypothetical: {
    background: adaptive('hypotheticalGround'),
    foreground: adaptive('hypotheticalText'),
    edge: adaptive('hypotheticalEdge'),
    edgeStyle: 'dashed',
  },
  corrected: {
    background: adaptive('correctedGround'),
    foreground: adaptive('correctedText'),
    edge: adaptive('correctedText'),
    edgeStyle: 'solid',
  },
  /** Failed and destructive. `fill` carries cream text; `foreground` is danger as text on paper. */
  danger: { fill: '#B23A0B', foreground: adaptive('dangerText'), edge: '#B23A0B' },
  /**
   * "Preparing" skeleton: 135° stripes alternating `a` and `b`, `stripe` px wide
   * (`compactStripe` inside chips).
   */
  preparing: { a: adaptive('preparingA'), b: adaptive('preparingB'), angle: 135, stripe: 6, compactStripe: 5 },
} as const;

/** Translucent layers over media and dark surfaces. */
export const overlay = {
  /** Modal scrim (the export draws .35/.4/.45/.5/.55; .45 is the most used, D-006 p). */
  scrim: 'rgba(17,17,17,0.45)',
  /** Caption backdrop over media and the "previous" left edge tab. */
  caption: 'rgba(17,17,17,0.82)',
  /** Icon-button fill over media. */
  onMediaControl: 'rgba(255,251,240,0.94)',
  /** Progress track over media; the fill is `content.paper`. */
  onMediaTrack: 'rgba(255,251,240,0.35)',
  /** Inactive nav items and secondary text on ink. */
  onDarkMuted: 'rgba(255,251,240,0.78)',
  /** Ghost borders and tag edges on dark (merges the tag's .55 into .6). */
  onDarkEdge: 'rgba(255,251,240,0.6)',
} as const;

/** The spatial ("cosmos") register: universe, rooms on the map, formation. */
export const space = {
  /** Ground (unifies web #050B19 and Cosmos #03101A; also the media mini-bar ground). */
  s0: '#040A17',
  /** Raised panel and the space-tone nav pill. */
  s1: '#0B1A2E',
  /** Pressed / selected. */
  s2: '#14273F',
  /** Cream floating controls; ink on them. */
  control: '#FFFBF0',
  onControl: '#111111',
  label: '#FFFBF0',
  /** Secondary label, cream 72 %. */
  label2: 'rgba(255,251,240,0.72)',
  /** Orbit hairline, decoration only. */
  orbit: 'rgba(255,251,240,0.18)',
  /** 1 px edge of space panels and the space nav pill. */
  edge: 'rgba(255,251,240,0.22)',
  /** Route line on the map. */
  route: 'rgba(255,251,240,0.4)',
  /** Dark glass over the sky: the small circle controls beside Back (cream glyph, `glassEdge` round it). */
  glass: 'rgba(2,3,8,0.45)',
  glassEdge: 'rgba(255,253,242,0.5)',
  /** Organising-star core. */
  star: '#FFE9A8',
  /** Focus ring and ship trail. */
  focus: '#FFE44D',
  /** A banner over any page, in Dark and in Light (D-508). What is under it must not be read through it. */
  banner: 'rgba(16,26,44,0.94)',
  /** Label chip on close-ups. */
  labelChip: 'rgba(4,10,23,0.86)',
  regionPin: { fill: '#E7F7E9', selected: '#FFE44D', stroke: '#111111' },
} as const;

/** Decorative opacities of the spatial kit (never meaning). */
export const spaceOpacity = {
  starGlowInner: 0.16,
  starGlowOuter: 0.08,
  backgroundStarMin: 0.3,
  backgroundStarMax: 0.7,
  dormantOrbit: 0.1,
} as const;

export type TopicFamily = 'learningMachines' | 'systems' | 'past' | 'play' | 'worlds';

/**
 * Topic families: hue plus surface pattern, two cues and never hue alone. Planet size never
 * encodes consumption (D-006 m).
 */
export const family = {
  learningMachines: {
    base: '#2BC4B4',
    pattern: '#5BCB72',
    stroke: '#0E3B2E',
    motif: 'angular-land',
    label: 'Teal ocean · angular green land',
  },
  systems: {
    base: '#6E86FF',
    pattern: '#C9D3FF',
    stroke: '#C9D3FF',
    motif: 'banded-strata',
    label: 'Cobalt · banded strata',
  },
  past: {
    base: '#F2B84B',
    pattern: '#8A5A10',
    stroke: '#8A5A10',
    motif: 'ridged-dunes',
    label: 'Amber · ridged dunes',
  },
  play: {
    base: '#FF8A5B',
    pattern: '#FFD2BE',
    stroke: '#FFD2BE',
    motif: 'round-islands',
    label: 'Coral · round islands',
  },
  worlds: { base: '#E7E1CF', pattern: '#7D7563', stroke: '#7D7563', motif: 'fault-lines', label: 'Bone · fault lines' },
} as const satisfies Record<
  TopicFamily,
  { base: string; pattern: string; stroke: string; motif: string; label: string }
>;

/** Dormant ("calm") bodies: same place, intact terrain, quieter. */
export const dormant = { saturationDelta: -0.35, orbitOpacity: 0.1, glow: false, twinkle: false } as const;

/**
 * Pressed two-state controls (Like, Save, a selected filter). Yellow means continuation only
 * (D-006 b, as amended on #255): a pressed toggle is filled cobalt with a filled cream glyph on
 * the poster register, and filled cream (opaque, where the resting control is 94 % cream) with a
 * filled ink glyph on dark and media surfaces. The filled glyph is the cue that does not rely on
 * colour. Components.html draws pressed toggles yellow; this replaces that.
 */
export const toggle = {
  pressedOnLight: { background: '#2C46E8', foreground: '#FFFBF0', edge: '#111111' },
  pressedOnDark: { background: '#FFFBF0', foreground: '#111111', edge: '#FFFBF0' },
} as const;

/** The signed-in person's own avatar (yellow in D01, D02, D04, D05, S01, P01). */
export const avatar = { self: '#FFE44D', onSelf: '#111111', edge: '#111111' } as const;

export const color = {
  content,
  printed,
  status,
  overlay,
  space,
  spaceOpacity,
  family,
  dormant,
  toggle,
  avatar,
} as const;
