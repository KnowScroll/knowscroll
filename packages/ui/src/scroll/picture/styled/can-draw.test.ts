import { PICTURE_KINDS, type Picture, type PictureKind } from '@knowscroll/scroll-model';
import { canDrawStyled } from './can-draw';

/** Only the kind matters to `canDrawStyled`, so a picture is given as its kind alone. */
const ofKind = (kind: PictureKind): Picture => ({ kind }) as unknown as Picture;

describe('canDrawStyled', () => {
  it('is true for the kinds the styled engine has a drawer for', () => {
    for (const kind of [
      'statement',
      'flow',
      'cycle',
      'grid',
      'chart',
      'links',
      'slots',
      'exchange',
      'amounts',
    ] as const)
      expect(canDrawStyled(ofKind(kind))).toBe(true);
  });

  it('is false for a plan, which has none', () => {
    expect(canDrawStyled(ofKind('plan'))).toBe(false);
  });

  it('is false for each of the kinds added in #895 whose drawer has not landed, so they are drawn as a list', () => {
    for (const kind of ['curve', 'scatter', 'timeline'] as const) expect(canDrawStyled(ofKind(kind))).toBe(false);
  });

  it('knows every kind, so a new one is decided here on purpose', () => {
    const drawn = PICTURE_KINDS.filter((kind) => canDrawStyled(ofKind(kind)));
    expect(drawn).toEqual(['statement', 'flow', 'cycle', 'grid', 'chart', 'links', 'slots', 'exchange', 'amounts']);
  });
});
