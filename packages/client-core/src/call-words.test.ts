import { describe, expect, it } from 'vitest';
import type { ThreadCall } from '@knowscroll/contracts';
import {
  callBandWords,
  callClosedWords,
  callCountWords,
  callKey,
  callPartLabel,
  callTagWords,
  callUpdateWords,
  callWaitWords,
  optionLetter,
  revealToOpen,
} from './call-words';

const id = (n: number) => `0199a000-0000-7000-8000-${n.toString(16).padStart(12, '0')}`;
const base = {
  part: 2,
  assetId: id(40),
  assetRevision: 1,
  prompt: 'When are tides biggest?',
  options: ['Full and new moon', 'Half moon', 'Always the same'],
  called: 2,
  of: 4,
};
const person = { kind: 'person' as const, personId: id(10), handle: 'ci.asha', displayName: 'Asha fixture' };
type Revealed = Extract<ThreadCall, { stage: 'revealed' }>;
const revealed = (patch: Partial<Revealed> = {}): Revealed => ({
  ...base,
  stage: 'revealed',
  option: 0,
  answer: 0,
  explain: 'Spring tides.',
  right: true,
  picks: [{ person, you: true, option: 0, right: true }],
  rightCount: 1,
  ...patch,
});

describe('the words for a Scroll that was updated since the call began (D-233)', () => {
  it('says the call keeps the question the thread called on, or asks the new one afresh, and nothing when it is current', () => {
    expect(callUpdateWords({ part: 1, updated: 'held' })).toBe(
      'Part 1 has been updated since your thread started calling. The call keeps the question your thread called on, so everyone answers the same one.',
    );
    expect(callUpdateWords({ part: 3, updated: 'restarted' })).toBe(
      'Part 3 has been updated, and the question your thread called on can’t be shown any more. This call asks the new question afresh.',
    );
    expect(callUpdateWords({ part: 2 })).toBeUndefined();
  });
});

describe('the words of a call', () => {
  it('letters the options and names the part', () => {
    expect([0, 1, 2].map(optionLetter)).toEqual(['A', 'B', 'C']);
    expect(callPartLabel({ part: 2 })).toBe('Before Part 2');
  });

  it('says on its top line what it is, or how it came out for the person', () => {
    expect(callBandWords({ ...base, stage: 'open' })).toBe('Call it · before Part 2');
    expect(callBandWords({ ...base, stage: 'locked', option: 1 })).toBe('Called · before Part 2');
    expect(callBandWords({ ...base, stage: 'closed', reason: 'started' })).toBe('Call it · before Part 2');
    expect(callBandWords(revealed())).toBe('Revealed · you called it');
    // Another answer is a twist, never a loss.
    expect(callBandWords(revealed({ right: false, option: 1 }))).toBe('Revealed · a plot twist for you');
    // Covered, it doesn't tell how it came out.
    expect(callBandWords(revealed(), true)).toBe('Called · before Part 2');
  });

  it('counts who called, without naming anyone', () => {
    expect(callCountWords({ called: 2, of: 3 })).toBe('2 of 3 have called.');
    expect(callCountWords({ called: 0, of: 3 })).toBe('Nobody has called yet.');
  });

  it('says when the answers show, and who is waited for when somebody shows no place', () => {
    expect(callWaitWords({ part: 2 }, true)).toBe('Answers show once everyone has finished Part 2, or after two days.');
    expect(callWaitWords({ part: 2 }, false)).toBe(
      'Answers show once everyone who shares where they are has finished Part 2, or after two days.',
    );
  });

  it('says why a call can’t be made any more', () => {
    expect(callClosedWords({ reason: 'started' })).toBe('You started this part, so it isn’t a guess now.');
    expect(callClosedWords({ reason: 'revealed' })).toBe('The answers were shown before you called.');
  });

  it('says the stage in a word or two on a part’s row, and nothing for a call that is closed', () => {
    expect(callTagWords({ ...base, stage: 'open' })).toBe('Call it');
    expect(callTagWords({ ...base, stage: 'locked', option: 0 })).toBe('Called');
    expect(callTagWords(revealed())).toBe('Revealed');
    expect(callTagWords({ ...base, stage: 'closed', reason: 'started' })).toBeUndefined();
  });
});

describe('what this device remembers of a call', () => {
  it('remembers a reveal by part and exact revision, so a corrected Scroll asks again', () => {
    const reveal = revealed({ part: 1, assetId: id(41) });
    expect(callKey(reveal)).not.toBe(callKey({ ...reveal, assetRevision: 2 }));
  });
});

describe('which reveal the thread opens by itself (D-389)', () => {
  const reveal = (part: number) => revealed({ part, assetId: id(40 + part) });
  const none: ReadonlySet<string> = new Set();

  it('opens only when the reader’s own shared place says they finished that part', () => {
    const two = reveal(2);
    expect(revealToOpen([two], none, { part: 2, state: 'finished' })).toBe(two);
    expect(revealToOpen([two], none, { part: 3, state: 'on' })).toBe(two);
    expect(revealToOpen([two], none, { part: 2, state: 'on' })).toBeUndefined();
    expect(revealToOpen([two], none, { part: 1, state: 'finished' })).toBeUndefined();
    // A reader who hides their place, or has none, is not shown it unasked.
    expect(revealToOpen([two], none, undefined)).toBeUndefined();
  });

  it('opens only the newest reveal, and never one already shown', () => {
    const [one, two] = [reveal(1), reveal(2)];
    const own = { part: 3, state: 'on' } as const;
    expect(revealToOpen([one, two], none, own)).toBe(two);
    // The older one stays on its part's row, also once the newest was shown.
    expect(revealToOpen([one, two], new Set([callKey(two)]), own)).toBeUndefined();
    // Of the parts the reader finished: the newest of all would spoil one they are still on.
    expect(revealToOpen([one, two], none, { part: 2, state: 'on' })).toBe(one);
    expect(revealToOpen([one, two], new Set([callKey(one), callKey(two)]), own)).toBeUndefined();
  });
});
