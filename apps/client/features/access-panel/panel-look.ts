import { appearancePalettes, talkThemes, universe } from '@knowscroll/design-tokens';
import { useTalkTheme } from '@knowscroll/ui';

/**
 * The colours of the panel in Light and in Dark. All are the app's own values: ink on cream as the Universe and Talk have it in
 * Light, the night sky in Dark. Plain values and not `content` roles, so Android follows the appearance too.
 */
export interface PanelLook {
  readonly ground: string;
  /** The tabs' ground, the head of the grid and the parts that are always on. */
  readonly sunken: string;
  readonly card: string;
  readonly edge: string;
  readonly line: string;
  readonly ink: string;
  readonly quiet: string;
  readonly danger: string;
  readonly good: string;
  /** What is chosen: a tab, a group, a main button. */
  readonly chosen: string;
  readonly onChosen: string;
  /** The column of the switch for everybody. */
  readonly everybody: string;
  readonly switchOff: string;
  readonly knob: string;
  /** The knob of a switch of the group Admin, which is always on. */
  readonly fixedKnob: string;
  readonly on: { readonly fill: string; readonly ink: string };
  readonly coming: { readonly fill: string; readonly ink: string };
  readonly bar: string;
  /** Seen in Dark only, where the bar and what is under it are nearly the same. */
  readonly barEdge: string;
}

const { light, dark } = appearancePalettes;
const looks: Readonly<Record<'daylight' | 'sky', PanelLook>> = {
  daylight: {
    ground: universe.paper,
    sunken: universe.paper2,
    card: talkThemes.daylight.input.fill,
    edge: light.rule,
    line: universe.paper2,
    ink: universe.ink,
    quiet: universe.ink2,
    danger: talkThemes.daylight.danger,
    good: light.freshInk,
    chosen: universe.ink,
    onChosen: universe.paper,
    everybody: talkThemes.daylight.group.selected,
    switchOff: light.rule,
    knob: talkThemes.daylight.input.fill,
    fixedKnob: talkThemes.daylight.input.fill,
    on: { fill: light.hypotheticalGround, ink: universe.ink },
    coming: { fill: light.highlight, ink: universe.ink },
    bar: universe.ink,
    barEdge: universe.ink,
  },
  sky: {
    ground: universe.sky,
    sunken: dark.nav,
    card: dark.paper2,
    edge: dark.rule,
    line: dark.rule,
    ink: universe.label,
    quiet: dark.ink2,
    danger: dark.dangerText,
    good: dark.freshInk,
    chosen: universe.paper,
    onChosen: universe.ink,
    everybody: talkThemes.sky.selected,
    switchOff: dark.muted,
    knob: universe.paper,
    fixedKnob: universe.ink,
    on: { fill: dark.hypotheticalGround, ink: universe.label },
    coming: { fill: dark.highlight, ink: universe.label },
    bar: dark.nav,
    barEdge: dark.muted,
  },
};

export const usePanelLook = (): PanelLook => looks[useTalkTheme().name];
