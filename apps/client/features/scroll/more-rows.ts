import type { MoreRow, ReaderView } from '@knowscroll/ui';

/** What the ••• sheet needs to know to say which rows can work here. */
export interface MoreRowInput {
  /** Opens Ask anchored to the paragraph on screen; absent where the screen offers no Ask. */
  readonly ask: (() => void) | undefined;
  readonly view: ReaderView | undefined;
  readonly act: {
    readonly toggleTextVersion: () => void;
    readonly report: () => void;
  };
}

/**
 * The rows of a Scroll's ••• sheet, in order (D-429, after V3 G5): Ask about this, Text version, Report. Like, Share and Save are
 * the reader's own controls, so they are not rows. A row that cannot work here is left out: no Ask on a screen that offers none, no
 * Text version where there is no picture. Each row's key is the same key the reader answers to.
 */
export function moreRowsOf(input: MoreRowInput): readonly MoreRow[] {
  const { ask, view, act } = input;
  const rows: MoreRow[] = [];
  if (ask !== undefined)
    rows.push({
      id: 'ask',
      title: 'Ask about this',
      detail: 'A question about the part you are reading',
      keyName: 'A',
      onPress: ask,
    });
  if (view?.hasTextVersion === true)
    rows.push({
      id: 'text-version',
      title: 'Text version',
      detail: view.textVersionOn ? 'Showing the picture as words' : 'The picture as words',
      keyName: 'T',
      onPress: act.toggleTextVersion,
      toggled: view.textVersionOn,
    });
  rows.push({
    id: 'report',
    title: 'Report',
    detail: 'Something wrong here',
    keyName: 'R',
    onPress: act.report,
  });
  return rows;
}
