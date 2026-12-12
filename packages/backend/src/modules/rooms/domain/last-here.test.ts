import { describe, expect, it } from 'vitest';
import { lastHere } from './last-here.js';

const at = (text: string) => new Date(`${text}Z`);
const minutes = (count: number) => count * 60_000;
const hours = (count: number) => count * 3_600_000;
const days = (count: number) => count * 86_400_000;

describe('how long ago someone was last here', () => {
  const now = at('2026-12-11T10:00:00');

  it('says hours today, from one: a lease only just ended is "1 h ago", never "0"', () => {
    expect(lastHere(new Date(now.getTime() - minutes(1)), now)).toEqual({ kind: 'today_hours', hours: 1 });
    expect(lastHere(new Date(now.getTime() - minutes(59)), now)).toEqual({ kind: 'today_hours', hours: 1 });
    expect(lastHere(new Date(now.getTime() - minutes(61)), now)).toEqual({ kind: 'today_hours', hours: 1 });
    expect(lastHere(new Date(now.getTime() - hours(2) - minutes(30)), now)).toEqual({ kind: 'today_hours', hours: 2 });
  });

  it('reads a time ahead of the clock as the newest step, not an error', () => {
    expect(lastHere(new Date(now.getTime() + minutes(5)), now)).toEqual({ kind: 'today_hours', hours: 1 });
  });

  it('keeps saying hours for the rest of the same UTC day, up to 23, not "yesterday"', () => {
    // Seen 03:00, read at 15:00 the same day: twelve hours, but still today.
    expect(lastHere(at('2026-12-11T03:00:00'), at('2026-12-11T15:00:00'))).toEqual({ kind: 'today_hours', hours: 12 });
    expect(lastHere(at('2026-12-11T03:00:00'), at('2026-12-11T18:30:00'))).toEqual({ kind: 'today_hours', hours: 15 });
    expect(lastHere(at('2026-12-11T00:00:00'), at('2026-12-11T23:59:59'))).toEqual({ kind: 'today_hours', hours: 23 });
  });

  it('says "1 day" once the UTC day has turned and the visit is twelve hours or more back', () => {
    // Seen 03:00 yesterday, read at 15:00 today: thirty-six hours and a different day.
    expect(lastHere(at('2026-12-10T03:00:00'), at('2026-12-11T15:00:00'))).toEqual({ kind: 'days', days: 1 });
    // Seen yesterday evening, read in the afternoon: no longer "last night" (it is past noon) and not today.
    expect(lastHere(at('2026-12-10T20:00:00'), at('2026-12-11T13:00:00'))).toEqual({ kind: 'days', days: 1 });
  });

  it('counts whole hours up to the last one before twelve', () => {
    expect(lastHere(new Date(now.getTime() - hours(11) - minutes(59)), now)).toEqual({
      kind: 'today_hours',
      hours: 11,
    });
  });

  it('says last night for yesterday evening from six, in the morning, even when it was twelve hours ago', () => {
    // Seen yesterday 21:00, read at 09:00: twelve hours on another day, so not "hours today".
    expect(lastHere(at('2026-12-10T21:00:00'), at('2026-12-11T09:00:00'))).toEqual({ kind: 'last_night' });
    expect(lastHere(at('2026-12-10T18:00:00'), at('2026-12-11T06:00:00'))).toEqual({ kind: 'last_night' });
    expect(lastHere(at('2026-12-10T23:59:59'), at('2026-12-11T11:59:59'))).toEqual({ kind: 'last_night' });
  });

  it('stops saying last night at noon, and for an afternoon visit', () => {
    expect(lastHere(at('2026-12-10T21:00:00'), at('2026-12-11T12:00:00'))).toEqual({ kind: 'days', days: 1 });
    // 17:59 is before the evening begins.
    expect(lastHere(at('2026-12-10T17:59:59'), at('2026-12-11T06:00:00'))).toEqual({ kind: 'days', days: 1 });
  });

  it('counts the evening by the UTC day, so a visit two nights ago is not last night', () => {
    expect(lastHere(at('2026-12-09T21:00:00'), at('2026-12-11T09:00:00'))).toEqual({ kind: 'days', days: 1 });
  });

  it('prefers the hours of today to last night while they fit', () => {
    expect(lastHere(at('2026-12-10T23:30:00'), at('2026-12-11T00:30:00'))).toEqual({ kind: 'today_hours', hours: 1 });
    expect(lastHere(at('2026-12-10T21:00:00'), at('2026-12-11T08:59:59'))).toEqual({ kind: 'today_hours', hours: 11 });
  });

  it('says days from one to six, whole days at least', () => {
    expect(lastHere(new Date(now.getTime() - hours(20)), now)).toEqual({ kind: 'days', days: 1 });
    expect(lastHere(new Date(now.getTime() - days(1)), now)).toEqual({ kind: 'days', days: 1 });
    expect(lastHere(new Date(now.getTime() - days(3) - hours(5)), now)).toEqual({ kind: 'days', days: 3 });
    expect(lastHere(new Date(now.getTime() - days(7) + 1), now)).toEqual({ kind: 'days', days: 6 });
  });

  it('says weeks from one to four', () => {
    expect(lastHere(new Date(now.getTime() - days(7)), now)).toEqual({ kind: 'weeks', weeks: 1 });
    expect(lastHere(new Date(now.getTime() - days(20)), now)).toEqual({ kind: 'weeks', weeks: 2 });
    expect(lastHere(new Date(now.getTime() - days(35) + 1), now)).toEqual({ kind: 'weeks', weeks: 4 });
  });

  it('says long ago from five weeks', () => {
    expect(lastHere(new Date(now.getTime() - days(35)), now)).toEqual({ kind: 'long_ago' });
    expect(lastHere(new Date(now.getTime() - days(40)), now)).toEqual({ kind: 'long_ago' });
    expect(lastHere(new Date(now.getTime() - days(900)), now)).toEqual({ kind: 'long_ago' });
  });

  it('holds no time: every answer has only its kind and one small number', () => {
    for (const ago of [minutes(5), hours(5), hours(15), days(3), days(20), days(60)])
      expect(Object.keys(lastHere(new Date(now.getTime() - ago), now)).length).toBeLessThanOrEqual(2);
  });
});
