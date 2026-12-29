import type { ReaderView } from '@knowscroll/ui';
import { moreRowsOf, type MoreRowInput } from './more-rows';

const view: ReaderView = { simplerStopId: undefined, simplerOn: false, hasTextVersion: true, textVersionOn: false };
const act = { toggleTextVersion: jest.fn(), report: jest.fn() };
const everything: MoreRowInput = { ask: jest.fn(), view, act };
const idsOf = (input: MoreRowInput) => moreRowsOf(input).map((row) => row.id);

describe('the rows of the ••• sheet (D-429)', () => {
  it('are three, Ask about this first, each with a sub-line and a key', () => {
    const rows = moreRowsOf(everything);
    expect(rows.map((row) => [row.title, row.keyName])).toEqual([
      ['Ask about this', 'A'],
      ['Text version', 'T'],
      ['Report', 'R'],
    ]);
    for (const row of rows) expect(row.detail).not.toBe('');
  });

  it("have no Save and no Share a moment: Like, Share and Save are the reader's own", () => {
    const ids = idsOf(everything);
    expect(ids).not.toContain('save');
    expect(ids).not.toContain('share-moment');
    expect(ids).not.toContain('like');
  });

  it('open Ask directly', () => {
    const ask = jest.fn();
    moreRowsOf({ ...everything, ask })
      .find((row) => row.id === 'ask')
      ?.onPress();
    expect(ask).toHaveBeenCalledTimes(1);
  });

  it('leave out what cannot work on this screen, and keep the rest in order', () => {
    expect(idsOf({ ...everything, ask: undefined })).toEqual(['text-version', 'report']);
    expect(idsOf({ ...everything, view: { ...view, hasTextVersion: false } })).toEqual(['ask', 'report']);
  });

  it('say that the text version is on, so it can be undone from here', () => {
    const rows = moreRowsOf({ ...everything, view: { ...view, textVersionOn: true } });
    expect(rows.find((row) => row.id === 'text-version')).toMatchObject({
      toggled: true,
      onPress: act.toggleTextVersion,
    });
  });
});
