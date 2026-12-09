import { readPictureBoardParams } from './picture-board-params';

describe('what the Folio gallery reads from its address about picture styles', () => {
  it('draws no style and no board by default', () => {
    expect(readPictureBoardParams({})).toEqual({ style: undefined, board: false, live: false });
  });

  it('reads a style, the pictures board and the live mode', () => {
    expect(readPictureBoardParams({ style: 'sketch', board: 'pictures', live: '1' })).toEqual({
      style: 'sketch',
      board: true,
      live: true,
    });
  });

  it("knows every one of the nine styles, ported or not (a style not ported yet is the engine's to refuse)", () => {
    for (const id of ['ink', 'sketch', 'blueprint', 'chalk', 'riso', 'engraving', 'cutout', 'notebook', 'mix'])
      expect(readPictureBoardParams({ style: id }).style).toBe(id);
  });

  it('takes the first of a repeated value and falls back on what it does not know', () => {
    expect(readPictureBoardParams({ style: ['mix', 'ink'] }).style).toBe('mix');
    expect(readPictureBoardParams({ style: 'comic', board: 'all', live: 'yes' })).toEqual({
      style: undefined,
      board: false,
      live: false,
    });
  });
});
