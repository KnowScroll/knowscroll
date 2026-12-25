import { createFallDoor, galaxyAtHeart, heartPressable, NO_FALL } from './galaxy-fall-door';

const WORDS = { title: 'The heart of X', line: 'Inside the black hole of X · drag to look round', back: 'X' };

describe('the door between the black hole’s card and the fall', () => {
  it('does nothing where nobody answers: no fall begins, and Back is not its', () => {
    const door = createFallDoor();
    expect(() => door.begin()).not.toThrow();
    expect(door.close()).toBe(false);
    expect(door.getState()).toBe(NO_FALL);
  });

  it('is ready only while a layer answers, so the card offers "Fall in" only where a press is heard', () => {
    const door = createFallDoor();
    const heard = jest.fn();
    door.subscribe(heard);
    expect(door.getState().ready).toBe(false);
    door.answer({ begin: () => undefined, back: () => false });
    expect(door.getState().ready).toBe(true);
    expect(heard).toHaveBeenCalledTimes(1);
    // Nothing changes for a listener when the layer only answers anew, or says what runs.
    door.answer({ begin: () => undefined, back: () => false });
    door.tell({ running: false, words: null });
    expect(heard).toHaveBeenCalledTimes(1);
    door.tell({ running: true, words: WORDS });
    expect(door.getState()).toEqual({ ready: true, running: true, words: WORDS });
    door.answer(null);
    expect(door.getState()).toBe(NO_FALL);
    expect(heard).toHaveBeenCalledTimes(3);
  });

  it('passes "Fall in" and Back to the layer that answers, and Back is the fall’s only when it says so', () => {
    const door = createFallDoor();
    const begin = jest.fn();
    let took = true;
    door.answer({ begin, back: () => took });
    door.begin();
    expect(begin).toHaveBeenCalledTimes(1);
    expect(door.close()).toBe(true);
    took = false;
    expect(door.close()).toBe(false);
  });

  it('tells the surface only what changed, and the same state is the same object', () => {
    const door = createFallDoor();
    const heard = jest.fn();
    const stop = door.subscribe(heard);
    door.tell({ running: true, words: null });
    const first = door.getState();
    door.tell({ running: true, words: null });
    expect(door.getState()).toBe(first);
    expect(heard).toHaveBeenCalledTimes(1);
    door.tell({ running: true, words: WORDS });
    door.tell({ running: true, words: { ...WORDS } });
    expect(heard).toHaveBeenCalledTimes(2);
    stop();
    door.tell({ running: false, words: null });
    expect(heard).toHaveBeenCalledTimes(2);
  });

  it('says nothing runs once the layer is gone, so a screen never stays hidden behind a fall that is not there', () => {
    const door = createFallDoor();
    door.answer({ begin: () => undefined, back: () => true });
    door.tell({ running: true, words: WORDS });
    const heard = jest.fn();
    door.subscribe(heard);
    door.answer(null);
    expect(door.getState()).toBe(NO_FALL);
    expect(heard).toHaveBeenCalledTimes(1);
    expect(door.close()).toBe(false);
  });
});

describe('where the fall may be played', () => {
  const door = createFallDoor();
  const drawn = [{ systemId: 'g1' }];
  const heart = { stop: 'galaxy', systemId: 'g1', heart: true } as const;
  const at = (over: Partial<Parameters<typeof galaxyAtHeart>[0]> = {}) =>
    galaxyAtHeart({ own: true, door, target: heart, drawn, ...over });

  it('is the galaxy whose black hole the camera is at, in the person’s own Universe where a door is given', () => {
    expect(at()).toBe('g1');
  });

  it('is nowhere in a friend’s Universe or with the new look off (not `own`), and nowhere without a door (a phone’s own app, the gallery)', () => {
    expect(at({ own: false })).toBeNull();
    expect(at({ door: null })).toBeNull();
  });

  it('is nowhere but the heart: not the galaxy’s own stop, not a star of it, not a galaxy the stage does not draw', () => {
    expect(at({ target: { ...heart, heart: false } })).toBeNull();
    expect(at({ target: { stop: 'star', systemId: 'g1', heart: true } })).toBeNull();
    expect(at({ target: { stop: 'galaxy', systemId: null, heart: true } })).toBeNull();
    expect(at({ drawn: [{ systemId: 'other' }] })).toBeNull();
  });
});

describe('when the black hole is a button', () => {
  const base = { atGalaxyStop: true, drawn: true, flying: false, fallRunning: false, momentUp: false };
  it('is one at the galaxy’s stop, drawn, at rest', () => {
    expect(heartPressable(base)).toBe(true);
  });
  it('is not one in a flight, away from the galaxy’s stop, while a fall runs, or while the moment is up (its card’s "Fall in" would have nothing to begin)', () => {
    expect(heartPressable({ ...base, flying: true })).toBe(false);
    expect(heartPressable({ ...base, atGalaxyStop: false })).toBe(false);
    expect(heartPressable({ ...base, drawn: false })).toBe(false);
    expect(heartPressable({ ...base, fallRunning: true })).toBe(false);
    expect(heartPressable({ ...base, momentUp: true })).toBe(false);
  });
});
