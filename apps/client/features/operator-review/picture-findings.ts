import type { ReviewShow } from '@knowscroll/contracts';
import type { Finding, FindingChip } from './review-copy';
import { paragraphNamesOf } from './review-sources';

/** What the making said about a picture that it did not find good. A word that this app does not know is shown as it came. */
const DOUBTS: Readonly<Record<string, string>> = {
  weak: 'The picture says little',
  false: 'The picture shows something false',
  unreadable: 'The picture cannot be made out',
};

const verdictsOf = ({ pictureCheck }: ReviewShow) => pictureCheck?.verdicts ?? [];
const doubtsOf = (review: ReviewShow) => verdictsOf(review).filter(({ verdict }) => verdict !== 'good');

/**
 * What to know about the pictures: each one in doubt with its paragraph and the reason (D-526), or one line when there is none. A weak
 * picture is worth knowing; a false one, one nobody can make out and one nobody looked at have to be seen before deciding. Pure.
 */
export function pictureFindingsOf(review: ReviewShow): readonly Finding[] {
  const checked = verdictsOf(review).length;
  if (checked === 0)
    return [{ id: 'pictures', tone: 'attention', text: 'Pictures: nobody has checked them. Look at each one.' }];
  const doubts = doubtsOf(review);
  if (doubts.length === 0)
    return [{ id: 'pictures', tone: 'ok', text: `Pictures: checked (${String(checked)}), and all found good.` }];
  const names = paragraphNamesOf(review.document);
  return doubts.map(({ partId, verdict, why }) => ({
    id: `picture-${partId}`,
    tone: verdict === 'weak' ? 'note' : 'attention',
    text: `${names.get(partId) ?? partId}\n${DOUBTS[verdict] ?? verdict}${why === '' ? '.' : `: ${why}`}`,
  }));
}

/** The same in a few words, for the folded facts. */
export function pictureChipOf(review: ReviewShow): FindingChip {
  if (verdictsOf(review).length === 0) return { text: 'Pictures: not checked', tone: 'attention' };
  const doubts = doubtsOf(review);
  if (doubts.length === 0) return { text: 'Pictures: found good', tone: 'ok' };
  const tone = doubts.every(({ verdict }) => verdict === 'weak') ? 'note' : 'attention';
  return { text: `Pictures: ${String(doubts.length)} in doubt`, tone };
}
