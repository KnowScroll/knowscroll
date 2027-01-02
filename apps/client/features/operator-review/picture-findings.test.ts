import type { ReviewShow } from '@knowscroll/contracts';
import { pictureChipOf, pictureFindingsOf } from './picture-findings';
import { fixtureShow } from './review-fixtures';

const said = (verdicts: Record<string, readonly [verdict: string, why: string]>) =>
  fixtureShow({
    pictureCheck: {
      checker: 'a labelled fixture',
      verdicts: Object.entries(verdicts).map(([partId, [verdict, why]]) => ({ partId, verdict, why, advice: '' })),
    },
  });
const both = (review: ReviewShow) => [pictureFindingsOf(review), pictureChipOf(review)];

it('shows each picture in doubt with its paragraph and the reason, and no good one', () => {
  const review = said({
    p1: ['good', ''],
    p2: ['weak', 'The coach is hardly seen.'],
    p5: ['false', 'The lamp is lit.'],
    p7: ['unreadable', ''],
  });
  expect(pictureFindingsOf(review)).toEqual([
    {
      id: 'picture-p2',
      tone: 'note',
      text: 'Paragraph 2: Highwaymen attacked many of the coaches.\nThe picture says little: The coach is hardly seen.',
    },
    {
      id: 'picture-p5',
      tone: 'attention',
      text: 'Paragraph 5: Most people still worked the land.…\nThe picture shows something false: The lamp is lit.',
    },
    {
      id: 'picture-p7',
      tone: 'attention',
      text: 'Paragraph 7: In 1781 Richard Arkwright opened a…\nThe picture cannot be made out.',
    },
  ]);
  expect(pictureChipOf(review)).toEqual({ text: 'Pictures: 3 in doubt', tone: 'attention' });
  expect(pictureChipOf(said({ p2: ['weak', ''] })).tone).toBe('note');
});

it('says in one line that all of them were found good', () => {
  expect(both(said({ p1: ['good', ''], p2: ['good', ''] }))).toEqual([
    [{ id: 'pictures', tone: 'ok', text: 'Pictures: checked (2), and all found good.' }],
    { text: 'Pictures: found good', tone: 'ok' },
  ]);
});

it('says in one line that nobody looked at them', () => {
  expect(both(fixtureShow())).toEqual([
    [{ id: 'pictures', tone: 'attention', text: 'Pictures: nobody has checked them. Look at each one.' }],
    { text: 'Pictures: not checked', tone: 'attention' },
  ]);
});
