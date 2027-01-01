import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { mentionChipOf, personColourOf, personColours, universe, youColour, type PersonColourName } from './index';
import { contrast, hueOf } from './test-support/contrast';

const all = Object.entries(personColours) as [PersonColourName, (typeof personColours)[PersonColourName]][];
/** The top and the foot of the Daylight sky: the darkest and the lightest ground a name sits on. */
const daylight = ['#B5CFFF', '#FFF1DC'] as const;

describe('the eight person colours', () => {
  it('are the eight of the Round 4 Tokens board', () => {
    expect(all.map(([name]) => name)).toEqual(['coral', 'rose', 'mint', 'lime', 'sky', 'teal', 'clay', 'steel']);
    expect(personColours.coral).toEqual({
      name: 'coral',
      face: '#FF7A5C',
      nameOnDark: '#FF9478',
      nameOnLight: '#9C3118',
      bubbleOnLight: '#FFD9CC',
    });
  });

  it.each(all)('%s can be read everywhere it is used', (_name, colour) => {
    expect(contrast(universe.ink, colour.face)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(colour.nameOnDark, universe.sky)).toBeGreaterThanOrEqual(4.5);
    for (const ground of [...daylight, colour.bubbleOnLight])
      expect(contrast(colour.nameOnLight, ground)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(universe.ink, colour.bubbleOnLight)).toBeGreaterThanOrEqual(4.5);
  });

  it.each(all)('%s is not violet, lilac, cobalt or yellow', (_name, colour) => {
    for (const value of [colour.face, colour.nameOnDark, colour.nameOnLight]) {
      expect(hueOf(value) < 225 || hueOf(value) > 325, `${value} has hue ${String(hueOf(value))}`).toBe(true);
      expect([universe.focus, universe.cobalt]).not.toContain(value);
    }
  });

  it('gives one person the same colour every time', () => {
    const id = randomUUID();
    expect(personColourOf(id)).toBe(personColourOf(id));
  });

  it('spreads people over all eight', () => {
    const counts = new Map<string, number>();
    for (let person = 0; person < 4000; person += 1) {
      const { name } = personColourOf(randomUUID());
      counts.set(name, (counts.get(name) ?? 0) + 1);
    }
    expect(counts.size).toBe(8);
    for (const count of counts.values()) {
      expect(count / 4000).toBeGreaterThan(0.08);
      expect(count / 4000).toBeLessThan(0.17);
    }
  });

  it('has a colour for an id that is not a UUID', () => {
    for (const id of ['', 'ravi', 'deleted-person', '🙂'])
      expect(Object.values(personColours)).toContain(personColourOf(id));
  });
});

describe('your own colours', () => {
  it('keeps your bubble cobalt (D-502)', () => {
    expect(youColour.bubble).toBe(universe.cobalt);
  });
});

describe('a mention chip', () => {
  const person = { kind: 'person', personId: '0192f0c4-0000-7000-8000-000000000001' } as const;
  const residents = ['#FFE44D', '#2C46E8', '#E8452C', '#A58BFF', '#14C79B'] as const;

  it('is solid yellow for you and for nobody else', () => {
    for (const onOwnBubble of [true, false]) {
      expect(mentionChipOf({ kind: 'you' }, onOwnBubble).fill).toBe(universe.focus);
      expect(mentionChipOf(person, onOwnBubble).fill).not.toBe(universe.focus);
      for (const colour of residents)
        expect(mentionChipOf({ kind: 'resident', colour }, onOwnBubble).fill).not.toBe(universe.focus);
    }
  });

  it('wears the face colour for a person, and a pale tint with an edge for a resident', () => {
    expect(mentionChipOf(person, false)).toEqual({
      fill: personColourOf(person.personId).face,
      text: universe.ink,
      edge: null,
    });
    // The board's numbers for Tala, Orin and Mira at 18% over paper (Tala's green is 248.5, which the board cut to F8).
    expect(mentionChipOf({ kind: 'resident', colour: '#FFE44D' }, false)).toEqual({
      fill: '#FFF9D4',
      text: universe.ink,
      edge: '#FFE44D',
    });
    expect(mentionChipOf({ kind: 'resident', colour: '#2C46E8' }, false).fill).toBe('#D9DCF0');
    expect(mentionChipOf({ kind: 'resident', colour: '#E8452C' }, false).fill).toBe('#FBDCCE');
  });

  it('is paper with an edge for a resident inside your own cobalt bubble', () => {
    expect(mentionChipOf({ kind: 'resident', colour: '#FFE44D' }, true)).toEqual({
      fill: universe.paper,
      text: universe.ink,
      edge: '#FFE44D',
    });
  });

  it('can always be read', () => {
    const chips = [
      mentionChipOf({ kind: 'you' }, false),
      ...all.map(([, colour]) => ({ fill: colour.face, text: universe.ink })),
      ...residents.map((colour) => mentionChipOf({ kind: 'resident', colour }, true)),
    ];
    for (const chip of chips) expect(contrast(chip.text, chip.fill)).toBeGreaterThanOrEqual(4.5);
  });
});
