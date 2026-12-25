/**
 * The New Universe palette (v3, D-060).
 *
 * `universe` holds the Universe file's foundations (`docs/v2/design/v3/universe/new-universe.html`):
 * one Paper and Ink pair, cobalt for you, a black sky, glass over it, and the chunky offset shadow
 * of everything that can be pressed. Talk's two themes are built from it in `talk-themes.ts`.
 */

/** Foundations shared by the Universe and Talk. Values are the design file's, not new ones. */
export const universe = {
  /** Behind every 3D scene and behind Talk: the sky is black with plain stars. */
  sky: '#020308',
  /** Every light surface: cards, chips, buttons, pills, and other people's bubbles. */
  paper: '#FFFDF2',
  /** Quiet fill on paper: picked rows, a docked card. */
  paper2: '#F4EDD8',
  /** Text, 2 px borders and primary buttons on Paper. */
  ink: '#15302A',
  /** Secondary text on Paper (Ink at about 70 %). */
  ink2: '#566962',
  /** You: own bubbles, Send, the primary action. */
  cobalt: '#2C46E8',
  /** Focus rings and "picked"; never "mine" (T3 Q2). */
  focus: '#FFE44D',
  /** The flash on a quoted original after a jump, and matched letters. */
  highlight: '#FFEC7A',
  /** "You were here" dot and level chips. */
  orange: '#FF684C',
  fresh: '#14C79B',
  /** The rippling dot of "since you were here". */
  red: '#FF3B30',
  /** Text on the sky. */
  label: '#FFFDF2',
  /** Secondary text on the sky (Paper at 72 %). */
  label2: 'rgba(255,253,242,0.72)',
  /** Glass over the sky: tab bars, headers, date capsules. A client without blur draws the fill alone. */
  glass: {
    fill: 'rgba(10,20,28,0.42)',
    edge: 'rgba(255,255,255,0.15)',
    blur: 22,
    saturate: 1.35,
  },
  /** The offset shadow of pressable things, as `box-shadow` strings (T3: 0 4px 0 on bubbles, 0 5px 0 on chips). */
  shadow: {
    chip: '0px 5px 0px 0px rgba(0,0,0,0.25)',
    bubbleOther: '0px 4px 0px 0px rgba(0,0,0,0.28)',
    bubbleOwn: '0px 4px 0px 0px rgba(0,0,0,0.35)',
    card: '0px 5px 0px 0px rgba(0,0,0,0.28)',
  },
} as const;
