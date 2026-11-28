import {
  answerHomeNote,
  clearNote,
  currentNote,
  guestNote,
  HOME_NOTE_HELD_MS,
  homeNote,
  homeNoteAsked,
  lastLandedLabel,
  LATELY_NOTE,
  NOTE_FADE_MS,
  NOTE_MS,
  requestHomeNote,
  resetNotes,
  showNote,
  subscribeNote,
} from './universe-note';

afterEach(() => resetNotes());

describe('the words of the notes', () => {
  it('say what Lately does, in the prototype’s words', () => {
    expect(LATELY_NOTE).toBe('Lately: stars with nothing new for a month go calm and grey.');
  });

  it('tell a guest that looking changes nothing of the friend’s, with the friend’s name', () => {
    expect(guestNote('Ravi')).toBe('You are a guest here. You can look, but nothing you do changes Ravi’s universe.');
    expect(guestNote('  Ravi fixture ')).toBe(
      'You are a guest here. You can look, but nothing you do changes Ravi fixture’s universe.',
    );
  });

  it('say nothing to a guest of a universe they cannot name', () => {
    expect(guestNote(undefined)).toBeNull();
    expect(guestNote('')).toBeNull();
    expect(guestNote('   ')).toBeNull();
  });

  it('say where you last landed when you come home, and only Home is not said when there is no place', () => {
    expect(homeNote('Tides')).toBe('Home. You last landed at Tides.');
    expect(homeNote(undefined)).toBeNull();
    expect(homeNote('')).toBeNull();
  });
});

describe('where you last landed', () => {
  const places = [
    { id: 'a', label: 'Tides' },
    { id: 'b', label: 'Sleep' },
  ];

  it('is the label of the place the map holds now, not a label kept from before', () => {
    expect(lastLandedLabel({ id: 'a' }, places)).toBe('Tides');
    expect(lastLandedLabel({ id: 'a' }, [{ id: 'a', label: 'Tides, renamed' }])).toBe('Tides, renamed');
  });

  it('is nothing when there is no last place, or it is no longer on the map', () => {
    expect(lastLandedLabel(undefined, places)).toBeUndefined();
    expect(lastLandedLabel({ id: 'gone' }, places)).toBeUndefined();
    expect(lastLandedLabel({ id: 'a' }, [])).toBeUndefined();
  });
});

describe('the note line’s store', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('shows a note for five seconds, then lets it go', () => {
    const heard = jest.fn();
    subscribeNote(heard);
    showNote('A note', 'own');
    expect(currentNote()).toMatchObject({ text: 'A note' });
    jest.advanceTimersByTime(NOTE_MS - 1);
    expect(currentNote()).not.toBeNull();
    jest.advanceTimersByTime(1);
    expect(currentNote()).toBeNull();
    // Told when it came, when it began to fade, and when it went.
    expect(heard).toHaveBeenCalledTimes(3);
  });

  it('spends the last fifth of a second ending, where a line with motion fades it out', () => {
    showNote('A note', 'own');
    expect(currentNote()!.ending).toBe(false);
    jest.advanceTimersByTime(NOTE_MS - NOTE_FADE_MS - 1);
    expect(currentNote()!.ending).toBe(false);
    jest.advanceTimersByTime(1);
    expect(currentNote()).toMatchObject({ text: 'A note', ending: true });
    jest.advanceTimersByTime(NOTE_FADE_MS);
    expect(currentNote()).toBeNull();
  });

  it('does not end a note a newer one took the place of', () => {
    showNote('First', 'own');
    jest.advanceTimersByTime(NOTE_MS - NOTE_FADE_MS - 100);
    showNote('Second', 'own');
    jest.advanceTimersByTime(200);
    expect(currentNote()).toMatchObject({ text: 'Second', ending: false });
  });

  it('is five seconds from the last note: a new one takes the place of the one standing and starts its own five', () => {
    showNote('First', 'own');
    jest.advanceTimersByTime(3000);
    showNote('Second', 'own');
    jest.advanceTimersByTime(3000);
    expect(currentNote()).toMatchObject({ text: 'Second' });
    jest.advanceTimersByTime(2000);
    expect(currentNote()).toBeNull();
  });

  it('gives the same words again a new note, so a screen reader says them again', () => {
    showNote('Same', 'own');
    const first = currentNote();
    showNote('Same', 'own');
    expect(currentNote()).not.toBe(first);
    expect(currentNote()!.id).not.toBe(first!.id);
  });

  it('can be taken away at once, and tells nobody when there was nothing to take', () => {
    const heard = jest.fn();
    showNote('A note', 'own');
    subscribeNote(heard);
    clearNote();
    expect(currentNote()).toBeNull();
    clearNote();
    expect(heard).toHaveBeenCalledTimes(1);
    jest.advanceTimersByTime(NOTE_MS);
    expect(heard).toHaveBeenCalledTimes(1);
  });

  it('stops telling a screen that has stopped listening', () => {
    const heard = jest.fn();
    subscribeNote(heard)();
    showNote('A note', 'own');
    expect(heard).not.toHaveBeenCalled();
  });
});

describe('the request for "Home."', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('waits for the Universe to answer it, once, and shows nothing itself', () => {
    expect(homeNoteAsked()).toBe(false);
    requestHomeNote();
    expect(homeNoteAsked()).toBe(true);
    expect(currentNote()).toBeNull();
    answerHomeNote();
    expect(homeNoteAsked()).toBe(false);
    // A second answer (a screen that mounts later) finds nothing to say.
    answerHomeNote();
    expect(homeNoteAsked()).toBe(false);
  });

  it('lapses when no Universe comes in front to answer it, so a screen that mounts much later says nothing', () => {
    requestHomeNote();
    jest.advanceTimersByTime(HOME_NOTE_HELD_MS - 1);
    expect(homeNoteAsked()).toBe(true);
    jest.advanceTimersByTime(1);
    expect(homeNoteAsked()).toBe(false);
  });

  it('tells a listener when it is made, answered and lapses', () => {
    const heard = jest.fn();
    subscribeNote(heard);
    requestHomeNote();
    answerHomeNote();
    requestHomeNote();
    jest.advanceTimersByTime(HOME_NOTE_HELD_MS);
    expect(heard).toHaveBeenCalledTimes(4);
  });
});
