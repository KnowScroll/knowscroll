import { describe, expect, it } from 'vitest';
import { adaptive as webAdaptive, pageAdaptive as webPageAdaptive } from './adaptive.web';
import {
  appearancePalettes,
  appearanceStyleSheet,
  appearanceVariable,
  defaultAppearance,
  printed,
  scrollPage,
  scrollPagePalettes,
  scrollPageStyleSheet,
  talkThemeForAppearance,
  breakpointFor,
  content,
  defaultTalkTheme,
  family,
  focusHalo,
  focusRing,
  iconStroke,
  motion,
  motionDuration,
  overlay,
  personColourOf,
  personColours,
  radius,
  resolveType,
  space,
  spacing,
  status,
  talkThemes,
  target,
  toggle,
  typeScale,
  universe,
  type AppearancePalette,
  type TalkTheme,
  type TypeRole,
} from './index';

/** WCAG 2.x relative luminance of an sRGB colour given as #RRGGBB or rgba(r,g,b,a) over a ground. */
function rgb(colour: string, ground?: readonly [number, number, number]): [number, number, number] {
  const hex = /^#([0-9a-f]{6})$/i.exec(colour);
  if (hex?.[1] !== undefined) {
    const value = hex[1];
    return [0, 2, 4].map((offset) => parseInt(value.slice(offset, offset + 2), 16)) as [number, number, number];
  }
  const rgba = /^rgba\((\d+),(\d+),(\d+),([\d.]+)\)$/.exec(colour);
  if (rgba === null || ground === undefined) throw new Error(`cannot read ${colour}`);
  const alpha = Number(rgba[4]);
  return [1, 2, 3].map((index, channel) => Number(rgba[index]) * alpha + ground[channel]! * (1 - alpha)) as [
    number,
    number,
    number,
  ];
}

function luminance([r, g, b]: readonly [number, number, number]): number {
  const linear = (value: number) => {
    const c = value / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
}

function contrast(foreground: string, background: string): number {
  const ground = rgb(background);
  const a = luminance(rgb(foreground, ground));
  const b = luminance(ground);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

describe('colour pairs', () => {
  // Text needs 4.5:1 (WCAG 1.4.3); component edges and focus rings need 3:1 (1.4.11).
  const text: [string, string, string][] = [
    ['ink on paper', content.ink, content.paper],
    ['ink-2 on paper', content.ink2, content.paper],
    ['ink-2 on paper-2', content.ink2, content.paper2],
    ['cream on accent', content.onAccent, content.accent],
    ['accent-deep on paper', content.accentDeep, content.paper],
    ['ink on continue', content.onContinue, content.continue],
    ['ink on fresh', content.ink, content.fresh],
    ['fresh-ink on paper', content.freshInk, content.paper],
    ['hypothetical text on its ground', status.hypothetical.foreground, status.hypothetical.background],
    ['corrected text on its ground', status.corrected.foreground, status.corrected.background],
    ['danger text on paper', status.danger.foreground, content.paper],
    ['cream on danger fill', content.paper, status.danger.fill],
    ['ink on highlight', content.ink, content.highlight],
    ['cream on space ground', space.label, space.s0],
    ['secondary space label on space ground', space.label2, space.s0],
    ['secondary space label on raised space', space.label2, space.s1],
    ['ink on a cream space control', space.onControl, space.control],
    ['inactive nav label on ink', overlay.onDarkMuted, content.nav],
    ['inactive nav label on the space pill', overlay.onDarkMuted, space.s1],
  ];
  it.each(text)('%s meets 4.5:1', (_name, foreground, background) => {
    expect(contrast(foreground, background)).toBeGreaterThanOrEqual(4.5);
  });

  const edges: [string, string, string][] = [
    ['muted edge on paper', content.muted, content.paper],
    ['hypothetical dashed edge on its ground', status.hypothetical.edge, status.hypothetical.background],
    ['focus ring on paper', focusRing.onLight.color, content.paper],
    ['focus ring on paper-2', focusRing.onLight.color, content.paper2],
    ['dark focus ring on ink', focusRing.onDark.color, content.ink],
    ['dark focus ring on space', focusRing.onDark.color, space.s0],
    ['dark focus ring on cobalt media', focusRing.onDark.color, content.accent],
    ['cobalt focus ring against its white halo', focusRing.onLight.color, focusHalo.light],
    ['cobalt focus ring against its black halo', focusRing.onLight.color, focusHalo.dark],
  ];
  it.each(edges)('%s meets 3:1', (_name, foreground, background) => {
    expect(contrast(foreground, background)).toBeGreaterThanOrEqual(3);
  });

  it('draws pressed toggles without yellow, which means continuation only (D-006 b, amended)', () => {
    for (const treatment of Object.values(toggle)) {
      expect(treatment.background).not.toBe(content.continue);
      expect(contrast(treatment.foreground, treatment.background)).toBeGreaterThanOrEqual(4.5);
    }
    // The cream fill stands out from the dark ground and from cobalt media.
    expect(contrast(toggle.pressedOnDark.background, space.s0)).toBeGreaterThanOrEqual(3);
    expect(contrast(toggle.pressedOnDark.background, content.accent)).toBeGreaterThanOrEqual(3);
  });

  it('keeps the cobalt focus ring off cobalt surfaces, where it would vanish', () => {
    expect(contrast(focusRing.onLight.color, content.accent)).toBeLessThan(3);
  });

  it('gives every topic family two cues: a hue and a distinct pattern motif', () => {
    const motifs = Object.values(family).map((entry) => entry.motif);
    expect(new Set(motifs).size).toBe(motifs.length);
    for (const entry of Object.values(family)) expect(entry.pattern).not.toBe(entry.base);
  });
});

describe('spacing and targets', () => {
  it('stays on the 4 px base, with half steps of 2 px only', () => {
    for (const value of Object.values(spacing)) expect(value % 2).toBe(0);
  });

  it('never lets a touch target fall below 44', () => {
    expect(target.minimum).toBe(44);
    expect(target.comfortable).toBeGreaterThanOrEqual(target.minimum);
  });
});

describe('breakpoints (V01)', () => {
  it.each([
    [320, 'compact'],
    [360, 'compact'],
    [361, 'phone'],
    [390, 'phone'],
    [599, 'phone'],
    [600, 'tablet'],
    [834, 'tablet'],
    [1023, 'tablet'],
    [1024, 'desktop'],
    [1440, 'desktop'],
  ] as const)('%i px is %s', (width, expected) => {
    expect(breakpointFor(width)).toBe(expected);
  });
});

describe('type scaling', () => {
  it('uses the phone sizes at 100 %', () => {
    expect(resolveType('body', { desktop: false, textScale: 1 })).toMatchObject({
      fontFamily: 'InstrumentSans',
      fontWeight: '400',
      fontSize: 18,
      lineHeight: 28,
    });
  });

  it('adds 15 % on desktop to the authored roles and to buttons, which grow with body text', () => {
    expect(resolveType('displayXl', { desktop: true, textScale: 1 }).fontSize).toBe(50.5);
    expect(resolveType('body', { desktop: true, textScale: 1 }).fontSize).toBe(20.5);
    expect(resolveType('ui', { desktop: true, textScale: 1 }).fontSize).toBe(17.5);
    expect(resolveType('uiS', { desktop: true, textScale: 1 }).fontSize).toBe(16);
  });

  it('keeps nav, rail and map labels at their drawn size on desktop', () => {
    expect(resolveType('uiLabel', { desktop: true, textScale: 1 }).fontSize).toBe(11);
    expect(resolveType('spaceLabel', { desktop: true, textScale: 1 }).fontSize).toBe(13);
  });

  it('scales body to 26/38 at 200 % and no further', () => {
    expect(resolveType('body', { desktop: false, textScale: 2 })).toMatchObject({ fontSize: 26, lineHeight: 38 });
    expect(resolveType('body', { desktop: false, textScale: 3.1 })).toMatchObject({ fontSize: 26, lineHeight: 38 });
  });

  it('grows monotonically between 100 % and 200 % for every role', () => {
    for (const role of Object.keys(typeScale) as TypeRole[]) {
      let previous = 0;
      for (const scale of [1, 1.15, 1.3, 1.5, 1.75, 2]) {
        const { fontSize, lineHeight } = resolveType(role, { desktop: false, textScale: scale });
        expect(fontSize).toBeGreaterThanOrEqual(previous);
        expect(lineHeight).toBeGreaterThanOrEqual(fontSize);
        previous = fontSize;
      }
    }
  });

  it('turns caps labels into Instrument 600 sentence case above 150 %', () => {
    expect(resolveType('label', { desktop: false, textScale: 1.5 })).toMatchObject({
      fontFamily: 'DMMono',
      textTransform: 'uppercase',
    });
    expect(resolveType('label', { desktop: false, textScale: 1.6 })).toMatchObject({
      fontFamily: 'InstrumentSans',
      fontWeight: '600',
      textTransform: 'none',
      letterSpacing: 0,
    });
  });

  it('converts em tracking to px', () => {
    expect(resolveType('displayXl', { desktop: false, textScale: 1 }).letterSpacing).toBe(-0.88);
  });
});

describe('motion', () => {
  it('has a reduced variant for every token that is never longer than the default', () => {
    for (const name of Object.keys(motion) as (keyof typeof motion)[]) {
      expect(motionDuration(name, true)).toBeLessThanOrEqual(motionDuration(name, false));
    }
  });

  it('fades sheets in 140 ms under reduced motion', () => {
    expect(motionDuration('sheet', true)).toBe(140);
    expect(motionDuration('sheet', false)).toBe(240);
  });
});

describe('shape', () => {
  it('names the radii by the roles Tokens.html authors: 6 tag · 14 card · 20 panel · 28 sheet · pill', () => {
    expect(radius).toMatchObject({ tag: 6, card: 14, panel: 20, sheet: 28, pill: 999 });
  });
});

describe('icons', () => {
  it('uses the export stroke widths by size', () => {
    expect(iconStroke(22)).toBe(2);
    expect(iconStroke(18)).toBe(2.4);
    expect(iconStroke(12)).toBe(2.6);
  });
});

describe('Talk themes (T3 kit, D-145; Daylight, D-503)', () => {
  /** One person for each of the eight person colours. */
  const people = Object.keys(personColours).map((name) => {
    for (let index = 0; ; index += 1)
      if (personColourOf(`person-${String(index)}`).name === name) return `person-${String(index)}`;
  });

  /** An rgba() colour composited over a #RRGGBB ground, as the #RRGGBB the eye sees. */
  function over(colour: string, ground: string): string {
    if (colour === 'transparent') return ground;
    if (colour.startsWith('#')) return colour;
    const [r, g, b] = rgb(colour, rgb(ground));
    const hex = (value: number) => Math.round(value).toString(16).padStart(2, '0');
    return `#${hex(r)}${hex(g)}${hex(b)}`;
  }

  describe.each(Object.values(talkThemes))('the $name theme', (theme: TalkTheme) => {
    const quoteGround = (strip: { fill: string }, bubble: string) => over(strip.fill, bubble);
    // A chat scrolls, so every word on the ground is read against each of its colours, the darkest (the top of a morning
    // sky) included.
    const onTheGround: [string, string, string][] = theme.ground.flatMap((ground): [string, string, string][] => [
      [`text on ${ground}`, theme.text, ground],
      [`a preview on ${ground}`, theme.textQuiet, ground],
      [`a time on ${ground}`, theme.textFaint, ground],
      [`New since on ${ground}`, theme.newSince, ground],
      [`Didn’t send on ${ground}`, theme.danger, ground],
      [`a picked row on ${ground}`, theme.textQuiet, over(theme.selected, ground)],
      [`a resident’s name on a mention band on ${ground}`, theme.text, over(theme.mentionBand, ground)],
      [`a quiet line on a mention band on ${ground}`, theme.textQuiet, over(theme.mentionBand, ground)],
      [`a date capsule on ${ground}`, theme.capsule.text, over(theme.capsule.fill, ground)],
      [`the header on ${ground}`, theme.bar.text, over(theme.bar.fill, ground)],
      [`the field on ${ground}`, theme.input.text, over(theme.input.fill, ground)],
      [`the placeholder on ${ground}`, theme.input.placeholder, over(theme.input.fill, ground)],
      ...people.map((person): [string, string, string] => [
        `${person}’s name on ${ground}`,
        theme.nameOf(person),
        ground,
      ]),
      ...people.map((person): [string, string, string] => [
        `${person}’s name on a mention band on ${ground}`,
        theme.nameOf(person),
        over(theme.mentionBand, ground),
      ]),
    ]);
    const onItsOwn: [string, string, string][] = [
      ['text in another person’s bubble', theme.bubbleOther.text, theme.bubbleOther.fill],
      ['text in your own bubble', theme.bubbleOwn.text, theme.bubbleOwn.fill],
      [
        'a quote in another person’s bubble',
        theme.quoteOnOther.text,
        quoteGround(theme.quoteOnOther, theme.bubbleOther.fill),
      ],
      ['a quote in your own bubble', theme.quoteOnOwn.text, quoteGround(theme.quoteOnOwn, theme.bubbleOwn.fill)],
      ['the glyph on Send', theme.send.glyph, theme.send.fill],
      ['a reaction pill', theme.pill.text, theme.pill.fill],
      ['the menu', theme.menu.text, theme.menu.fill],
      ['the line under an action in the menu', theme.menu.quiet, theme.menu.fill],
      ['Report in the menu', theme.menu.danger, theme.menu.fill],
      ...people.flatMap((person): [string, string, string][] => [
        [`${person}’s words in a group`, theme.bubbleOther.text, theme.groupBubble(person)],
        [
          `a quote in ${person}’s bubble`,
          theme.quoteOnOther.text,
          quoteGround(theme.quoteOnOther, theme.groupBubble(person)),
        ],
      ]),
    ];
    it.each([...onTheGround, ...onItsOwn])('%s meets 4.5:1', (_name, foreground, background) => {
      expect(contrast(foreground, background)).toBeGreaterThanOrEqual(4.5);
    });

    it('keeps the focus ring and your bubble visible against the ground', () => {
      for (const ground of theme.ground) {
        expect(contrast(theme.focus, ground)).toBeGreaterThanOrEqual(3);
        expect(contrast(theme.bubbleOwn.fill, ground)).toBeGreaterThanOrEqual(1.1);
      }
    });

    it('draws your bubble cobalt and never yellow, which means focus (T3 Q2)', () => {
      expect(theme.bubbleOwn.fill).toBe(universe.cobalt);
      expect(theme.bubbleOwn.fill).not.toBe(universe.focus);
    });
  });

  it('colours friends’ bubbles in a Daylight group, and keeps them paper in the dark', () => {
    for (const person of people) {
      expect(talkThemes.sky.groupBubble(person)).toBe(talkThemes.sky.bubbleOther.fill);
      expect(talkThemes.daylight.groupBubble(person)).toBe(personColourOf(person).bubbleOnLight);
      expect(talkThemes.sky.nameOf(person)).toBe(personColourOf(person).nameOnDark);
      expect(talkThemes.daylight.nameOf(person)).toBe(personColourOf(person).nameOnLight);
    }
    expect(talkThemes.daylight.bubbleOther.fill).toBe('#FFFFFF');
  });

  it('paints Daylight from morning blue down to warm light', () => {
    expect(talkThemes.daylight.ground).toEqual(['#B5CFFF', '#D8E5FF', '#FFF1DC']);
  });

  it('defines the same roles in both themes, so a screen never asks which one it is in', () => {
    const roles = (value: object): string[] =>
      Object.entries(value).flatMap(([key, inner]) =>
        typeof inner === 'object' && inner !== null ? roles(inner as object).map((role) => `${key}.${role}`) : [key],
      );
    expect(roles(talkThemes.daylight)).toEqual(roles(talkThemes.sky));
  });

  it('starts dark on the Universe’s own sky (T3 Q1) and shares its Paper and Ink', () => {
    expect(defaultTalkTheme).toBe('sky');
    expect(new Set(talkThemes[defaultTalkTheme].ground)).toEqual(new Set([universe.sky]));
    expect(talkThemes.sky.bubbleOther.fill).toBe(universe.paper);
    expect(talkThemes.sky.bubbleOther.text).toBe(universe.ink);
  });
});

/** The text pairs (4.5:1, WCAG 1.4.3) every appearance palette is held to, as the Light register is. */
function appearanceTextPairs(palette: AppearancePalette): [string, string, string][] {
  return [
    ['ink on paper', palette.ink, palette.paper],
    ['ink on paper-2', palette.ink, palette.paper2],
    ['ink-2 on paper', palette.ink2, palette.paper],
    ['ink-2 on paper-2', palette.ink2, palette.paper2],
    ['accent-deep on paper', palette.accentDeep, palette.paper],
    ['accent-deep on paper-2', palette.accentDeep, palette.paper2],
    ['fresh-ink on paper', palette.freshInk, palette.paper],
    ['ink on the success ground', palette.ink, palette.freshTint],
    ['danger text on paper', palette.dangerText, palette.paper],
    ['ink on highlight', palette.ink, palette.highlight],
    ['paper on an ink (inverted) button', palette.paper, palette.ink],
    ['cream on the nav pill', overlay.onDarkMuted, palette.nav],
    ['ink-2 on a preparing stripe', palette.ink2, palette.preparingB],
    ['hypothetical text on its ground', palette.hypotheticalText, palette.hypotheticalGround],
    ['ink on the hypothetical ground (a picked row, a What-if card)', palette.ink, palette.hypotheticalGround],
    ['ink-2 on the hypothetical ground', palette.ink2, palette.hypotheticalGround],
    ['corrected text on its ground', palette.correctedText, palette.correctedGround],
    ['ink on the corrected ground', palette.ink, palette.correctedGround],
  ];
}

/** The edge and focus pairs (3:1, WCAG 1.4.11) every appearance palette is held to. */
function appearanceEdgePairs(palette: AppearancePalette): [string, string, string][] {
  return [
    ['muted edge on paper', palette.muted, palette.paper],
    ['focus ring on paper', palette.focus, palette.paper],
    ['focus ring on paper-2', palette.focus, palette.paper2],
    ['cobalt action on paper', content.accent, palette.paper],
    ['hypothetical dashed edge on its ground', palette.hypotheticalEdge, palette.hypotheticalGround],
    ['focus ring on the hypothetical ground', palette.focus, palette.hypotheticalGround],
  ];
}

describe('Appearance (#666)', () => {
  describe.each(Object.entries(appearancePalettes))('%s', (_name, palette) => {
    const text = appearanceTextPairs(palette);
    it.each(text)('%s meets 4.5:1', (_pair, foreground, background) => {
      expect(contrast(foreground, background)).toBeGreaterThanOrEqual(4.5);
    });
    const edges = appearanceEdgePairs(palette);
    it.each(edges)('%s meets 3:1', (_pair, foreground, background) => {
      expect(contrast(foreground, background)).toBeGreaterThanOrEqual(3);
    });
  });

  it('gives both appearances the same roles, and Light is the export unchanged', () => {
    expect(Object.keys(appearancePalettes.dark).sort()).toEqual(Object.keys(appearancePalettes.light).sort());
    // Native and tests read the Light values through `content`, `status` and the focus ring.
    expect(content.paper).toBe(printed.paper);
    expect(content.ink).toBe('#111111');
    expect(status.danger.foreground).toBe('#8A2C07');
    expect(focusRing.onLight.color).toBe('#2C46E8');
  });

  it('starts Dark, on the sky Talk already started on, and pairs each appearance with a Talk theme', () => {
    expect(defaultAppearance).toBe('dark');
    expect(talkThemeForAppearance).toEqual({ light: 'daylight', dark: 'sky' });
    expect(appearancePalettes.dark.paper).toBe(universe.sky);
    expect(appearancePalettes.dark.ink).toBe(universe.label);
  });

  it('keeps meaning-bearing colours fixed: cobalt and cream on it, continuation yellow, ready teal', () => {
    expect(content.accent).toBe(printed.accent);
    expect(content.onAccent).toBe(printed.onAccent);
    expect(content.continue).toBe(printed.continue);
    expect(content.fresh).toBe(printed.fresh);
  });

  it('on the web, names each adaptive role as a custom property with its Light value as fallback', () => {
    expect(webAdaptive('paper2')).toBe('var(--ks-paper2, #F4EDD8)');
    expect(webAdaptive('dangerText')).toBe('var(--ks-danger-text, #8A2C07)');
    const sheet = appearanceStyleSheet();
    expect(sheet).toContain(`[data-ks-appearance="dark"]{${appearanceVariable('paper')}:#020308;`);
    expect(sheet).toContain('color-scheme:dark;');
    expect(sheet).toContain(`[data-ks-appearance="light"]{${appearanceVariable('paper')}:#FFFBF0;`);
  });
});

describe('A Scroll’s page (D-424)', () => {
  describe.each(Object.entries(scrollPagePalettes))('%s', (_name, page) => {
    // Every pair an appearance is held to, on the page's own palette, and figure text on a figure's plate.
    const text: [string, string, string][] = [
      ...appearanceTextPairs(page),
      ['ink on a figure plate', page.ink, page.plate],
      ['ink-2 on a figure plate', page.ink2, page.plate],
    ];
    it.each(text)('%s meets 4.5:1', (_pair, foreground, background) => {
      expect(contrast(foreground, background)).toBeGreaterThanOrEqual(4.5);
    });
    // A cobalt action on the page is edged in ink, so its boundary is the ink edge (WCAG 1.4.11): cobalt itself cannot
    // reach 3:1 on a warm near-black. Figures draw dark bodies in `solid` with an ink edge and light sides in `lit`.
    const edges: [string, string, string][] = [
      ...appearanceEdgePairs(page).filter(([pair]) => pair !== 'cobalt action on paper'),
      ['a cobalt action’s ink edge on the page', page.ink, page.paper],
      ['focus ring on a figure plate', page.focus, page.plate],
      ['a figure plate’s ink edge on the page', page.ink, page.paper],
      ['a lit side against a solid body', page.lit, page.solid],
    ];
    it.each(edges)('%s meets 3:1', (_pair, foreground, background) => {
      expect(contrast(foreground, background)).toBeGreaterThanOrEqual(3);
    });
  });

  it('is printed Light exactly in Light, and has every role in both appearances', () => {
    expect(Object.keys(scrollPagePalettes.dark).sort()).toEqual(Object.keys(scrollPagePalettes.light).sort());
    for (const [role, value] of Object.entries(appearancePalettes.light)) {
      expect(scrollPagePalettes.light[role as keyof typeof appearancePalettes.light]).toBe(value);
    }
    expect(scrollPage.plate).toBe(scrollPagePalettes.light.plate);
  });

  it('is never pure black nor pure white in Dark', () => {
    expect(scrollPagePalettes.dark.paper).not.toBe('#000000');
    expect(scrollPagePalettes.dark.ink).not.toBe('#FFFFFF');
  });

  it('on the web, takes the page’s palette inside a page, the dark one inside a dark root', () => {
    expect(webPageAdaptive('plate')).toBe('var(--ks-page-plate, #F4EDD8)');
    const sheet = scrollPageStyleSheet();
    expect(sheet).toContain('[data-ks-page]{--ks-paper:#FFFBF0;');
    expect(sheet).toContain('[data-ks-appearance="dark"] [data-ks-page]{--ks-paper:#17150F;');
    expect(sheet).toContain('--ks-page-plate:#221F18;');
  });
});
