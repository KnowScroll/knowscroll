import { makeTimeline, shownStates, tweenAtIndex, tweenAtPos, tweenBetween } from './timeline';

describe('the position of a drawing between its states', () => {
  it('turns the prototype position (a paragraph index plus a fraction) into two neighbours and a fraction', () => {
    expect(tweenAtPos(0, 4)).toEqual({ from: 0, to: 1, t: 0 });
    expect(tweenAtPos(1.25, 4)).toEqual({ from: 1, to: 2, t: 0.25 });
    expect(tweenAtPos(2.9999999, 4)).toEqual({ from: 3, to: 3, t: 0 });
    // the last state has no neighbour after it; a position past either end stays on the list
    expect(tweenAtPos(3, 4)).toEqual({ from: 3, to: 3, t: 0 });
    expect(tweenAtPos(9, 4)).toEqual({ from: 3, to: 3, t: 0 });
    expect(tweenAtPos(-2, 4)).toEqual({ from: 0, to: 1, t: 0 });
    expect(tweenAtPos(0.5, 1)).toEqual({ from: 0, to: 0, t: 0 });
  });

  it('holds a whole index, and runs between two indexes that need not be neighbours', () => {
    expect(tweenAtIndex(2)).toEqual({ from: 2, to: 2, t: 0 });
    expect(tweenBetween(1, 5, 0.4)).toEqual({ from: 1, to: 5, t: 0.4 });
    expect(tweenBetween(1, 5, 7)).toEqual({ from: 1, to: 5, t: 1 });
  });
});

describe('the maths of the states a picture goes through', () => {
  const timeline = makeTimeline([{ upTo: 1, lit: ['a'] }, { upTo: 3 }, {}]);

  it('says which state counts: the one the reader is at, or the one they have all but reached', () => {
    expect(timeline.beat(tweenAtIndex(1))).toBe(1);
    expect(timeline.beat(tweenBetween(0, 1, 0.4))).toBe(0);
    expect(timeline.beat(tweenBetween(0, 1, 1))).toBe(1);
    expect(timeline.beat(tweenBetween(0, 2, 0.9999999))).toBe(2);
  });

  it('counts the items reached: a state with no upTo reaches them all', () => {
    expect(timeline.reachedAt(tweenAtIndex(0), 5)).toBe(1);
    expect(timeline.reachedAt(tweenAtIndex(1), 5)).toBe(3);
    expect(timeline.reachedAt(tweenAtIndex(2), 5)).toBe(5);
    expect(timeline.reachedAt(tweenAtIndex(2), 5)).toBe(5);
    expect(timeline.reachedAt(tweenBetween(0, 1, 0.5), 5)).toBe(2);
    expect(timeline.reachedAt(tweenBetween(0, 2, 0.5), 5)).toBe(3);
    // never more than the picture has
    expect(timeline.reachedAt(tweenAtIndex(1), 2)).toBe(2);
  });

  it('blends a number between two states with the pen ease, and lands on the new state', () => {
    const lit = (state: number): number => (timeline.info[state]?.lit.has('a') ? 1 : 0);
    expect(timeline.blend(tweenAtIndex(0), lit)).toBe(1);
    expect(timeline.blend(tweenBetween(0, 1, 0), lit)).toBe(1);
    expect(timeline.blend(tweenBetween(0, 1, 0.5), lit)).toBeCloseTo(0.5, 6);
    expect(timeline.blend(tweenBetween(0, 1, 1), lit)).toBe(0);
    // the ease is slow at first: a quarter of the way in, the first state still weighs more than the second
    expect(timeline.blend(tweenBetween(0, 1, 0.25), lit)).toBeGreaterThan(0.5);
  });

  it('treats a picture with no states as one empty state', () => {
    const none = makeTimeline([]);
    expect(none.info).toHaveLength(1);
    expect(none.reachedAt(tweenAtIndex(0), 4)).toBe(4);
  });
});

describe('the list and the index a figure is drawn with', () => {
  const list = [{ upTo: 1 }, { upTo: 2 }, { upTo: 1, lit: ['a'] }, { upTo: 2, lit: ['b'] }, { upTo: 3 }];

  it('uses the index the figure was given when its state is there', () => {
    expect(shownStates(list, 1, { upTo: 2 })).toEqual({ states: list, index: 1 });
  });

  it('finds the state a control put the picture in, nearest to the beat that has the control', () => {
    expect(shownStates(list, 1, { upTo: 1, lit: ['a'] })).toEqual({ states: list, index: 2 });
    expect(shownStates([...list, { upTo: 1 }], 5, { upTo: 1 })).toEqual({ states: [...list, { upTo: 1 }], index: 5 });
    // the same state twice in the list: the one nearer to the hint wins
    expect(shownStates([{ upTo: 1 }, { upTo: 2 }, { upTo: 1 }], 2, { upTo: 1 }).index).toBe(2);
    expect(shownStates([{ upTo: 1 }, { upTo: 2 }, { upTo: 1 }], 0, { upTo: 1 }).index).toBe(0);
  });

  it('adds a state the list does not hold, so every state has an index', () => {
    expect(shownStates(list, 0, { lit: ['zzz'] })).toEqual({ states: [...list, { lit: ['zzz'] }], index: 5 });
  });

  it('draws a figure that has no list as that one state', () => {
    expect(shownStates(undefined, undefined, { upTo: 2 })).toEqual({ states: [{ upTo: 2 }], index: 0 });
    expect(shownStates([], 4, { upTo: 2 })).toEqual({ states: [{ upTo: 2 }], index: 0 });
  });

  it('compares states whatever the order of their keys', () => {
    expect(shownStates([{ upTo: 1, lit: ['a'] }], 0, { lit: ['a'], upTo: 1 }).index).toBe(0);
  });
});
