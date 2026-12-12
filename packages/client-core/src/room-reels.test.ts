import { describe, expect, it } from 'vitest';
import { reelAskWords, reelAskedWords, reelStateWords, REEL_FAILED_WORDS, REEL_NOTHING_USED_WORDS } from './room-reels';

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

  it('says that nothing was used up when a Reel could not be made', () => {
    expect(REEL_NOTHING_USED_WORDS).toBe('Nothing was used up');
  });

  it('names the asker only when there is a name', () => {
    expect(reelAskedWords('Ravi')).toBe('Ravi asked for the Reel');
    expect(reelAskedWords(undefined)).toBeUndefined();
  });

  it('tells each refusal in its own words, so a person knows which limit they met', () => {
    expect(reelAskWords({ kind: 'refused', reason: 'person_limit' })).toBe('You’ve asked for all your Reels today');
    expect(reelAskWords({ kind: 'refused', reason: 'room_limit' })).toBe('This room has asked for all it can today');
    expect(reelAskWords({ kind: 'refused', reason: 'world_limit' })).toBe('Reels are resting today');
    expect(reelAskWords({ kind: 'refused', reason: 'unavailable_here' })).toBe('Reels can’t be made here yet');
  });

  it('says nothing when an ask went through, and says so plainly when it did not', () => {
    expect(reelAskWords({ kind: 'posted' })).toBeUndefined();
    expect(reelAskWords({ kind: 'queued', ahead: 0 })).toBeUndefined();
    expect(reelAskWords({ kind: 'already_there' })).toBe('That Reel is already in this room');
    expect(reelAskWords({ kind: 'unavailable' })).toBe('That isn’t available right now.');
    expect(reelAskWords({ kind: 'failed' })).toBe('Couldn’t ask just now. Try again in a moment.');
  });
});
