import type { RoomReelRefusal, RoomReelState } from '@knowscroll/contracts';

/**
 * What a person is told about "Make it a Reel" (Rooms v6 5.7, #966). Every line is plain words from what the server said; none claims
 * anything the server did not. Nothing here is consumption evidence for anyone.
 */

/** What an ask of a Reel came to, as the screen words it. */
export type ReelAskOutcome =
  | { readonly kind: 'posted' }
  | { readonly kind: 'already_there' }
  | { readonly kind: 'queued'; readonly ahead: number }
  /** `limit` is the size of the limit the server met (how many Reels a person, a room or the world may ask for in a UTC day). */
  | { readonly kind: 'refused'; readonly reason: RoomReelRefusal; readonly limit?: number | undefined }
  /** The Scroll can no longer be asked about (the room, the message or the Scroll went), or the person is not in the room. */
  | { readonly kind: 'unavailable' }
  /** The ask did not reach the server, or the answer did not come back. The same ask may be tried again. */
  | { readonly kind: 'failed' };

/** The ask that last went out from this screen: still in flight, or what it came to. */
export interface ReelAsk {
  readonly messageId: string;
  readonly outcome: ReelAskOutcome | 'asking';
}

export const REEL_MAKING_WORDS = 'Being made, about 15 to 25 minutes';
export const REEL_FAILED_WORDS = 'Could not make this one';
export const REEL_NOTHING_USED_WORDS = 'Nothing was used up';
export const REEL_DIDNT_PASS_WORDS = 'It didn’t pass its check';
const NOT_HERE_WORDS = 'Reels can’t be made here yet';

/**
 * The second line of a failure, in a card or under a Scroll: "Nothing was used up" when it failed before the engine ran, "It didn't pass
 * its check" when the engine had run and finished and the Reel was not good enough.
 */
export const reelFailureWords = (engineRan: boolean): string =>
  engineRan ? REEL_DIDNT_PASS_WORDS : REEL_NOTHING_USED_WORDS;

/**
 * How a request stands, in the line under the Scroll it was made for. `ahead` counts the Reel being made, so none ahead means this one is next.
 * A Scroll that may be asked about, and a Reel that is ready (the Reel is its own answer), have no line. A `failed` Scroll is one whose Reel
 * the engine made today and did not pass (the server turns the card back into the button when nothing had run).
 */
export function reelStateWords(state: RoomReelState): string | undefined {
  switch (state.state) {
    case 'queued':
      return state.ahead === 0 ? 'Next in the queue' : `In the queue, ${String(state.ahead)} ahead of yours`;
    case 'making':
      return REEL_MAKING_WORDS;
    case 'failed':
      return REEL_FAILED_WORDS;
    case 'unavailable_here':
      return NOT_HERE_WORDS;
    case 'can_ask':
    case 'ready':
      return undefined;
  }
}

/** "<Name> asked for the Reel": only when the server named the person; a card with no name says nothing of who asked. */
export function reelAskedWords(name: string | undefined): string | undefined {
  return name === undefined ? undefined : `${name} asked for the Reel`;
}

/**
 * Which limit a refused ask met, and how large it is when the server said ("You've asked for 2 Reels today"). A limit of none is the world
 * resting, whichever bound it was. A refusal with no size says which limit and not how large, so the words never invent a number.
 */
function refusalWords(reason: RoomReelRefusal, limit: number | undefined): string {
  if (limit === 0) return 'Reels are resting today';
  switch (reason) {
    case 'person_limit':
      return limit === undefined
        ? 'You’ve asked for all your Reels today'
        : `You’ve asked for ${String(limit)} ${limit === 1 ? 'Reel' : 'Reels'} today`;
    case 'room_limit':
      return limit === undefined
        ? 'This room has asked for all it can today'
        : `This room has asked for ${String(limit)} today`;
    case 'world_limit':
      return 'Reels are resting today';
    case 'unavailable_here':
      return NOT_HERE_WORDS;
    case 'failed_today':
      return 'This Reel didn’t pass its check today; try again tomorrow';
  }
}

/** The line an ask leaves under its Scroll when it was not simply taken: a limit, a Reel that is already there, or a failure. */
export function reelAskWords(outcome: ReelAskOutcome): string | undefined {
  switch (outcome.kind) {
    case 'refused':
      return refusalWords(outcome.reason, outcome.limit);
    case 'already_there':
      return 'That Reel is already in this room';
    case 'unavailable':
      return 'That isn’t available right now.';
    case 'failed':
      return 'Couldn’t ask just now. Try again in a moment.';
    case 'posted':
    case 'queued':
      return undefined;
  }
}
