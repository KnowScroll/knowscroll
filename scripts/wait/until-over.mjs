import { verdict } from './verdict.mjs';

const MINUTE = 60_000;
const PAUSE = MINUTE / 2;

/**
 * Looks every half minute until there is an answer, and returns it as `{ word, detail }`. A look that fails is never an
 * answer about the pull request: the first one ends the wait (a wrong number, no sign-in), a later one gets ten minutes.
 * Patience for one reason is counted in looks and not by the clock, so a laptop that slept has not used it up.
 */
export async function untilOver({ head, until, maxMinutes }, { look, now, pause, say }) {
  const began = now();
  const ask = { head, until, since: new Date(began).toISOString() };
  let waiting = { reason: undefined, looks: 0 };
  for (let first = true; ; first = false) {
    let step;
    try {
      step = verdict(ask, await look(ask));
    } catch (error) {
      const unreadable = { word: 'UNKNOWN', detail: `cannot read: ${error.message}` };
      step = first ? unreadable : { reason: 'a readable answer', minutes: 10, then: unreadable };
    }
    if (step.word) return step;
    if (step.reason !== waiting.reason) {
      waiting = { reason: step.reason, looks: 0 };
      say(`waiting for ${step.reason}`);
    }
    if (step.minutes && waiting.looks * PAUSE >= step.minutes * MINUTE) return step.then;
    waiting.looks += 1;
    if (now() - began >= maxMinutes * MINUTE)
      return { word: 'STILL_WAITING', detail: `after ${maxMinutes} minutes, for ${step.reason}` };
    await pause(PAUSE);
  }
}
