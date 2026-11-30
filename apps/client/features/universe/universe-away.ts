import type { AccountScope } from '@knowscroll/client-core';
import { loadUniverseMemory } from './universe-memory';

const DAY_MS = 24 * 60 * 60 * 1000;
/**
 * After this long away the new look greets you with "While you were away". It is its own rule, apart from `ABSENCE_MS`
 * (three days), which only frames the camera on everything; both read the `seenAt` the Universe stored.
 */
export const AWAY_MS = 14 * DAY_MS;

/** The one key this rule keeps on the device, in the account's scope: purged with it, never sent anywhere. */
const SHOWN_KEY = 'universe.away.v1';

const WORDS = ['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];
const word = (count: number): string => WORDS[count - 1] ?? String(count);
const unit = (count: number, noun: string): string => `${word(count)} ${noun}${count === 1 ? '' : 's'}`;

/** How long the person was away, said as a true lower bound: whole weeks to about three months, then whole months, then a year. */
export function awayTitle(awayMs: number): string {
  const days = Math.floor(awayMs / DAY_MS);
  if (days >= 365) return 'It has been over a year';
  if (days >= 91) return `It has been ${unit(Math.floor(days / 30), 'month')}`;
  return `It has been ${unit(Math.floor(days / 7), 'week')}`;
}

/**
 * What is true of the stars that are quiet now (Lately's own fact: nothing new for a while). It does not say they went quiet
 * during the absence, which nothing here knows. Nothing to say, no line.
 */
export function quietLine(names: readonly string[]): string | undefined {
  const [first, second, third] = names;
  if (first === undefined) return undefined;
  if (second === undefined) return `${first} is quiet now`;
  if (names.length === 2) return `${first} and ${second} are quiet now`;
  if (names.length === 3) return `${first}, ${second} and ${third!} are quiet now`;
  return `${first}, ${second} and ${names.length - 2} more are quiet now`;
}

/** What a return after a long absence is read from: when the Universe was last on show, and how long ago that was. */
export interface Away {
  readonly seenAt: number;
  readonly awayMs: number;
}

const dayOf = (at: number): string => {
  const date = new Date(at);
  return `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`;
};

interface Shown {
  readonly seenAt: number;
  readonly day: string;
}

function shownBefore(scope: AccountScope): Shown | undefined {
  try {
    const value: unknown = JSON.parse(scope.storage.get(SHOWN_KEY) ?? 'null');
    if (typeof value !== 'object' || value === null) return undefined;
    const { seenAt, day } = value as Record<string, unknown>;
    return typeof seenAt === 'number' && typeof day === 'string' ? { seenAt, day } : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Whether this open is a return after two weeks or more away that has not been greeted yet. The greeting is once per
 * return (the stored `seenAt` it was shown for) and never twice in one day. Read it before the camera's own memory is
 * written again, which moves `seenAt`: the Universe writes nothing until its first map has restored.
 */
export function readAway(scope: AccountScope, now: number): Away | undefined {
  const memory = loadUniverseMemory(scope);
  if (memory === undefined || now - memory.seenAt < AWAY_MS) return undefined;
  const shown = shownBefore(scope);
  if (shown !== undefined && (shown.seenAt === memory.seenAt || shown.day === dayOf(now))) return undefined;
  return { seenAt: memory.seenAt, awayMs: now - memory.seenAt };
}

/** Records that the greeting was shown for this return, on this device only. */
export function markAwayShown(scope: AccountScope, away: Away, now: number): void {
  try {
    scope.storage.set(SHOWN_KEY, JSON.stringify({ seenAt: away.seenAt, day: dayOf(now) } satisfies Shown));
  } catch {
    // Storage may be full or blocked; the card then shows again at the next return, which is harmless.
  }
}
