import type { CoverPass, EncounterOffer, NavigationOutcome, OfferCover } from '@knowscroll/contracts';
import { Staging } from '@knowscroll/scroll-model/stage';

export type ReadyOutcome = Extract<NavigationOutcome, { status: 'ready' }>;
/** A Scroll offer the server sent with its cover. */
export type CoveredOffer = EncounterOffer & { readonly cover: OfferCover };
/** Covers that came with one answer of the server. */
interface CoverDeal {
  /** Which cover of the hand is its first. */
  readonly from: number;
  readonly outcome: ReadyOutcome;
  /** When it arrived, on this device's clock: its offers can be opened for fifteen minutes. */
  readonly dealtAt: number;
  /** The recording fields its command was sent with; an opened cover records only if they still hold. */
  readonly commandFields?: { recordingGeneration?: number };
}
/**
 * Covers in Explore (#745): Scroll offers, shown one at a time and opened only on a tap. A hand is dealt by the moves the
 * system chooses (a first open, a move to a new subject); a move the person names (a Part, a related link, a format
 * switch, Keep, a region) opens at once as before. More covers join the hand they were asked from, so that the one before
 * is always there to go back to (D-541).
 */
export interface CoverHand {
  readonly id: string;
  /** The Scroll offers that carry a cover, in the order they were dealt. */
  readonly offers: readonly CoveredOffer[];
  /** Which cover is up. */
  readonly index: number;
  /** The entry that was current when the hand was dealt: Back from the covers returns to it. */
  readonly origin?: string;
  /** What each of the covers came with, oldest first; never empty. */
  readonly deals: readonly CoverDeal[];
}
/**
 * Offers expire fifteen minutes after the server makes them. They are treated as spent a little earlier, so a tap near the
 * end does not race the server's clock.
 */
const OFFER_LIFE_MS = 14 * 60_000;
/**
 * The picture is checked here, once, before anything draws it: the server sends no picture that this app does not know, but one that came all the
 * same would throw while the page is drawn. Such a Scroll is left out of the hand.
 */
const isCovered = (offer: EncounterOffer): offer is CoveredOffer =>
  offer.metadata.kind === 'scroll' && offer.cover !== undefined && Staging.safeParse(offer.cover.picture).success;
/** The most passes one request carries (the contract's bound); any more wait for the next request. */
const PASSES_PER_REQUEST = 9;
/** How long a cover was on screen, in the coarse bands a pass is reported in. Under 1.5 s is a glance, not a reading. */
function onScreenBand(ms: number): CoverPass['onScreen'] {
  return ms < 1500 ? 'under_1_5s' : ms <= 5000 ? '1_5s_to_5s' : 'over_5s';
}
const fresh = ({ dealtAt }: CoverDeal) => Date.now() - dealtAt < OFFER_LIFE_MS;
/** What the cover that is up came with. */
export function dealOf(hand: CoverHand): CoverDeal {
  return hand.deals.filter(({ from }) => from <= hand.index).at(-1)!;
}
/** The covers an outcome deals: only when its first offer is a Scroll with a cover. A Reel first plays as before. */
export function coveredOffers({ offer, bufferedOffers }: ReadyOutcome): readonly CoveredOffer[] | undefined {
  if (offer.cover === undefined) return undefined;
  const covered = [offer, ...bufferedOffers].filter(isCovered);
  return covered.length === 0 ? undefined : covered;
}

/**
 * The covers of one session: its hands and which of them is up, how long each cover was on screen, and the covers passed but not yet
 * reported. It sends and publishes nothing; the session decides when a cover is shown, left or opened.
 */
export function createCoverHands(newId: () => string) {
  /** Every hand outlives its screen, so Back from the Scroll of a cover can return to it, also from a later hand. */
  const hands = new Map<string, CoverHand>();
  let last: CoverHand | undefined;
  /** How long each cover of the session has been on screen, by offer, and since when the one showing now has been. */
  const coverTime = new Map<string, number>();
  let coverShownSince: { readonly offerId: string; readonly at: number } | undefined;
  /** Covers moved past and not yet reported; they go with the next open of a cover or request for more (#748). */
  const pendingPasses = new Map<string, CoverPass>();
  /** Covers that were opened or reported: to pass them on the way back says nothing new. */
  const settled = new Set<string>();

  function stopClock() {
    if (!coverShownSince) return;
    const { offerId, at } = coverShownSince;
    coverTime.set(offerId, (coverTime.get(offerId) ?? 0) + Math.max(0, Date.now() - at));
    coverShownSince = undefined;
  }
  function show(hand: CoverHand) {
    hands.set(hand.id, hand);
    last = hand;
    return hand;
  }
  return {
    /** The hand on screen, or the last one that was. */
    last: () => last,
    find: (id: string) => hands.get(id),
    /** A new hand over an entry, or over nothing; or more covers that join the hand they were asked from. The first of them is up. */
    deal(
      { outcome, offers, commandFields }: Pick<CoverDeal, 'outcome' | 'commandFields'> & Pick<CoverHand, 'offers'>,
      onto: { readonly origin: string | undefined } | { readonly hand: CoverHand },
    ): CoverHand {
      const before = 'hand' in onto ? onto.hand : undefined;
      const origin = 'hand' in onto ? onto.hand.origin : onto.origin;
      const from = before?.offers.length ?? 0;
      const deal: CoverDeal = { from, outcome, dealtAt: Date.now(), ...(commandFields ? { commandFields } : {}) };
      // Time kept for the covers before these is no longer needed once nothing waits to report it.
      for (const offerId of [...coverTime.keys()]) if (!pendingPasses.has(offerId)) coverTime.delete(offerId);
      return show({
        id: before?.id ?? newId(),
        offers: [...(before?.offers ?? []), ...offers],
        index: from,
        ...(origin === undefined ? {} : { origin }),
        deals: [...(before?.deals ?? []), deal],
      });
    },
    /** The same hand with another of its covers up. */
    turnTo: (from: CoverHand, index: number): CoverHand => show({ ...from, index }),
    /** The same hand as the first page there is: Back leads out of Explore from it. */
    withNothingBehind(from: CoverHand): CoverHand {
      const { origin: _origin, ...alone } = from;
      return show(alone);
    },
    /** Starts the clock of the cover on screen now, if one is; the one before it stops. */
    startClock(shown: CoverHand | undefined) {
      stopClock();
      if (shown) coverShownSince = { offerId: shown.offers[shown.index]!.offerId, at: Date.now() };
    },
    stopClock,
    timeOnScreen: (offerId: string) => coverTime.get(offerId) ?? 0,
    /** The cover on screen was moved past without being opened: a pass, reported with the next open or request for more. */
    pass(shown: CoverHand | undefined, way: CoverPass['way']) {
      if (!shown) return;
      stopClock();
      const offerId = shown.offers[shown.index]!.offerId;
      if (settled.has(offerId)) return;
      pendingPasses.set(offerId, { offerId, onScreen: onScreenBand(coverTime.get(offerId) ?? 0), way });
    },
    /** The cover on screen is being opened: it is not a pass, also when it was passed before the person came back to it. */
    openShown(shown: CoverHand) {
      stopClock();
      const { offerId } = shown.offers[shown.index]!;
      pendingPasses.delete(offerId);
      settled.add(offerId);
    },
    /** The passes one request carries, taken from the pending ones. */
    takePasses(): CoverPass[] {
      const taken = [...pendingPasses.values()].slice(0, PASSES_PER_REQUEST);
      for (const { offerId } of taken) {
        pendingPasses.delete(offerId);
        settled.add(offerId);
      }
      return taken;
    },
    /** Whether the offer of the cover that is up can still be opened: nothing was asked of the server since it was dealt, and it has life left. */
    canOpen(shown: CoverHand, latestSession: { sessionId: string; intentRevision: number } | undefined): boolean {
      const deal = dealOf(shown);
      return (
        latestSession?.sessionId === deal.outcome.sessionId &&
        latestSession.intentRevision === deal.outcome.intentRevision &&
        fresh(deal)
      );
    },
    /** The last covers of the hand are so old that the person gets others in their place when they come to them again. */
    isOld: (candidate: CoverHand) => !fresh(candidate.deals.at(-1)!),
    end() {
      hands.clear();
      last = undefined;
      coverShownSince = undefined;
      coverTime.clear();
      pendingPasses.clear();
      settled.clear();
    },
  };
}
