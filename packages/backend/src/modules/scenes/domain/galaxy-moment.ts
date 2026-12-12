/**
 * The rules of the mark of "the moment" a subject becomes a galaxy (#982, D-493). Pure: times come in, decisions go out.
 * It is a birth's claim-then-finish (`formation-presentation.v1`) without the freshness window, so nothing here ever
 * lapses: a moment with no claim, or whose claim ran out, waits for the next claimant for ever.
 */
export interface MomentClaim {
  readonly claimId: string;
  /** The claimant's own device token, so the same device asking again is the same claimant. */
  readonly deviceToken: string;
  readonly claimedAt: string;
  readonly expiresAt: string;
}
export interface MomentRecord {
  readonly systemId: string;
  readonly claim: MomentClaim;
  /** Set once, with the claim that finished it. */
  readonly finished?: { readonly disposition: 'shown' | 'skipped'; readonly recordedAt: string };
}

/** A claim as granted at `now`: it lasts `claimSeconds`, the claim window of a birth (`GALAXY_MOMENT_POLICY`). */
export function newClaim(claimId: string, deviceToken: string, now: Date, claimSeconds: number): MomentClaim {
  return {
    claimId,
    deviceToken,
    claimedAt: now.toISOString(),
    expiresAt: new Date(now.getTime() + claimSeconds * 1000).toISOString(),
  };
}

const live = (claim: MomentClaim, now: Date) => now.getTime() < Date.parse(claim.expiresAt);

export type ClaimDecision =
  /** No row yet: create it with a new claim. */
  | { readonly kind: 'grant' }
  /** The claim ran out: replace it with a new one. */
  | { readonly kind: 'take_over' }
  /** The same device asks again during its own live claim: answer with that claim, renew nothing. */
  | { readonly kind: 'replay'; readonly claim: MomentClaim }
  | { readonly kind: 'refuse'; readonly reason: 'already_claimed' | 'finished' };

/** Who may claim: anyone when none holds a live claim, the holder again (idempotent), never another device during a live claim. */
export function decideClaim(record: MomentRecord | undefined, deviceToken: string, now: Date): ClaimDecision {
  if (!record) return { kind: 'grant' };
  if (record.finished) return { kind: 'refuse', reason: 'finished' };
  if (!live(record.claim, now)) return { kind: 'take_over' };
  return record.claim.deviceToken === deviceToken
    ? { kind: 'replay', claim: record.claim }
    : { kind: 'refuse', reason: 'already_claimed' };
}

export type FinishDecision =
  | { readonly kind: 'record' }
  /** It was already finished with this claim: nothing changes, and the answer it holds is the answer. */
  | { readonly kind: 'repeat'; readonly disposition: 'shown' | 'skipped' }
  /** Not the claimant, a claim taken over by another, or nothing claimed. */
  | { readonly kind: 'refuse' };

/**
 * Only the device and claim that were granted may finish. A claim that has run out still finishes when nobody took it over: the
 * device did play the moment, and refusing it would make the next device play it again. Once finished the first answer stays.
 */
export function decideFinish(
  record: MomentRecord | undefined,
  who: { readonly claimId: string; readonly deviceToken: string },
): FinishDecision {
  if (!record || record.claim.claimId !== who.claimId || record.claim.deviceToken !== who.deviceToken)
    return { kind: 'refuse' };
  return record.finished ? { kind: 'repeat', disposition: record.finished.disposition } : { kind: 'record' };
}
