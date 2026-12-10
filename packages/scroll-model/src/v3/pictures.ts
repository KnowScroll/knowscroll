import { z } from '../zod.js';
import { LocalId, plainText } from '../primitives.js';
import { FIELD_LIMITS_V3 as F } from './limits.js';

/**
 * The picture kinds of `scroll-document.v3` (#756, decision A1): a closed set of things one general renderer draws.
 * A picture is data the writer fills with words, cited numbers and choices from closed lists; code lays it out, draws
 * it and derives its words. Nothing in a picture is a colour, a coordinate, markup or a size in pixels. The one
 * position a writer gives is a plan's coarse cell, the way the v1 `diagram` grid already allows.
 *
 * A kind is added by adding its data here, its state rules and words in `picture-rules.ts`, and its drawing in
 * `packages/ui/src/scroll/picture`. No picture in document v3 names a drawing kit.
 */
export const PICTURE_KINDS = [
  'statement',
  'flow',
  'cycle',
  'grid',
  'chart',
  'plan',
  'curve',
  'scatter',
  'timeline',
  'links',
  'slots',
  'exchange',
  'amounts',
] as const;
export type PictureKind = (typeof PICTURE_KINDS)[number];

/**
 * The six kinds every client that reads document v3 has always drawn. A client that does not say which kinds it can draw
 * (`ClientCapabilities.pictureKinds`) is taken to draw exactly these, so it is never sent a picture it has no drawing for
 * (#895, D-476). The seven kinds added after it (`curve` to `amounts`) are sent only to a client that names them.
 */
export const ORIGINAL_PICTURE_KINDS = [
  'statement',
  'flow',
  'cycle',
  'grid',
  'chart',
  'plan',
] as const satisfies readonly PictureKind[];

/**
 * What an item means, never what colour it is: `warm` for heat, light or danger, `cool` for cold or water, `mark` for
 * the one thing the text is pointing at. The renderer maps each to a fixed colour that reads on both page grounds.
 */
export const TONES = ['warm', 'cool', 'mark'] as const;
export const Tone = z.enum(TONES);
export type Tone = z.infer<typeof Tone>;

/**
 * One named thing in a picture: a step, a place on a ring, a cell's row. Its `id` is what a linked phrase names and
 * what a state lights. `note` is the sentence a reader is given when the item is picked or reached by a scrub.
 */
export const PictureItem = z.strictObject({
  id: LocalId,
  label: plainText(1, F.itemLabelChars),
  note: plainText(1, F.itemNoteChars).optional(),
  tone: Tone.optional(),
});
export type PictureItem = z.infer<typeof PictureItem>;

/**
 * A figure as a passage writes it (D-208): digits with an optional sign, thousands commas and decimals (`"147"`,
 * `"93.6"`, `"1,000"`, `"-12"`). Its words and unit are other fields, so a value can be found in a cited passage
 * exactly as written.
 */
export const FigureText = z
  .string()
  .max(F.valueChars)
  .regex(/^-?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?$/u, { message: 'figure_format' });

/** A value as a number: thousands commas dropped. `FigureText` has already admitted the form. */
export function figureValue(text: string): number {
  return Number(text.replaceAll(',', ''));
}

const head = {
  id: LocalId,
  /** What the picture is of, in a few words: the figure's name for a screen reader and its heading in text. */
  title: plainText(1, F.pictureTitleChars),
  /** A short line under the picture, such as "Schematic, after John Snow's 1855 map". */
  caption: plainText(1, F.captionChars).optional(),
};

/** A typographic picture: the one picture every Scroll can have (decision D1). */
export const StatementBody = z.discriminatedUnion('form', [
  /** One number and what it is: "23.4°", "Earth's lean". */
  z.strictObject({
    form: z.literal('number'),
    value: plainText(1, F.valueChars),
    label: plainText(1, F.pictureTitleChars),
    tone: Tone.optional(),
  }),
  /** One quotation, set large, with who said it, where and when. */
  z.strictObject({
    form: z.literal('quote'),
    text: plainText(1, F.quoteChars),
    who: plainText(1, F.citeChars),
    work: plainText(1, F.citeChars).optional(),
    year: plainText(1, 12).optional(),
  }),
  /** A short labelled list. */
  z.strictObject({ form: z.literal('list'), items: z.array(PictureItem).min(2).max(5) }),
]);
export type StatementBody = z.infer<typeof StatementBody>;

export const StatementPicture = z.strictObject({ ...head, kind: z.literal('statement'), statement: StatementBody });

/** Steps in order, an arrow from each to the next: a process, or a chain of causes. */
export const FlowPicture = z.strictObject({
  ...head,
  kind: z.literal('flow'),
  steps: z.array(PictureItem).min(2).max(6),
});

/** Items around a ring, each leading to the next and the last back to the first, with an optional thing at the centre. */
export const CyclePicture = z.strictObject({
  ...head,
  kind: z.literal('cycle'),
  centre: PictureItem.optional(),
  items: z.array(PictureItem).min(3).max(8),
});

export const GRID_CELL_SIZES = ['small', 'large'] as const;

/**
 * A table of short cells under row and column headings: a 2 × 2 of choices, or a comparison. `size` lets one cell
 * outweigh the rest ("three small costs, one huge one"); it is a meaning the renderer draws, never a measurement.
 */
export const GridPicture = z.strictObject({
  ...head,
  kind: z.literal('grid'),
  columns: z
    .array(z.strictObject({ id: LocalId, label: plainText(1, F.itemLabelChars) }))
    .min(1)
    .max(3),
  rows: z
    .array(z.strictObject({ id: LocalId, label: plainText(1, F.itemLabelChars) }))
    .min(1)
    .max(4),
  cells: z
    .array(
      z.strictObject({
        id: LocalId,
        row: LocalId,
        column: LocalId,
        text: plainText(1, F.cellTextChars),
        size: z.enum(GRID_CELL_SIZES).optional(),
        tone: Tone.optional(),
        note: plainText(1, F.itemNoteChars).optional(),
      }),
    )
    .min(1)
    .max(12),
});

export const CHART_FORMS = ['bars', 'line'] as const;

/**
 * Bars or a line of cited numbers. Each value is a figure as its passage writes it (D-208), and the scale is code's.
 * `values: 'hidden'` draws the shape without printing the numbers, for a chart whose exact figures the text should
 * not stress; the text version still states them.
 */
export const ChartPicture = z.strictObject({
  ...head,
  kind: z.literal('chart'),
  form: z.enum(CHART_FORMS),
  unit: plainText(1, F.unitChars).optional(),
  values: z.enum(['shown', 'hidden']),
  points: z
    .array(
      z.strictObject({
        id: LocalId,
        label: plainText(1, 24),
        value: FigureText,
        tone: Tone.optional(),
        note: plainText(1, F.itemNoteChars).optional(),
      }),
    )
    .min(2)
    .max(16),
  /** Points the chart labels on the drawing itself ("Handle removed"). */
  marks: z.array(z.strictObject({ point: LocalId, label: plainText(1, F.itemLabelChars) })).max(3),
});

/** A cell of a plan's coarse grid. A plan is at most 12 × 12, so a cell names a block, never a point. */
export const PlanCell = z.strictObject({
  column: z.number().int().min(0).max(11),
  row: z.number().int().min(0).max(11),
});
export type PlanCell = z.infer<typeof PlanCell>;

export const PLAN_MARKS = ['dot', 'block', 'ring'] as const;

/**
 * A schematic plan on a coarse grid: straight ways (streets, rivers, wires), places on cells, tallies that pile up at
 * cells (deaths at a house) and can arrive step by step (day by day), regions code works out as "nearer to this place
 * than to any of these others", and routes from place to place. It is a diagram, never a map to scale; its caption
 * says what it is drawn after.
 */
export const PlanPicture = z.strictObject({
  ...head,
  kind: z.literal('plan'),
  size: z.strictObject({
    columns: z.number().int().min(6).max(12),
    rows: z.number().int().min(6).max(12),
  }),
  ways: z
    .array(
      z.strictObject({ id: LocalId, label: plainText(1, F.itemLabelChars).optional(), from: PlanCell, to: PlanCell }),
    )
    .max(12),
  places: z
    .array(
      z.strictObject({
        id: LocalId,
        label: plainText(1, F.itemLabelChars),
        at: PlanCell,
        mark: z.enum(PLAN_MARKS),
        tone: Tone.optional(),
        note: plainText(1, F.itemNoteChars).optional(),
      }),
    )
    .min(1)
    .max(12),
  tallies: z
    .array(
      z.strictObject({
        at: PlanCell,
        count: z.number().int().min(1).max(40),
        /** The step (an index of `steps`) at which these arrive; without one they are there from the start. */
        step: z.number().int().min(0).max(11).optional(),
      }),
    )
    .max(64),
  /** The names of the steps tallies arrive in ("31 Aug", "1 Sep" …), in order. */
  steps: z.array(plainText(1, 24)).min(2).max(12).optional(),
  regions: z
    .array(
      z.strictObject({
        id: LocalId,
        label: plainText(1, F.itemLabelChars),
        /** The place whose region it is: every cell nearer to it than to any other place in `among`. */
        nearest: LocalId,
        among: z.array(LocalId).min(2).max(8),
      }),
    )
    .max(3),
  routes: z
    .array(
      z.strictObject({ id: LocalId, label: plainText(1, F.itemLabelChars).optional(), from: LocalId, to: LocalId }),
    )
    .max(4),
});

/**
 * A place in an idea, never a measurement: a whole step from 0 to 10 along an axis, the way a plan's cell is a block and
 * not a point. The picture's drawing turns a step into room on the plate; two steps that are one apart read as "about
 * here" and "a little further on", which is all a sketch of an idea can honestly say.
 */
export const CoarseStep = z.number().int().min(0).max(10);
export type CoarseStep = z.infer<typeof CoarseStep>;

/** The members every item of the newer kinds has: what a state can light, and what a pick or a scrub reads out. */
const itemShape = {
  id: LocalId,
  label: plainText(1, F.itemLabelChars),
  note: plainText(1, F.itemNoteChars).optional(),
  tone: Tone.optional(),
};

const axisLabel = plainText(1, F.itemLabelChars);

export const CURVE_SHAPES = ['line', 'flat', 'rise', 'log', 's-curve', 'hill', 'bowl', 'fall', 'spike'] as const;
export type CurveShape = (typeof CURVE_SHAPES)[number];

/**
 * A quantity changing along something (time, size, a setting), and points the text walks along it: the loss against a
 * step size, a voltage over time, how much of a thing is made as more is given. A curve is a named shape, never a list
 * of numbers, so it is always a sketch and the plate says "sketch, not to scale". Each item is exactly one of a marked
 * point (`at`), a stretch (`span`) or a ball that hops along the curve (`hops`, the steps of a walk). `upTo` counts
 * items. `reveal: 'follow'` inks a curve only as far as the items reached (a trace drawn over time; the items then run
 * left to right); `'all'` draws it whole from the start (a landscape a ball walks on). Choose it when the idea is "this
 * changes as that does"; a set of separate amounts is a chart, and steps with nothing measured changing are a flow.
 */
export const CurvePicture = z.strictObject({
  ...head,
  kind: z.literal('curve'),
  /** What runs along the bottom, and what it measures up the side, each in a few words from the text. */
  x: z.strictObject({ label: axisLabel }),
  y: z.strictObject({ label: axisLabel }),
  curves: z
    .array(
      z.strictObject({
        id: LocalId,
        shape: z.enum(CURVE_SHAPES),
        label: plainText(1, F.itemLabelChars).optional(),
        tone: Tone.optional(),
      }),
    )
    .min(1)
    .max(3),
  items: z
    .array(
      z.strictObject({
        ...itemShape,
        /** The curve it sits on; the first one when left out. */
        curve: LocalId.optional(),
        at: CoarseStep.optional(),
        span: z.strictObject({ from: CoarseStep, to: CoarseStep }).optional(),
        hops: z.array(CoarseStep).min(2).max(8).optional(),
      }),
    )
    .min(1)
    .max(6),
  /** A level or a drop line across the plot ("the threshold"); with `with`, drawn only when that item is reached. */
  lines: z
    .array(
      z.strictObject({
        id: LocalId,
        axis: z.enum(['x', 'y']),
        at: CoarseStep,
        label: plainText(1, F.itemLabelChars),
        with: LocalId.optional(),
      }),
    )
    .max(3),
  reveal: z.enum(['all', 'follow']),
});

export const SCATTER_EXTENTS = ['small', 'medium', 'large'] as const;
export const SCATTER_FORMS = ['band', 'blob'] as const;
export const SCATTER_LEANS = ['flat', 'rising', 'falling', 'upright'] as const;
export const SCATTER_BENDS = ['none', 'hill', 'bowl'] as const;
export const SCATTER_FITS = ['line', 'smooth', 'through'] as const;
/** The most points a scatter draws in all its groups; code places them, so the writer only says how many a cloud has. */
export const SCATTER_MAX_POINTS = 60;

const scatterAxis = z.strictObject({
  label: axisLabel,
  /** The words at the two ends, from left to right or bottom to top: "hotter" and "cooler". */
  low: plainText(1, 24).optional(),
  high: plainText(1, 24).optional(),
});

/**
 * Where things sit in a two-way space and how they group: words as points, stars by colour and brightness, a line that
 * fits the points or fits them too closely, one case that moves. A group is a cloud code fills with points (seeded by the
 * picture's and the group's ids, so it never changes between draws); the writer gives its place, its size, its form and
 * how many points it has. An item is a cloud picked out (`group`), a line over a cloud (`fit`) or one point that moves
 * (`path`). Always a sketch. `upTo` counts items; a group that is not an item is drawn from the start.
 */
export const ScatterPicture = z.strictObject({
  ...head,
  kind: z.literal('scatter'),
  x: scatterAxis,
  y: scatterAxis,
  groups: z
    .array(
      z.strictObject({
        id: LocalId,
        label: plainText(1, F.itemLabelChars).optional(),
        at: z.strictObject({ x: CoarseStep, y: CoarseStep }),
        extent: z.enum(SCATTER_EXTENTS),
        form: z.enum(SCATTER_FORMS),
        lean: z.enum(SCATTER_LEANS).optional(),
        bend: z.enum(SCATTER_BENDS).optional(),
        count: z.number().int().min(4).max(30),
        /** `hollow` draws rings, for a second kind of point (cases held back, a test set). */
        marker: z.enum(['solid', 'hollow']).optional(),
      }),
    )
    .min(1)
    .max(4),
  items: z
    .array(
      z.strictObject({
        ...itemShape,
        group: LocalId.optional(),
        fit: z.strictObject({ form: z.enum(SCATTER_FITS), group: LocalId }).optional(),
        path: z
          .array(z.strictObject({ x: CoarseStep, y: CoarseStep }))
          .min(1)
          .max(5)
          .optional(),
      }),
    )
    .min(1)
    .max(6),
});

export const TIMELINE_LENGTHS = ['moment', 'short', 'medium', 'long'] as const;

/**
 * When things happen, or how long each lasts next to the others, with time running down the plate. It is dated when its
 * axis gives both ends (`from` and `to`, figures as the text writes them) and every item then gives `at`, and `until`
 * for a stretch; otherwise it is undated, an item may give a qualitative `length`, items are spaced evenly in order, and
 * the plate says "sketch, not to scale". `when` is the words printed under an item's label ("1781", "about a thousandth
 * of a second"). Items are in time order. `upTo` counts items. Steps with no sense of date or duration are a flow.
 */
export const TimelinePicture = z.strictObject({
  ...head,
  kind: z.literal('timeline'),
  axis: z
    .strictObject({
      label: plainText(1, F.itemLabelChars).optional(),
      from: FigureText.optional(),
      to: FigureText.optional(),
    })
    .optional(),
  items: z
    .array(
      z.strictObject({
        ...itemShape,
        when: plainText(1, 24).optional(),
        at: FigureText.optional(),
        until: FigureText.optional(),
        length: z.enum(TIMELINE_LENGTHS).optional(),
      }),
    )
    .min(2)
    .max(7),
});

export const LINKS_LAYOUTS = ['columns', 'rows', 'sentence'] as const;
export const LINK_WEIGHTS = ['strong', 'medium', 'weak'] as const;
/** The most groups (columns or rows) a links picture has, and so the highest `group` number plus one. */
export const LINKS_MAX_GROUPS = 4;

/**
 * Who is joined to whom, and how strongly: a small network in layers, words attending to words, a gate and its experts,
 * a walk down a tree. `columns` runs the groups left to right, `rows` top to bottom, and `sentence` sets every node in
 * one row in reading order with the links as arcs over it. A link joins nodes of neighbouring groups or of the same
 * group. A node is inked from the first link that touches it (or from the start with `always`); `upTo` counts links.
 * `weight` and `value` only where the text says how strong; `value` on every link or on none.
 */
export const LinksPicture = z.strictObject({
  ...head,
  kind: z.literal('links'),
  layout: z.enum(LINKS_LAYOUTS),
  directed: z.boolean().optional(),
  nodes: z
    .array(
      z.strictObject({
        ...itemShape,
        /** Which column or row it sits in, from 0; ignored by `sentence`. */
        group: z
          .number()
          .int()
          .min(0)
          .max(LINKS_MAX_GROUPS - 1)
          .optional(),
        /** Inked from the start rather than from its first link. */
        always: z.boolean().optional(),
      }),
    )
    .min(2)
    .max(12),
  links: z
    .array(
      z.strictObject({
        id: LocalId,
        from: LocalId,
        to: LocalId,
        note: plainText(1, F.itemNoteChars).optional(),
        weight: z.enum(LINK_WEIGHTS).optional(),
        value: FigureText.optional(),
        label: plainText(1, 12).optional(),
        tone: Tone.optional(),
      }),
    )
    .min(1)
    .max(16),
  /** A heading for each column or row, in group order. */
  groups: z
    .array(z.strictObject({ label: plainText(1, F.itemLabelChars) }))
    .max(LINKS_MAX_GROUPS)
    .optional(),
});

export const SLOTS_LAYOUTS = ['stack', 'grid'] as const;
/** The most levels of shading a grid cell has: 0 (none) to 4 (full), a qualitative amount and never a number. */
export const SLOT_MAX_LEVEL = 4;

const slotCell = z.strictObject({
  /** Given to any cell the text points at. In a grid a cell id names that place in every frame. */
  id: LocalId.optional(),
  value: plainText(1, 8).optional(),
  /** Stack only: how many of the base columns the cell covers, so a merged cell sits under the cells it swallowed. */
  span: z.number().int().min(1).max(12).optional(),
  /** Grid only: how full the cell is shaded, 0 to 4. */
  level: z.number().int().min(0).max(SLOT_MAX_LEVEL).optional(),
  /** Stack only. */
  tone: Tone.optional(),
});

/**
 * The same few cells holding values that change step by step: a string that shrinks as pairs merge, buckets a key lands
 * in, a table of scores becoming weights. A `stack` draws every frame as a row under the last, so the history stays in
 * view; the spans of each frame add up to the same total (the base columns, 3 to 12). A `grid` is one table of `columns`
 * across and at most six rows that shows the frame reached, so the values change in place; every frame lists the same
 * cells, row by row. A cell's `level` is a qualitative amount where the text gives no number, which makes the grid a
 * sketch. `upTo` counts frames (a grid shows frame number `upTo`).
 */
export const SlotsPicture = z.strictObject({
  ...head,
  kind: z.literal('slots'),
  layout: z.enum(SLOTS_LAYOUTS),
  /** Grid only: cells per row, 2 to 6. */
  columns: z.number().int().min(2).max(6).optional(),
  /** Grid only: what the rows and the columns are ("Queries", "Keys"). */
  rowTitle: plainText(1, 12).optional(),
  colTitle: plainText(1, 12).optional(),
  rowLabels: z.array(plainText(1, 6)).min(1).max(6).optional(),
  colLabels: z.array(plainText(1, 6)).min(1).max(6).optional(),
  frames: z
    .array(
      z.strictObject({
        id: LocalId,
        label: plainText(1, F.itemLabelChars),
        note: plainText(1, F.itemNoteChars).optional(),
        cells: z.array(slotCell).min(1).max(36),
      }),
    )
    .min(2)
    .max(6),
});

export const EXCHANGE_ICONS = ['person', 'window', 'server', 'building'] as const;
export const EXCHANGE_ROLES = ['eavesdropper', 'attacker'] as const;

/**
 * Who sends what to whom, in order: a handshake, a request and its reply, a lookup that asks server after server, a
 * cookie sent with a request. Two or three parties stand side by side and the messages run down between them. A party
 * with a `role` is the one who listens or attacks, and sits in the middle of three so every message between the other two
 * passes it; its label says what it is, because colour alone must not carry a role. `both` is a two-way agreement,
 * `locked` a sealed message, `eye` says whether the party with a role can read it, and `stopAt` names a party the message
 * never gets past. `upTo` counts messages.
 */
export const ExchangePicture = z.strictObject({
  ...head,
  kind: z.literal('exchange'),
  parties: z
    .array(
      z.strictObject({
        ...itemShape,
        icon: z.enum(EXCHANGE_ICONS).optional(),
        role: z.enum(EXCHANGE_ROLES).optional(),
      }),
    )
    .min(2)
    .max(3),
  messages: z
    .array(
      z.strictObject({
        id: LocalId,
        from: LocalId,
        to: LocalId,
        /** Written on the arrow. */
        label: plainText(1, F.itemLabelChars),
        note: plainText(1, F.itemNoteChars).optional(),
        both: z.boolean().optional(),
        locked: z.boolean().optional(),
        eye: z.enum(['reads', 'blind']).optional(),
        stopAt: LocalId.optional(),
      }),
    )
    .min(1)
    .max(6),
});

/** The most levels of nodes an amounts picture has, top to bottom. */
export const AMOUNTS_MAX_LEVELS = 4;

/**
 * How much of something goes where: energy that is absorbed, sent back or lost, a budget, weights that add into one
 * output. The width of a band is its amount. With a `value` on every flow the widths follow the figures (as the text
 * writes them, with one `unit`); with none, each flow has a qualitative `size` from 1 to 5 and the plate says "sketch,
 * not to scale". A flow with no `from` enters the picture, one with no `to` leaves it, and `back` returns an amount to a
 * node higher up. Nodes are stacked in levels by the flows that feed them. `upTo` counts flows.
 */
export const AmountsPicture = z.strictObject({
  ...head,
  kind: z.literal('amounts'),
  unit: plainText(1, F.unitChars).optional(),
  nodes: z.array(z.strictObject(itemShape)).min(2).max(7),
  flows: z
    .array(
      z.strictObject({
        id: LocalId,
        from: LocalId.optional(),
        to: LocalId.optional(),
        label: plainText(1, F.itemLabelChars).optional(),
        note: plainText(1, F.itemNoteChars).optional(),
        size: z.number().int().min(1).max(5).optional(),
        value: FigureText.optional(),
        back: z.boolean().optional(),
        tone: Tone.optional(),
      }),
    )
    .min(2)
    .max(8),
});

export const Picture = z.discriminatedUnion('kind', [
  StatementPicture,
  FlowPicture,
  CyclePicture,
  GridPicture,
  ChartPicture,
  PlanPicture,
  CurvePicture,
  ScatterPicture,
  TimelinePicture,
  LinksPicture,
  SlotsPicture,
  ExchangePicture,
  AmountsPicture,
]);
export type Picture = z.infer<typeof Picture>;

/** One item a state can light, a scrub can reach or a pick can choose, in the picture's own order. */
export interface PictureItemView {
  readonly id: string;
  readonly label: string;
  readonly note?: string | undefined;
  readonly tone?: Tone | undefined;
}

export type PictureOfKind<Kind extends PictureKind> = Extract<Picture, { kind: Kind }>;

/**
 * Which items of a picture a beat shows, and how. One shape for every kind; each kind allows only some keys
 * (`STATE_KEYS`), checked by the validator:
 * - `upTo`: the first n items are drawn and the rest wait (steps of a flow, items of a ring, rows of a grid, points of
 *   a chart, items of a curve, scatter or timeline, links of a network, frames of slots, messages of an exchange, flows
 *   of amounts).
 * - `lit`: up to four items stand out; the rest recede.
 * - `step`: a plan's tallies up to this step have arrived.
 * - `region`: a plan's region is shaded.
 * An empty state shows the whole picture, nothing lit.
 */
export const PictureState = z.strictObject({
  upTo: z.number().int().min(1).max(16).optional(),
  lit: z.array(LocalId).min(1).max(4).optional(),
  step: z.number().int().min(0).max(11).optional(),
  region: LocalId.optional(),
});
export type PictureState = z.infer<typeof PictureState>;

/** The keys of {@link PictureState} each kind understands. */
export const STATE_KEYS: { readonly [Kind in PictureKind]: readonly (keyof PictureState)[] } = {
  statement: ['lit'],
  flow: ['upTo', 'lit'],
  cycle: ['upTo', 'lit'],
  grid: ['upTo', 'lit'],
  chart: ['upTo', 'lit'],
  plan: ['step', 'lit', 'region'],
  curve: ['upTo', 'lit'],
  scatter: ['upTo', 'lit'],
  timeline: ['upTo', 'lit'],
  links: ['upTo', 'lit'],
  slots: ['upTo', 'lit'],
  exchange: ['upTo', 'lit'],
  amounts: ['upTo', 'lit'],
};
