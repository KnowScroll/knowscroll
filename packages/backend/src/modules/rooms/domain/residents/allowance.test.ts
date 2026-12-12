import { describe, expect, it } from 'vitest';
import {
  ALLOWANCE_DEFAULTS,
  allowanceWindowStart,
  turnsAvailable,
  turnsEarned,
  type AllowanceFacts,
} from './allowance.js';

const HOUR = 3_600_000;
const none: AllowanceFacts = { humanMessages: 0, presentPersonMs: 0, spent: 0 };

describe('the allowance of a room', () => {
  it('starts at zero: a room nobody wrote in and nobody opened has earned nothing', () => {
    expect(turnsEarned(none, ALLOWANCE_DEFAULTS)).toBe(0);
    expect(turnsAvailable(none, ALLOWANCE_DEFAULTS)).toBe(0);
  });

  it('earns floor(3 x 0.34 + 2 x 2) = 5 turns from three messages and two people for an hour', () => {
    const facts = { ...none, humanMessages: 3, presentPersonMs: 2 * HOUR };
    expect(turnsEarned(facts, ALLOWANCE_DEFAULTS)).toBe(5);
    expect(turnsAvailable({ ...facts, spent: 4 }, ALLOWANCE_DEFAULTS)).toBe(1);
    expect(turnsAvailable({ ...facts, spent: 5 }, ALLOWANCE_DEFAULTS)).toBe(0);
    expect(turnsAvailable({ ...facts, spent: 9 }, ALLOWANCE_DEFAULTS)).toBe(0);
  });

  it('earns about one turn per three messages, and exactly 17 from 50 (no rounding error of the machine)', () => {
    expect(turnsEarned({ ...none, humanMessages: 2 }, ALLOWANCE_DEFAULTS)).toBe(0);
    expect(turnsEarned({ ...none, humanMessages: 3 }, ALLOWANCE_DEFAULTS)).toBe(1);
    expect(turnsEarned({ ...none, humanMessages: 50 }, ALLOWANCE_DEFAULTS)).toBe(17);
  });

  it('earns two turns an hour for each person, counted from time, not from heads', () => {
    expect(turnsEarned({ ...none, presentPersonMs: HOUR / 2 - 1 }, ALLOWANCE_DEFAULTS)).toBe(0);
    expect(turnsEarned({ ...none, presentPersonMs: HOUR / 2 }, ALLOWANCE_DEFAULTS)).toBe(1);
    expect(turnsEarned({ ...none, presentPersonMs: 3 * HOUR }, ALLOWANCE_DEFAULTS)).toBe(6);
  });

  it('follows the rates it is given', () => {
    const rates = { perMessage: 1, perPersonHour: 0.5 };
    expect(turnsEarned({ humanMessages: 2, presentPersonMs: 2 * HOUR }, rates)).toBe(3);
    expect(turnsEarned({ humanMessages: 9, presentPersonMs: 9 * HOUR }, { perMessage: 0, perPersonHour: 0 })).toBe(0);
  });

  it('counts the window from the start of the UTC day', () => {
    expect(allowanceWindowStart(new Date('2026-12-12T23:59:59.999Z')).toISOString()).toBe('2026-12-12T00:00:00.000Z');
    expect(allowanceWindowStart(new Date('2026-12-13T00:00:00.000Z')).toISOString()).toBe('2026-12-13T00:00:00.000Z');
  });
});
