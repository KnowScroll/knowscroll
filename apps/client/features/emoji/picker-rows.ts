/** One group of the picker. Without a name it has no title: what a search found. */
export interface PickerSection<Emoji> {
  readonly name: string;
  readonly emoji: readonly Emoji[];
}

interface Placed {
  readonly top: number;
  readonly height: number;
}
export type PickerRow<Emoji> =
  | (Placed & { readonly kind: 'title'; readonly name: string })
  /** `first` is the place of its first emoji among all that are shown. */
  | (Placed & { readonly kind: 'emoji'; readonly emoji: readonly Emoji[]; readonly first: number });

export interface PickerRows<Emoji> {
  readonly rows: readonly PickerRow<Emoji>[];
  readonly height: number;
  /** Where each group begins. */
  readonly starts: readonly number[];
}

export const CELL = 42;
const TITLE = 34;

/** Where every row stands. All have a known height, so only those in view need drawing. */
export function pickerRows<Emoji>(sections: readonly PickerSection<Emoji>[], columns: number): PickerRows<Emoji> {
  const rows: PickerRow<Emoji>[] = [];
  const starts: number[] = [];
  let top = 0;
  let first = 0;
  for (const { name, emoji } of sections) {
    starts.push(top);
    if (name !== '') {
      rows.push({ kind: 'title', name, top, height: TITLE });
      top += TITLE;
    }
    for (let at = 0; at < emoji.length; at += columns) {
      const row = emoji.slice(at, at + columns);
      rows.push({ kind: 'emoji', emoji: row, first, top, height: CELL });
      first += row.length;
      top += CELL;
    }
  }
  return { rows, height: top, starts };
}

/** The rows that can be seen, and those up to one more screen above and below. */
export const rowsInView = <Emoji>({ rows }: PickerRows<Emoji>, scrolled: number, height: number) =>
  rows.filter((row) => row.top + row.height >= scrolled - height && row.top <= scrolled + 2 * height);

export type ArrowKey = 'ArrowUp' | 'ArrowDown' | 'ArrowLeft' | 'ArrowRight';
export const isArrow = (key: string): key is ArrowKey => /^Arrow(?:Up|Down|Left|Right)$/u.test(key);

/** The emoji an arrow key leads to. Up and Down keep the column, or take the last one of a shorter row. */
export function cellAfter<Emoji>(
  { rows }: PickerRows<Emoji>,
  at: number | undefined,
  key: ArrowKey,
): number | undefined {
  const lines = rows.filter((row) => row.kind === 'emoji');
  const last = lines.at(-1);
  if (last === undefined) return undefined;
  if (at === undefined) return 0;
  if (key === 'ArrowLeft') return Math.max(0, at - 1);
  if (key === 'ArrowRight') return Math.min(last.first + last.emoji.length - 1, at + 1);
  const here = lines.findIndex((row) => at < row.first + row.emoji.length);
  const line = lines[here];
  const next = lines[here + (key === 'ArrowDown' ? 1 : -1)];
  return line === undefined || next === undefined ? at : next.first + Math.min(at - line.first, next.emoji.length - 1);
}
