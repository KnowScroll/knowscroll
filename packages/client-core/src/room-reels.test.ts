import { describe, expect, it } from 'vitest';
import {
  reelAskWords,
  reelAskedWords,
  reelFailureWords,
  reelStateWords,
  REEL_DIDNT_PASS_WORDS,
  REEL_FAILED_WORDS,
  REEL_NOTHING_USED_WORDS,
} from './room-reels';

const reel = { assetId: '0199c000-0000-7000-8000-000000000300', assetRevision: 1 };

describe('the words of a Reel ask', () => {
  it('says how a request stands under the Scroll it was made for', () => {
    expect(reelStateWords({ state: 'queued', ahead: 1 })).toBe('In the queue, 1 ahead of yours');
    expect(reelStateWords({ state: 'queued', ahead: 4 })).toBe('In the queue, 4 ahead of yours');
    expect(reelStateWords({ state: 'queued', ahead: 0 })).toBe('Next in the queue');
    expect(reelStateWords({ state: 'making' })).toBe('Being made, about 15 to 25 minutes');
    expect(reelStateWords({ state: 'failed' })).toBe(REEL_FAILED_WORDS);
    expect(reelStateWords({ state: 'unavailable_here' })).toBe('Reels can’t be made here yet');
  });

  it('says nothing for a Scroll that may be asked about, and for a Reel that is ready (the Reel itself is the answer)', () => {
    expect(reelStateWords({ state: 'can_ask' })).toBeUndefined();
    expect(reelStateWords({ state: 'ready', reel })).toBeUndefined();
  });

  it('splits a failure in two: nothing ran, or the engine ran and the Reel did not pass its check', () => {
    expect(REEL_NOTHING_USED_WORDS).toBe('Nothing was used up');
    expect(REEL_DIDNT_PASS_WORDS).toBe('It didn’t pass its check');
    expect(reelFailureWords(false)).toBe(REEL_NOTHING_USED_WORDS);
    expect(reelFailureWords(true)).toBe(REEL_DIDNT_PASS_WORDS);
  });

  it('names the asker only when there is a name', () => {
    expect(reelAskedWords('Ravi')).toBe('Ravi asked for the Reel');
    expect(reelAskedWords(undefined)).toBeUndefined();
  });

  it('tells each refusal in its own words, with the size of the limit the server named', () => {
    expect(reelAskWords({ kind: 'refused', reason: 'person_limit', limit: 2 })).toBe('You’ve asked for 2 Reels today');
    expect(reelAskWords({ kind: 'refused', reason: 'person_limit', limit: 1 })).toBe('You’ve asked for 1 Reel today');
    expect(reelAskWords({ kind: 'refused', reason: 'room_limit', limit: 3 })).toBe('This room has asked for 3 today');
    expect(reelAskWords({ kind: 'refused', reason: 'world_limit', limit: 20 })).toBe('Reels are resting today');
    expect(reelAskWords({ kind: 'refused', reason: 'unavailable_here' })).toBe('Reels can’t be made here yet');
    expect(reelAskWords({ kind: 'refused', reason: 'failed_today' })).toBe(
      'This Reel didn’t pass its check today; try again tomorrow',
    );
  });

  it('says only that Reels are resting for a limit of none, and gives no number it was not told', () => {
    for (const reason of ['person_limit', 'room_limit', 'world_limit'] as const)
      expect(reelAskWords({ kind: 'refused', reason, limit: 0 })).toBe('Reels are resting today');
    // A refusal that names no size says which limit and not how large.
    expect(reelAskWords({ kind: 'refused', reason: 'person_limit' })).toBe('You’ve asked for all your Reels today');
    expect(reelAskWords({ kind: 'refused', reason: 'room_limit' })).toBe('This room has asked for all it can today');
  });

  it('says nothing when an ask went through, and says so plainly when it did not', () => {
    expect(reelAskWords({ kind: 'posted' })).toBeUndefined();
    expect(reelAskWords({ kind: 'queued', ahead: 0 })).toBeUndefined();
    expect(reelAskWords({ kind: 'already_there' })).toBe('That Reel is already in this room');
    expect(reelAskWords({ kind: 'unavailable' })).toBe('That isn’t available right now.');
    expect(reelAskWords({ kind: 'failed' })).toBe('Couldn’t ask just now. Try again in a moment.');
  });
});
