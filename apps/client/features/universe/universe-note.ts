/**
 * The note line of the Universe's new look (Round 7.3, "MV 2.3"): one line above the chips, shown for five seconds and
 * then gone. It says a few plain things, each only when today's data has the facts it names, and never what a person
 * learned, never a nudge and never what is left. The words and the rules for when they apply are pure and here; the
 * line itself is `voyage/note-line.tsx`.
 *
 * The note and the requests for one live in a small store outside React, as the way home's fall does
 * (`crossing/home-fall.ts`): a friend's Universe is a different screen from your own, and your own remounts after Leave,
 * so neither a component nor the session may hold what has to survive that. The five seconds are counted here, so a
 * screen that mounts in the middle of a note shows the rest of it and one that mounts after it shows nothing.
 */

/** How long a note stands. */
export const NOTE_MS = 5000;
/** The last of those it spends fading out, where there is motion: the line reads `ending` from it. */
export const NOTE_FADE_MS = 200;
/** A request to say "Home." is kept this long for the Universe to come back in front (and its map to be read), then dropped. */
export const HOME_NOTE_HELD_MS = 4000;

/** Turning Lately on: what the lens does. Said only when it is turned on, never when it is off or already on. */
export const LATELY_NOTE = 'Lately: stars with nothing new for a month go calm and grey.';

/**
 * A guest in a friend's Universe: what looking does and does not do. Only with the friend's name in hand: the visit
 * already names them, so a note that cannot say whose universe it is says nothing.
 */
export function guestNote(ownerName: string | undefined): string | null {
  const name = ownerName?.trim();
  return name === undefined || name === ''
    ? null
    : `You are a guest here. You can look, but nothing you do changes ${name}’s universe.`;
}

/** Back home from a friend's Universe: where you last landed, when you have; otherwise nothing is said. */
export function homeNote(lastPlace: string | undefined): string | null {
  const place = lastPlace?.trim();
  return place === undefined || place === '' ? null : `Home. You last landed at ${place}.`;
}

/**
 * Where you last landed, as long as that place is still on this map: a label is never kept past the place it names (an
 * account's map changes, and a person who ends the account leaves nothing here).
 */
export function lastLandedLabel(
  lastPlace: { readonly id: string } | undefined,
  places: readonly { readonly id: string; readonly label: string }[],
): string | undefined {
  return lastPlace === undefined ? undefined : places.find((place) => place.id === lastPlace.id)?.label;
}

/**
 * Whose note it is: your own Universe's, or a friend's you are visiting. The store outlives the screens (a note stands
 * five seconds, and Leave or a visit can come sooner), so each line shows only its own Universe's notes.
 */
export type NoteOwner = 'own' | 'visit';

/** The note on show: a new `id` for each, so a repeat of the same words is still a new note. */
export interface Note {
  readonly id: number;
  readonly text: string;
  readonly owner: NoteOwner;
  /** In its last {@link NOTE_FADE_MS}: where there is motion the line fades it out. Under reduced motion it is simply there until it is gone. */
  readonly ending: boolean;
}

let current: Note | null = null;
let runs = 0;
let noteTimer: ReturnType<typeof setTimeout> | undefined;
let endingTimer: ReturnType<typeof setTimeout> | undefined;
let homeAsked = false;
let homeTimer: ReturnType<typeof setTimeout> | undefined;
const listeners = new Set<() => void>();
const notify = () => {
  for (const listener of [...listeners]) listener();
};

/** Puts a note on the line for {@link NOTE_MS}, in place of the one standing. */
export function showNote(text: string, owner: NoteOwner): void {
  runs += 1;
  const note: Note = { id: runs, text, owner, ending: false };
  current = note;
  clearTimeout(noteTimer);
  clearTimeout(endingTimer);
  endingTimer = setTimeout(() => {
    if (current !== note) return;
    current = { ...note, ending: true };
    notify();
  }, NOTE_MS - NOTE_FADE_MS);
  noteTimer = setTimeout(() => {
    current = null;
    notify();
  }, NOTE_MS);
  notify();
}

/** Takes the note away now (the screen it belongs to is gone, or something else took its place). */
export function clearNote(): void {
  clearTimeout(noteTimer);
  clearTimeout(endingTimer);
  if (current === null) return;
  current = null;
  notify();
}

/** The note on show, or null. The same object until it changes. */
export const currentNote = (): Note | null => current;

/** Calls `listener` when the note changes; returns the way to stop. */
export function subscribeNote(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/**
 * The film (or the cut) home has ended: your Universe, once it is in front and its map in hand, says "Home." with where
 * you last landed. Asked for here and answered there, because the two are different screens; the place itself is looked
 * up when the note is shown, from the live session, never carried here.
 */
export function requestHomeNote(): void {
  homeAsked = true;
  clearTimeout(homeTimer);
  homeTimer = setTimeout(() => {
    homeAsked = false;
    notify();
  }, HOME_NOTE_HELD_MS);
  notify();
}

/** Whether a request for the home note is waiting. */
export const homeNoteAsked = (): boolean => homeAsked;

/** Answers the request: it is said once, whatever it came to, so a remount does not say it again. */
export function answerHomeNote(): void {
  clearTimeout(homeTimer);
  if (!homeAsked) return;
  homeAsked = false;
  notify();
}

/** Forgets everything: for tests, which share the module. */
export function resetNotes(): void {
  clearTimeout(noteTimer);
  clearTimeout(endingTimer);
  clearTimeout(homeTimer);
  current = null;
  homeAsked = false;
  runs = 0;
  notify();
}
