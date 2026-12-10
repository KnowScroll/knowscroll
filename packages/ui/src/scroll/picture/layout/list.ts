import type { Picture, PictureState } from '@knowscroll/scroll-model';
import { isSketch, orderedItems } from '../../model';
import type { PictureBox, PictureScene, PictureShape } from '../scene';
import { labelSize, wrapText } from '../text';
import { BOLD_SLACK, inner, itemOpacity, isLit, LABEL_LINE_HEIGHT, toneRole } from './common';

/**
 * The kinds added in #895 (`curve`, `scatter`, `timeline`, `links`, `slots`, `exchange`, `amounts`) are drawn here, by
 * the classic renderer, as a plain list of what `upTo` walks, until the styled drawer of each kind lands. The words are
 * the picture's own (`orderedItems`): a curve's marked points, a network's links as "A to B", an exchange's messages as
 * "Client to Server: Hello", a flow's label. Nothing is lost that a reader needs to follow the paragraphs, and a linked
 * phrase can still pulse the item it names.
 */
export type ListedPicture = Extract<
  Picture,
  { kind: 'curve' | 'scatter' | 'timeline' | 'links' | 'slots' | 'exchange' | 'amounts' }
>;

/** What the kinds that are sketches say on the plate. */
export const SKETCH_NOTE = 'Sketch, not to scale';

/** The least a label is set at; below this it would stop being text. */
const SMALLEST = 7;
/** The most lines a label takes in a list at first, and the one line it falls back to when nothing else fits; a longer label ends with an ellipsis. */
const LINES = [2, 1] as const;
/** The columns a long list may take when it will not fit in one. */
const MAX_COLUMNS = 3;
/** The room between two columns, in pixels. */
const COLUMN_GAP = 14;

interface Row {
  readonly id: string;
  readonly lines: readonly string[];
}

/** One way of setting the rows: so many columns at one size, and whether every row sits inside the room. */
interface Setting {
  readonly columns: number;
  readonly size: number;
  readonly rows: readonly Row[];
  readonly rowHeight: number;
  readonly fits: boolean;
}

/** The height a row of `lines` takes at `size`: its text and a little air. */
const heightOf = (lines: number, size: number): number => lines * size * LABEL_LINE_HEIGHT + size * 0.7;

function setAt(
  items: readonly { readonly id: string; readonly label: string }[],
  columns: number,
  size: number,
  lines: number,
  room: ReturnType<typeof inner>,
  noteHeight: number,
): Setting {
  const columnWidth = (room.width - (columns - 1) * COLUMN_GAP) / columns;
  const textWidth = columnWidth - size * 1.3;
  const rows = items.map((item) => ({
    id: item.id,
    lines: wrapText(item.label, textWidth / BOLD_SLACK, size, lines),
  }));
  const perColumn = Math.ceil(items.length / columns);
  // Every row is as tall as the tallest, so the columns line up and the rhythm is even.
  const rowHeight = Math.max(...rows.map((row) => heightOf(row.lines.length, size)));
  const fits = perColumn * rowHeight <= room.height - noteHeight;
  return { columns, size, rows, rowHeight, fits };
}

/**
 * The largest setting that fits: a single column when it holds, else two or three, each stepping the size down (to 7 px)
 * until every row sits in the room; labels of two lines first, then of one (a long label ends with an ellipsis). A list
 * that cannot fit even so is set at the smallest, so a layout never throws; the picture's words (`describePicture`) say
 * everything either way.
 */
function chooseSetting(
  items: readonly { readonly id: string; readonly label: string }[],
  box: PictureBox,
  room: ReturnType<typeof inner>,
  noteHeight: number,
): Setting {
  const start = labelSize(box.height, box.textScale);
  let last: Setting | undefined;
  for (const lines of LINES)
    for (let size = start; size >= SMALLEST; size -= 0.5)
      for (let columns = 1; columns <= Math.min(MAX_COLUMNS, items.length); columns += 1) {
        const attempt = setAt(items, columns, size, lines, room, noteHeight);
        last = attempt;
        if (attempt.fits) return attempt;
      }
  return last ?? setAt(items, 1, SMALLEST, 1, room, noteHeight);
}

/**
 * Draws a picture of one of the newer kinds as a list: a marker and a label for each item `upTo` walks, in the kind's
 * own order, in one column or several; the lit item is marked and bold and the rest recede; items not yet reached stay
 * in the scene at opacity 0 so a later state fades them in where they stand. A kind that is a sketch says so in a note at
 * the foot. A lit part that is not an item (a node, a curve, a party) does not make the items recede, since no item is
 * the subject then.
 */
export function layoutList(picture: ListedPicture, state: PictureState, box: PictureBox): PictureScene {
  const room = inner(box);
  const items = orderedItems(picture);
  const known = new Set(items.map((item) => item.id));
  const lit = state.lit?.filter((id) => known.has(id)) ?? [];
  const { lit: _all, ...unlit } = state;
  const shown: PictureState = lit.length === 0 ? unlit : { ...unlit, lit };
  const noteSize = Math.max(SMALLEST, labelSize(box.height, box.textScale) * 0.8);
  const noteHeight = isSketch(picture) ? noteSize * LABEL_LINE_HEIGHT + 6 : 0;
  const set = chooseSetting(items, box, room, noteHeight);
  const perColumn = Math.ceil(items.length / set.columns);
  const columnWidth = (room.width - (set.columns - 1) * COLUMN_GAP) / set.columns;
  const used = perColumn * set.rowHeight;
  const top = room.y + Math.max(0, (room.height - noteHeight - used) / 2);
  const shapes = items.flatMap((item, index): PictureShape[] => {
    const column = Math.floor(index / perColumn);
    const row = index % perColumn;
    const lines = set.rows[index]?.lines ?? [];
    const left = room.x + column * (columnWidth + COLUMN_GAP);
    const middle = top + row * set.rowHeight + set.rowHeight / 2;
    const opacity = itemOpacity(shown, item.id, index);
    const isOn = isLit(shown, item.id);
    return [
      {
        type: 'circle',
        key: `${item.id}-mark`,
        part: item.id,
        cx: left + set.size * 0.4,
        cy: middle,
        r: set.size * (isOn ? 0.4 : 0.28),
        fill: isOn ? 'mark' : toneRole(item.tone),
        stroke: 'none',
        strokeWidth: 0,
        opacity,
      },
      {
        type: 'text',
        key: `${item.id}-label`,
        part: item.id,
        x: left + set.size * 1.3,
        y: middle - ((lines.length - 1) * set.size * LABEL_LINE_HEIGHT) / 2 + set.size * 0.35,
        lines,
        size: set.size,
        lineHeight: set.size * LABEL_LINE_HEIGHT,
        weight: isOn ? 'bold' : 'regular',
        anchor: 'start',
        fill: 'ink',
        family: 'sans',
        opacity,
      },
    ];
  });
  const note: PictureShape[] = isSketch(picture)
    ? [
        {
          type: 'text',
          key: 'sketch-note',
          x: room.x,
          y: room.y + room.height - noteSize * 0.25,
          lines: [SKETCH_NOTE],
          size: noteSize,
          lineHeight: noteSize * LABEL_LINE_HEIGHT,
          weight: 'regular',
          anchor: 'start',
          fill: 'ink2',
          family: 'mono',
          opacity: 1,
        },
      ]
    : [];
  return { pictureId: picture.id, width: box.width, height: box.height, shapes: [...shapes, ...note] };
}
