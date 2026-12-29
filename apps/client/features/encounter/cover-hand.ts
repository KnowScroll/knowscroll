import type { CoverPass, EncounterOffer, NavigationOutcome, OfferCover } from '@knowscroll/contracts';
import { Staging } from '@knowscroll/scroll-model/stage';

export type ReadyOutcome = Extract<NavigationOutcome, { status: 'ready' }>;
/** A Scroll offer the server sent with its cover. */
export type CoveredOffer = EncounterOffer & { readonly cover: OfferCover };
/**
 * Covers in Explore (#745): the Scroll offers of one outcome, shown one at a time and opened only on a tap. A hand is
 * dealt by the moves the system chooses (a first open, a move to a new subject, more covers); a move the person names
 * (a Part, a related link, a format switch, Keep, a region) opens at once as before.
 */
export interface CoverHand {
  readonly id: string;
  readonly outcome: ReadyOutcome;
  /** The Scroll offers of the outcome that carry a cover, in the server's order. */
  readonly offers: readonly CoveredOffer[];
  /** Which cover is up. */
  readonly index: number;
  /** The entry that was current when the hand was dealt: Back from the covers returns to it. */
  readonly origin?: string;
  /** When the hand arrived, on this device's clock: its offers can be opened for fifteen minutes. */
  readonly dealtAt: number;
  /** The recording fields the hand's command was sent with; an opened cover records only if they still hold. */
  readonly commandFields?: { recordingGeneration?: number };
}
/**
 * Offers expire fifteen minutes after the server makes them. A hand is treated as spent a little earlier, so a tap near
 * the end does not race the server's clock; a spent hand is replaced by a fresh one rather than refused.
 */
const HAND_LIFE_MS = 14 * 60_000;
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
/** The covers an outcome deals: only when its first offer is a Scroll with a cover. A Reel first plays as before. */
export function coveredOffers({ offer, bufferedOffers }: ReadyOutcome): readonly CoveredOffer[] | undefined {
  if (offer.cover === undefined) return undefined;
  const covered = [offer, ...bufferedOffers].filter(isCovered);
  return covered.length === 0 ? undefined : covered;
}

/**
 * The covers of one session: the last hand dealt, how long each cover was on screen, and the covers passed but not yet
 * reported. It sends and publishes nothing; the session decides when a cover is shown, left or opened.
 */
export function createCoverHands(newId: () => string) {
  /** The last hand dealt; it outlives its screen so Back from the Scroll of a cover can return to it. */
  let hand: CoverHand | undefined;
  /** How long each cover of the session has been on screen, by offer, and since when the one showing now has been. */
  const coverTime = new Map<string, number>();
  let coverShownSince: { readonly offerId: string; readonly at: number } | undefined;
  /** Covers moved past and not yet reported; they go with the next open of a cover or request for more (#748). */
  const pendingPasses = new Map<string, CoverPass>();

  function stopClock() {
    if (!coverShownSince) return;
    const { offerId, at } = coverShownSince;
    coverTime.set(offerId, (coverTime.get(offerId) ?? 0) + Math.max(0, Date.now() - at));
    coverShownSince = undefined;
  }
  return {
    last: () => hand,
    deal(dealt: Pick<CoverHand, 'outcome' | 'offers' | 'origin' | 'commandFields'>): CoverHand {
      hand = {
        id: newId(),
        outcome: dealt.outcome,
        offers: dealt.offers,
        index: 0,
        ...(dealt.origin !== undefined ? { origin: dealt.origin } : {}),
        dealtAt: Date.now(),
        ...(dealt.commandFields ? { commandFields: dealt.commandFields } : {}),
      };
      // Time kept for covers of earlier hands is no longer needed once nothing waits to report it.
      for (const offerId of [...coverTime.keys()]) if (!pendingPasses.has(offerId)) coverTime.delete(offerId);
      return hand;
    },
    /** The same hand with another of its covers up. */
    turnTo(from: CoverHand, index: number): CoverHand {
      hand = { ...from, index };
      return hand;
    },
    /** The same hand as the first page there is: Back leads out of Explore from it. */
    withNothingBehind(from: CoverHand): CoverHand {
      const { origin: _origin, ...alone } = from;
      hand = alone;
      return hand;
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
      pendingPasses.set(offerId, { offerId, onScreen: onScreenBand(coverTime.get(offerId) ?? 0), way });
    },
    /** The passes one request carries, taken from the pending ones; a cover being opened is not a pass. */
    takePasses(opening?: string): CoverPass[] {
      if (opening !== undefined) pendingPasses.delete(opening);
      const taken = [...pendingPasses.values()].slice(0, PASSES_PER_REQUEST);
      for (const pass of taken) pendingPasses.delete(pass.offerId);
      return taken;
    },
    /** Whether the hand is still the session's latest and its offers have life left, so one of them can still open. */
    canOpen(
      candidate: CoverHand | undefined,
      latestSession: { sessionId: string; intentRevision: number } | undefined,
    ): candidate is CoverHand {
      return (
        candidate !== undefined &&
        candidate === hand &&
        latestSession?.sessionId === candidate.outcome.sessionId &&
        latestSession.intentRevision === candidate.outcome.intentRevision &&
        Date.now() - candidate.dealtAt < HAND_LIFE_MS
      );
    },
    end() {
      hand = undefined;
      coverShownSince = undefined;
      coverTime.clear();
      pendingPasses.clear();
    },
  };
}
