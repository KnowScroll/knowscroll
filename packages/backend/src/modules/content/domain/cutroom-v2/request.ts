export interface SuppliedFact {
  readonly id: string;
  readonly text: string;
}
interface TwinClaim {
  readonly claimId: string;
  readonly statement: string;
  readonly truthState: string;
}

/** What KnowScroll asks of cutroom-v2 for a Reel (D-474): a 45 second film, refused by the engine's own gate above 119 (D-486; was 59 in D-474). */
export const REEL_SECONDS = 45;
export const REEL_MAX_SECONDS = 119;
/**
 * A factual order needs this many of the twin's claims: the engine's own floor for an order with no research (cutroom-v2
 * `MIN_SUPPLIED_FOR_NO_RESEARCH`). It was 6 until D-519, for a Reel of 6 to 8 shots with more to cite; for the MVP every Scroll
 * the engine can take gets its Reel.
 */
export const MIN_ORDER_FACTS = 3;
/** The most claims a Scroll's provenance holds, and fewer than the engine's 60. */
export const MAX_ORDER_FACTS = 48;
/** The engine's limits on one supplied fact (cutroom-v2 `docs/contract.md`). */
const FACT_ID = /^[A-Za-z0-9._:-]{1,80}$/;
const FACT_TEXT_MAX = 600;
const REQUEST_TEXT_MAX = 4000;

/** Truth states whose claims a Reel may be written from (D-465): what the Scroll documents or synthesises, nothing it only hopes. */
const SENDABLE: ReadonlySet<string> = new Set(['documented', 'synthesis']);

/**
 * The twin Scroll's claims as the facts of an order, in provenance order. A claim the engine could not take as it is (an id with
 * other characters, a statement over 600 characters, a repeated id) is left out rather than cut: a fact that is changed is not the
 * twin's claim, and the result check compares the sheet with what was sent, word for word.
 */
export function twinFacts(claims: readonly TwinClaim[]): readonly SuppliedFact[] {
  const seen = new Set<string>();
  const facts: SuppliedFact[] = [];
  for (const claim of claims) {
    if (!SENDABLE.has(claim.truthState) || !FACT_ID.test(claim.claimId) || seen.has(claim.claimId)) continue;
    const text = claim.statement.trim();
    if (text === '' || text.length > FACT_TEXT_MAX) continue;
    seen.add(claim.claimId);
    facts.push({ id: claim.claimId, text });
    if (facts.length === MAX_ORDER_FACTS) break;
  }
  return facts;
}

/** The order's request text: the twin's title and its dek. */
export const requestTextOf = (twin: { readonly title: string; readonly dek: string }): string =>
  `${twin.title}. ${twin.dek}`.slice(0, REQUEST_TEXT_MAX);

/**
 * The exact JSON bytes of `POST /reels`. They are stored on the attempt before anything is sent and are the only bytes ever sent
 * under this request id (D-473). A research order sends no facts and `research: true`; a factual one sends the frozen facts and
 * `research: false`.
 */
export function requestBytes(order: {
  readonly requestText: string;
  readonly facts: readonly SuppliedFact[];
  readonly research: boolean;
  readonly requestId: string;
  readonly template?: string | undefined;
}): string {
  return JSON.stringify({
    request: order.requestText,
    ...(order.template === undefined ? {} : { template: order.template }),
    seconds: REEL_SECONDS,
    max_seconds: REEL_MAX_SECONDS,
    request_id: order.requestId,
    ...(order.research ? { research: true } : { facts: order.facts, research: false }),
  });
}
