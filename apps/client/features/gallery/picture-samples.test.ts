import { Picture, PictureState, pictureStateIssues } from '@knowscroll/scroll-model';
import { DRAWN_NEW_KINDS } from './new-kind-samples';
import { pictureSamples } from './picture-board';

/**
 * The pictures board draws `picture-samples.json`: the real pictures of the prototype's checker, with the states of the
 * paragraphs that show them, and a few authored ones for the forms they lack. They are fixtures: they must be valid
 * pictures and valid states of those pictures, or the engine would be checked against data no document can hold.
 */
describe('the sample pictures of the pictures board', () => {
  it('has the real pictures of every core kind, of every newer kind with a drawer, and the authored ones for the forms they lack', () => {
    expect(new Set(pictureSamples.map((sample) => sample.picture.kind))).toEqual(
      new Set(['cycle', 'flow', 'grid', 'chart', 'statement', ...DRAWN_NEW_KINDS]),
    );
    expect(pictureSamples.filter((sample) => sample.origin === 'published').length).toBeGreaterThanOrEqual(12);
    const forms = pictureSamples.flatMap((sample) =>
      sample.picture.kind === 'statement'
        ? [sample.picture.statement.form]
        : sample.picture.kind === 'chart'
          ? [`${sample.picture.form}/${sample.picture.values}`]
          : [],
    );
    for (const form of ['number', 'quote', 'list', 'bars/hidden', 'line/shown']) expect(forms).toContain(form);
    expect(new Set(pictureSamples.map((sample) => sample.key)).size).toBe(pictureSamples.length);
  });

  it.each(pictureSamples.map((sample) => [sample.key, sample] as const))(
    '%s: is a valid picture with valid states of it',
    (_key, sample) => {
      expect(Picture.safeParse(sample.picture).success).toBe(true);
      expect(sample.states.length).toBeGreaterThan(0);
      sample.states.forEach((state, index) => {
        expect(PictureState.safeParse(state).success).toBe(true);
        expect(pictureStateIssues(sample.picture, state, `states.${index}`)).toEqual([]);
      });
    },
  );
});
