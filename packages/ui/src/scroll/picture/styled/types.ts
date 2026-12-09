import type { PictureState, PictureStyleId } from '@knowscroll/scroll-model';
import { PICTURE_STYLE_IDS } from '../../model';

/**
 * The types of the styled picture engine: what a style may change (`PictureStyle`), what the pen draws with (`Pen`) and
 * what a drawer hands back (`StyledDrawing`). The pen is a TypeScript port of the round-6 prototype's `kit.js`; the
 * header comment of `pen.ts` lists its calls.
 */

/** The nine picture styles the owner chose (scroll-model's list, D-455). A style's drawing may not be ported yet (`pictureStyleOf`). */
export { PICTURE_STYLE_IDS, type PictureStyleId };

/** The three accents the default palette (`basePalette`) can wear. */
export type BaseAccentId = 'blue' | 'marker' | 'red';

/** One accent per style, or a choice among a few: the base three, and each of the styles of round 6 names its own. */
export type AccentId =
  | BaseAccentId
  | 'amber'
  | 'chalk'
  | 'pink'
  | 'rubric'
  | 'tomato'
  | 'teal'
  | 'indigo'
  | 'vermilion'
  | 'ultramarine'
  | 'viridian';

/** The bundled fonts a style may use (`packages/design-tokens/fonts/`). */
export const PICTURE_FONT_FAMILIES = [
  'Source Serif 4',
  'Patrick Hand',
  'Barlow Condensed',
  'Schoolbell',
  'Bricolage Grotesque',
  'Old Standard TT',
  'Nunito',
  'Fredoka',
  'Edu SA Beginner',
] as const;
export type PictureFontFamily = (typeof PICTURE_FONT_FAMILIES)[number];

/**
 * Every colour a drawing uses. Text colours meet WCAG AA (4.5:1) on `paper`, shapes that carry meaning meet 3:1. `warm`
 * and `cool` are see-through fills with a solid line; one accent per picture.
 */
export interface Palette {
  readonly dark: boolean;
  readonly accent: AccentId;
  readonly paper: string;
  readonly ink: string;
  readonly ink2: string;
  readonly faint: string;
  readonly pencil: string;
  readonly dot: string;
  readonly well: string;
  readonly rule: string;
  readonly onInk: string;
  readonly warm: string;
  readonly warmSee: string;
  readonly cool: string;
  readonly coolSee: string;
  readonly acc: string;
  readonly accText: string;
  readonly accLine: string;
  readonly onAcc: string;
  readonly swipe: string;
  readonly accSee: string;
  /** The colour of the halo behind a label, when it is not the paper. */
  readonly halo?: string;
  /** The hatching colour of a style that hatches (`sketch`). */
  readonly hatch?: string;
}

export type ToneName = 'ink' | 'ink2' | 'faint' | 'acc' | 'onAcc' | 'onInk' | 'warm' | 'cool';

export type LayerName = 'ground' | 'back' | 'shapes' | 'lines' | 'labels' | 'top';

export interface Box {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/** A point of a path. */
export type Point = readonly [number, number];

/** What a part looks like in each of its three looks (not reached, reached, accent). `basePart` in `pen.ts` is the default. */
export interface PartLook {
  readonly ghost: {
    readonly stroke: string;
    readonly width: number;
    readonly dash: string | null;
    readonly opacity: number;
  };
  readonly fill: string;
  readonly stroke: string;
  readonly width: number;
  readonly hatch: string | null;
  readonly filter: string | null;
  readonly accFill: string;
  readonly accStroke: string;
  readonly accWidth: number;
  readonly accHatch: string | null;
  /** `fade`: a fill part fades in. `draw`: its outline draws on while the fill fades in. */
  readonly reveal: 'fade' | 'draw';
  /** A second, offset outline, in px, as if drawn twice. */
  readonly double: number;
  /** The colour behind an accented line. */
  readonly glow: string | null;
}

/** What a drawer asks of a part. */
export interface PartOptions {
  readonly d: string;
  readonly kind?: 'fill' | 'line';
  /** `'light'` for a big pale shape, or a colour. */
  readonly fill?: string;
  readonly accFill?: string;
  readonly tone?: 'warm' | 'cool' | undefined;
  readonly width?: number;
  /** The arrow head of a line part, as path data. */
  readonly head?: string;
  readonly layer?: LayerName;
  readonly level?: number;
}

/** What a style's `part` hook sees of the part being made. */
export interface PartContext {
  readonly line: boolean;
  readonly light: boolean;
  readonly tone: 'warm' | 'cool' | null;
  readonly w: number;
  readonly id: string;
  readonly k: Pen;
}

/**
 * What a style adds to every part it draws (`PictureStyle.partExtras`): the shadow of a paper cut-out, the second wash of a
 * watercolour. The pen calls the hook once, after the part's own shapes are built and before the part is first set; the
 * extras may add shapes to `part.g` (and `part.ink`, `part.acc`) and, if they move with the part, return what to call.
 */
export interface PartExtras {
  /**
   * Called each time the part's own looks change, after they are set: `level` 0 to 1 is how far the part is reached, `focus`
   * is how much of the accent look it has (already multiplied by `level`, so it is 0 while the part is not reached).
   */
  set(level: number, focus: number): void;
}

export interface SwipeOptions {
  readonly color?: string | undefined;
  readonly layer?: LayerName;
}

/** The highlight behind a label: `set(v)` 0 hidden, 1 fully on. */
export interface Swipe {
  readonly el: SVGElement;
  set(value: number): void;
}

export type Pose = 'stand' | 'point' | 'walk' | 'think' | 'wave';

export interface FigureOptions {
  readonly facing?: 1 | -1;
  readonly tone?: 'acc';
  readonly layer?: LayerName;
}

export interface FontPair {
  readonly hand: string;
  readonly serif: string;
}

/**
 * A style is plain data plus a few hooks. Anything it leaves out comes from the defaults (`styles/style.ts`).
 * `fonts` are the bundled families it needs loaded before anything is drawn; `fontLoad` the CSS font strings checked.
 */
export interface PictureStyle {
  readonly id: PictureStyleId;
  readonly name: string;
  readonly short: string;
  readonly blurb: string;
  readonly suits: readonly string[];
  readonly font: FontPair;
  readonly fonts: readonly PictureFontFamily[];
  readonly fontLoad: readonly string[];
  readonly type: {
    readonly upper: boolean;
    readonly spacing: number;
    readonly weight: number;
    readonly italic: boolean;
  };
  /** Hand-drawn wobble of the pen; 0 is clean geometry. */
  readonly wobble: number;
  readonly accent: AccentId;
  readonly accents: readonly AccentId[];
  palette(dark: boolean, accent: AccentId): Palette;
  /** The width of the paper halo behind labels. */
  readonly halo: number;
  part: ((pal: Palette, o: PartOptions, c: PartContext, base: PartLook) => Partial<PartLook> | null) | null;
  /**
   * The extras of a part (`part.extras` of the prototype's wish list): called by the pen after a part is built, with the pen,
   * the part and the options the drawer gave it. May add elements to the part and return what follows the part's level.
   */
  partExtras: ((k: Pen, part: Part, o: PartOptions) => PartExtras | null) | null;
  defs: ((k: Pen, defs: SVGDefsElement) => void) | null;
  ground: ((k: Pen, height: number, layer: SVGGElement) => void) | null;
  swipe: ((k: Pen, box: Box, o: SwipeOptions) => Swipe) | null;
  figure: ((k: Pen, x: number, feetY: number, h: number, pose: Pose, o: FigureOptions) => SVGGElement) | null;
  readonly css: string;
}

/** The hooks and data a style definition gives; the rest is inherited from the defaults. */
export type StyleDefinition = Partial<Omit<PictureStyle, 'id' | 'type'>> & {
  readonly id: PictureStyleId;
  readonly type?: Partial<PictureStyle['type']>;
};

// ---------------------------------------------------------------------------------------------------------------- the pen

export interface TextOptions {
  readonly x?: number;
  readonly y?: number;
  /** The size in plate units before the reader's text scale. */
  readonly size?: number;
  readonly weight?: number;
  readonly anchor?: 'start' | 'middle' | 'end';
  /** Wrap to this width, shrinking down to `min`, in `lines` lines. */
  readonly maxW?: number;
  readonly lines?: number;
  readonly min?: number;
  readonly lh?: number;
  readonly tone?: ToneName;
  /** The part this label belongs to: the audit does not count it as sitting on its own part. */
  readonly own?: string | undefined;
  readonly font?: 'hand' | 'serif';
  readonly serif?: boolean;
  readonly halo?: boolean;
  /** A note under the 13 px floor: allowed down to 11. */
  readonly small?: boolean;
}

export interface Label {
  readonly el: SVGTextElement;
  readonly rows: number;
  readonly size: number;
  readonly lh: number;
  readonly height: number;
  readonly ascent: number;
  /** The leader line and the highlight that `Pen.label` adds. */
  lead?: SVGPathElement;
  swipe?: Swipe;
  tone(name: ToneName): Label;
  move(x: number, y: number, anchor?: 'start' | 'middle' | 'end'): Label;
  box(): Box;
}

export type Side = 'right' | 'left' | 'below' | 'above' | 'inside';

export interface Part {
  readonly id: string;
  readonly g: SVGGElement;
  readonly ghost: SVGPathElement;
  readonly ink: SVGGraphicsElement;
  readonly acc: SVGGraphicsElement;
  readonly kind: 'line' | 'fill';
  readonly d: string;
  readonly look: PartLook;
  blocked?: boolean;
  /** Glide between the three looks: `level` 0 to 1 (not reached to reached), `focus` 0 to 1 (the accent). */
  set(level: number, focus?: number): void;
  /** How far the part is reached now, 0 to 1. */
  level(): number;
  bbox(): Box;
}

/** A hand-drawn path maker: every method returns path data. */
export interface HandPen {
  line(x1: number, y1: number, x2: number, y2: number, amp?: number): string;
  poly(pts: readonly Point[], closed?: boolean, amp?: number): string;
  rect(x: number, y: number, w: number, h: number, rad?: number, amp?: number): string;
  circle(cx: number, cy: number, rad: number, amp?: number): string;
  ellipse(cx: number, cy: number, rx: number, ry: number, amp?: number): string;
  arc(cx: number, cy: number, rad: number, a0: number, a1: number, amp?: number): string;
  curve(pts: readonly Point[], amp?: number): string;
  blob(cx: number, cy: number, rx: number, ry: number, lumpy?: number): string;
  arrow(pts: readonly Point[], o?: { readonly head?: number }): { shaft: string; head: string; angle: number };
  rnd: () => number;
}

/** What the reader is looking at, for the pen's `follow`: the items reached as a continuous number, and the lit ids. */
export interface FollowState {
  readonly upTo?: number | undefined;
  readonly upToNext?: number | undefined;
  readonly lit?: readonly string[] | undefined;
  readonly t?: number | undefined;
  readonly reduced?: boolean | undefined;
}

export interface FollowItem {
  readonly id: string;
  readonly part?: Part;
  readonly parts?: readonly Part[];
  readonly label?: Label;
}

export interface PenOptions {
  readonly style: PictureStyle;
  readonly dark: boolean;
  readonly accent?: AccentId | undefined;
  readonly seed: string;
  /** The reader's text scale, 1 or more: every label size is multiplied by it. */
  readonly textScale?: number;
  /** The plate height to start from; `finish` sets the real one. */
  readonly H?: number;
  /** Slide a label that would leave the plate sideways back inside. */
  readonly slide?: boolean;
}

export interface Pen {
  readonly W: number;
  readonly H: number;
  readonly uid: number;
  /** The reader's text scale this pen draws at. */
  readonly ts: number;
  readonly pal: Palette;
  readonly font: FontPair;
  readonly style: PictureStyle;
  readonly svg: SVGSVGElement;
  readonly defs: SVGDefsElement;
  readonly pen: HandPen;
  /** Creates an SVG element with attributes (null and undefined are left off) and appends it to `parent`. */
  el<K extends keyof SVGElementTagNameMap>(
    tag: K,
    attrs?: Record<string, string | number | null | undefined>,
    parent?: Element | null,
  ): SVGElementTagNameMap[K];
  penFor(partId: string): HandPen;
  layer(name: LayerName): SVGGElement;
  /** An id unique to this svg, for defs. */
  id(name: string): string;
  part(partId: string, opt: PartOptions): Part;
  partById(partId: string): Part | undefined;
  /** Puts the part at full focus (the accent look) at the level it has now; the next `update` of the drawing lets it go. */
  emphasise(partId: string | undefined): void;
  measure(text: string, size: number, o?: Pick<TextOptions, 'font' | 'serif' | 'weight'>): number;
  text(where: LayerName | Element | null | undefined, text: string, o?: TextOptions): Label;
  swipe(box: Box, o?: SwipeOptions): Swipe;
  clipId(): string;
  block(box: Box, own?: string): void;
  blockPart(part: Part, pad?: number): void;
  place(
    lab: Label,
    target: Box,
    sides?: readonly Side[],
    gap?: number,
    own?: string,
    po?: { readonly slide?: boolean },
  ): { ok: boolean; box: Box };
  figure(x: number, feetY: number, h: number, pose?: Pose, o?: FigureOptions): SVGGElement;
  /** Sets the viewBox to `0 0 360 H` (H clamped to 220..360) and lays the style's ground. Returns H. */
  finish(h?: number): number;
  label(
    target: Part | Box,
    text: string,
    o?: {
      readonly size?: number;
      readonly maxW?: number;
      readonly lines?: number;
      readonly sides?: readonly Side[];
      readonly gap?: number;
      readonly inside?: boolean;
      readonly lead?: number;
    },
  ): Label;
  follow(state: FollowState | null, items: readonly FollowItem[]): { level: number; focus: number }[];
  /**
   * Geometry self-check of what is on the plate now: text outside it, under size, over other text, over a stroke or over
   * a filled part. `scale` is the screen pixels of one plate unit (1 when the plate is drawn at its own size).
   */
  audit(scale?: number): string[];
}

// ---------------------------------------------------------------------------------------------------------------- a drawer

/**
 * Where the reader is between two states of the picture: `from` and `to` are indexes into the picture's list of states,
 * `t` is how far from the first to the second (0 to 1). One whole index is `{ from: i, to: i, t: 0 }`. The prototype's
 * single number `pos` (a paragraph index plus a fraction) is the special case of two neighbours; `tweenAtPos` turns one
 * into the other.
 */
export interface Tween {
  readonly from: number;
  readonly to: number;
  readonly t: number;
}

/** What a drawer is given besides the picture and its states. */
export interface DrawEnv {
  readonly style: PictureStyle;
  readonly dark: boolean;
  /** The picture's id: it seeds the wobble, so a picture is drawn the same way every time. */
  readonly seed: string;
  readonly textScale: number;
  readonly accent?: AccentId | undefined;
}

/** A drawn picture. `update` moves it between states; `audit` lists faults of what is on the plate now. */
export interface StyledDrawing {
  /** The plate height the drawing chose, in viewBox units (the width is 360). */
  readonly height: number;
  /** Words the drawer moved from the drawing to the caption (a note that did not fit). */
  readonly caption: string | undefined;
  update(position: Tween): void;
  /** Puts a part at full focus (a tapped linked phrase); `update` lets it go. */
  pulse(partId: string): void;
  /** Faults of what is on the plate now (`Pen.audit`); `scale` is the screen pixels of one plate unit. */
  audit(scale?: number): string[];
  dispose(): void;
}

/** The states a picture goes through in the document, in reading order. */
export type StateList = readonly PictureState[];
