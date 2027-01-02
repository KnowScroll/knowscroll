import { describe, expect, it } from 'vitest';
import { lookInYear } from './kin.js';

describe('a look in its year', () => {
  it('dresses a person for the time the stage plays in', () => {
    expect(lookInYear('person', 'man', 1776)).toBe('man-1700s');
    expect(lookInYear('person', undefined, 1776)).toBe('man-1700s');
    expect(lookInYear('person', 'lady', 2005)).toBe('modern-woman');
    expect(lookInYear('crowd', 'people', 1066)).toBe('villagers');
    expect(lookInYear('lamp', 'electric', 1850)).toBe('oil');
    expect(lookInYear('person', 'lady', 1840)).toBe('lady-1800s');
    expect(lookInYear('person', 'soldier', 1882)).toBe('soldier-1800s');
    expect(lookInYear('crowd', 'soldiers', 1882)).toBe('soldiers-1800s');
    expect(lookInYear('rider', 'soldier', 1882)).toBe('soldier-1800s');
    expect(lookInYear('board', undefined, 1766)).toBe('wigs');
    expect(lookInYear('board', 'beards', 2005)).toBe('suits');
    expect(lookInYear('pen', undefined, 1905)).toBe('dip');
    // Gentlemen are dressed for their year by the drawing, so they stay gentlemen.
    expect(lookInYear('crowd', 'gentlemen', 1766)).toBe('gentlemen');
  });
  it('leaves alone what fits, what is of no time, and what has no counterpart', () => {
    expect(lookInYear('person', 'gentleman', 1850)).toBe('gentleman');
    expect(lookInYear('person', undefined, 1900)).toBeUndefined();
    expect(lookInYear('person', 'king', 1990)).toBe('king');
    expect(lookInYear('horse', undefined, 1200)).toBeUndefined();
  });
});
