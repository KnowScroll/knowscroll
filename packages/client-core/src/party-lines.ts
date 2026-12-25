import type { ThreadPlace } from '@knowscroll/contracts';

/**
 * The words a thread's party is described in (T3 "who is on which part", D-065). A place is a part, `on`
 * or `finished`, and a calendar day, so no line here says "watching", names a time of day, or is finer
 * than a day.
 */

/** What a finished place finished: "Part 1", or "all 3 parts" once it is the last. */
const finishedWhat = (place: Pick<ThreadPlace, 'part'>, total: number): string =>
  place.part === total && total > 1 ? `all ${String(total)} parts` : `Part ${String(place.part)}`;

/** "On Part 2", "Finished Part 1", and "Finished all 3 parts" once the last part is finished. */
export function placeWords(place: Pick<ThreadPlace, 'part' | 'state'>, total: number): string {
  return place.state === 'on' ? `On Part ${String(place.part)}` : `Finished ${finishedWhat(place, total)}`;
}

/**
 * The day of a place, as a date: "Sat 24 Oct", with the year once it is not this year. The server stamps
 * the day in UTC and it is shown as that date, never converted into a time, so it reads the same on every
 * device. There is no relative word ("today"): a date near midnight could be wrong by a day in another
 * time zone.
 */
export function placeDay(day: string, now: Date, locale?: string): string {
  const [year, month, date] = day.split('-').map(Number) as [number, number, number];
  const at = new Date(Date.UTC(year, month - 1, date));
  const weekday = at.toLocaleDateString(locale, { weekday: 'short', timeZone: 'UTC' });
  const monthName = at.toLocaleDateString(locale, { month: 'short', timeZone: 'UTC' });
  const label = `${weekday} ${String(date)} ${monthName}`;
  return year === now.getUTCFullYear() ? label : `${label} ${String(year)}`;
}

/** "Ravi", "Asha and Kenji", "Asha, Kenji and Meera". */
export function joinNames(names: readonly string[]): string {
  if (names.length <= 1) return names[0] ?? '';
  return `${names.slice(0, -1).join(', ')} and ${names.at(-1)!}`;
}
