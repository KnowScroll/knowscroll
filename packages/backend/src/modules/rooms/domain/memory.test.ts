import { describe, expect, it } from 'vitest';
import { MEMORY_RULES, memoryDue, memoryProblem, namesAMember, type MemoryFacts } from './memory.js';

const facts = (over: Partial<MemoryFacts> = {}): MemoryFacts => ({
  state: 'none',
  readable: 12,
  newSince: 0,
  ...over,
});

describe('when the room’s memory is written (D-247)', () => {
  it('writes the first text once there is enough to remember, and not before', () => {
    expect(memoryDue(facts())).toBe('first');
    expect(memoryDue(facts({ readable: MEMORY_RULES.minReadable }))).toBe('first');
    expect(memoryDue(facts({ readable: MEMORY_RULES.minReadable - 1 }))).toBeUndefined();
    expect(memoryDue(facts({ readable: 0 }))).toBeUndefined();
  });

  it('writes again after something it read was removed, kept out or deleted (stale)', () => {
    expect(memoryDue(facts({ state: 'stale' }))).toBe('stale');
    // ...but not from what is left when too little is left.
    expect(memoryDue(facts({ state: 'stale', readable: 3 }))).toBeUndefined();
  });

  it('writes again after enough new messages, and not for a few', () => {
    expect(memoryDue(facts({ state: 'ready', newSince: MEMORY_RULES.grownBy - 1 }))).toBeUndefined();
    expect(memoryDue(facts({ state: 'ready', newSince: MEMORY_RULES.grownBy }))).toBe('grown');
  });

  it('is bounded: the window is a fixed number of messages and the text a fixed number of characters', () => {
    expect(MEMORY_RULES.windowMessages).toBeLessThanOrEqual(60);
    expect(MEMORY_RULES.maxChars).toBeLessThanOrEqual(600);
  });
});

describe('what a memory may say', () => {
  it('is plain, bounded text without a link', () => {
    expect(memoryProblem('People compared tides.\nOne question about spring tides is open.')).toBeUndefined();
    expect(memoryProblem('')).toBe('empty');
    expect(memoryProblem('x'.repeat(MEMORY_RULES.maxChars + 1))).toBe('too_long');
    expect(memoryProblem('See https://example.org')).toBe('has_link');
    expect(memoryProblem('Two lines\u0007 with a bell')).toBe('control');
  });

  it('names no one and claims to be no person', () => {
    expect(memoryProblem('Member 2 asked about tides.')).toBe('names_a_member');
    expect(memoryProblem('I am a student and I like tides.')).toBe('claims_to_be_a_person');
  });

  it('speaks of no self that is not there: no first person and no claimed experience', () => {
    expect(memoryProblem('People asked how I picture tides.')).toBe('first_person');
    expect(memoryProblem('My notes say tides are open.')).toBe('first_person');
    expect(memoryProblem('Someone said it changed how people picture tides.')).toBe('claims_experience');
    expect(memoryProblem('The residents remember a long thread about tides.')).toBe('claims_experience');
    // A Roman numeral is not the pronoun.
    expect(memoryProblem('People compared Type I and Type II supernovae.')).toBeUndefined();
  });

  it('names no member: not their display name, any word of it, or their handle, in any case', () => {
    const names = ['Priya Raman', 'priya_r', 'Li Wu'];
    expect(memoryProblem('Someone asked Priya about tides.', names)).toBe('names_a_member');
    expect(memoryProblem('Raman had a question about tides.', names)).toBe('names_a_member');
    expect(memoryProblem('PRIYA_R asked about tides.', names)).toBe('names_a_member');
    expect(memoryProblem('People thanked li wu for the link.', names)).toBe('names_a_member');
    expect(memoryProblem('People compared tides and an open question remains.', names)).toBeUndefined();
    // Whole words only, and a name's short parts are checked only as part of the whole name.
    expect(memoryProblem('The Ramanujan sums came up.', names)).toBeUndefined();
    expect(memoryProblem('People like Li-ion batteries.', names)).toBeUndefined();
  });

  it('finds a name beside punctuation, in other scripts, and with regular-expression characters in it', () => {
    expect(namesAMember('Ask Ünal, please', ['Ünal Kaya'])).toBe(true);
    expect(namesAMember('thanks (sam.k)!', ['sam.k'])).toBe(true);
    expect(namesAMember('thanks samxk', ['sam.k'])).toBe(false);
    expect(namesAMember('anything', [''])).toBe(false);
    expect(namesAMember('anything', [])).toBe(false);
  });
});
