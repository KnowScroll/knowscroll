import type { GalaxyMomentOutcome } from '@knowscroll/client-core';
import type { GalaxyMomentClaim, GalaxyMomentsRead } from '@knowscroll/contracts';
import type { VoyageTarget } from '../ladder';

/**
 * The device's decisions about the moment a star becomes a galaxy (#984, row 3), apart from the calls and the screen: pure
 * functions of what the server answered (`galaxy-moment.v1`, D-493). A moment waits for the person with no time limit and
 * plays once, on the first device that opens their own Universe: that device reads which galaxies wait, claims the first it
 * can draw, plays it, and says how it ended. `use-galaxy-moment-claim.ts` runs these in that order.
 */

/**
 * The galaxy whose moment to claim now, or null for none. Only the person's own Universe plays one: a friend's never does,
 * and neither does a read that did not come back. The server lists the waiting galaxies in the order they formed; the first
 * one this stage can draw as a galaxy (`drawable`) is the one to play, so a moment never plays for a galaxy that is not there.
 */
export function momentToClaim(input: {
  readonly own: boolean;
  readonly read: GalaxyMomentOutcome<GalaxyMomentsRead>;
  readonly drawable: readonly string[];
}): string | null {
  if (!input.own || input.read.status !== 'ready') return null;
  const waiting = input.read.value.awaiting.find((galaxy) => input.drawable.includes(galaxy.systemId));
  return waiting?.systemId ?? null;
}

/**
 * What a claim lets the device do. Only a `claimed` answer is permission to play. Another device's live claim, a moment that
 * was already shown or skipped and a galaxy the server does not know all play nothing, and so does a call that failed: the
 * galaxy is drawn as already formed. Under reduced motion nothing plays either, the finished galaxy is what shows, and the
 * moment is over at once (`show-finished`: finish it `shown`).
 */
export type AfterClaim =
  | { readonly then: 'nothing' }
  | { readonly then: 'play'; readonly claimId: string }
  | { readonly then: 'show-finished'; readonly claimId: string };

export function afterClaim(outcome: GalaxyMomentOutcome<GalaxyMomentClaim>, reducedMotion: boolean): AfterClaim {
  if (outcome.status !== 'ready' || outcome.value.outcome !== 'claimed') return { then: 'nothing' };
  const { claimId } = outcome.value;
  return reducedMotion ? { then: 'show-finished', claimId } : { then: 'play', claimId };
}

/**
 * The one rule for the camera (#984): the moment plays where the camera rests at that galaxy's own stop, so this is the galaxy
 * (its system id) the camera rests at, or null. Never in a friend's Universe or with the new look off (`own` is false then), never
 * at the galaxy's heart, a star or a planet of it, never in a flight, and only for a galaxy the stage draws (`drawn`). The stage
 * never moves the camera for the moment: it waits until the person comes to the galaxy.
 */
export function galaxyAtRest(input: {
  readonly own: boolean;
  readonly target: Pick<VoyageTarget, 'stop' | 'systemId' | 'heart'>;
  readonly flying: boolean;
  readonly drawn: readonly { readonly systemId: string }[];
}): string | null {
  const { own, target, flying, drawn } = input;
  if (!own || flying || target.stop !== 'galaxy' || target.heart === true || target.systemId === null) return null;
  return drawn.some((world) => world.systemId === target.systemId) ? target.systemId : null;
}
