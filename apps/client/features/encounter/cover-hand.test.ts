import type { EncounterOffer, NavigationOutcome } from '@knowscroll/contracts';
import { sampleCover } from '../scroll/opened-scroll.fixture';
import { coveredOffers } from './cover-hand';

type Ready = Extract<NavigationOutcome, { status: 'ready' }>;

const offerOf = (offerId: string, cover?: EncounterOffer['cover']): EncounterOffer => ({
  offerId,
  decisionId: 'decision',
  assetId: `asset ${offerId}`,
  assetRevision: 1,
  explanationUnitId: `unit ${offerId}`,
  metadata: { kind: 'scroll', title: offerId, summary: offerId, language: 'en' },
  relation: { kind: 'discovery' },
  variants: [],
  ...(cover === undefined ? {} : { cover }),
});
const dealt = (offer: EncounterOffer, ...bufferedOffers: EncounterOffer[]) =>
  coveredOffers({ status: 'ready', offer, bufferedOffers } as unknown as Ready)?.map(({ offerId }) => offerId);

/** A cover from a server that knows a thing this app does not. */
const newer = JSON.parse(
  JSON.stringify(sampleCover, (key, value: unknown) => (key === 'is' ? 'a-thing-of-tomorrow' : value)),
) as EncounterOffer['cover'];

describe('the covers of a hand', () => {
  it('leaves out a cover that this app cannot draw, also when it comes first', () => {
    const [good, other, unknown] = [offerOf('good', sampleCover), offerOf('other', sampleCover), offerOf('new', newer)];
    expect(dealt(good, unknown, other)).toEqual(['good', 'other']);
    expect(dealt(unknown, good, other)).toEqual(['good', 'other']);
    expect(dealt(unknown)).toBeUndefined();
  });

  it('is no hand when the first offer opens at once', () => {
    expect(dealt(offerOf('plain'), offerOf('good', sampleCover))).toBeUndefined();
  });
});
