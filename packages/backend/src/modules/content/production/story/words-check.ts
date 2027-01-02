import { numbersIn } from '@knowscroll/scroll-model/admission';
import { copiedRuns, unstatedFigures } from '@knowscroll/scroll-model/producer';

/** The figures of a text that none of its passages states. "Eighty-one" states 81, and 81 states "eighty-one". */
export function wrongFigures(text: string, passages: readonly string[]): readonly string[] {
  const unstated = unstatedFigures(text, passages);
  if (unstated.length === 0) return [];
  const stated = passages.map(numbersIn);
  return unstated.filter((figure) => {
    const values = [...numbersIn(figure)];
    return values.length === 0 || !values.every((value) => stated.some((numbers) => numbers.has(value)));
  });
}

/** Words that are names where they stand: a capital that no sentence begins with. */
function namesIn(text: string): ReadonlySet<string> {
  const names = text.matchAll(/(?<![.!?]["”’)]?\s|^)\b(\p{Lu}[\p{L}\p{N}]*)/gu);
  return new Set([...names].map((match) => (match[1] ?? '').toLowerCase()));
}

/** Runs of words that a text shares with its sources. A long name is no copy: it cannot be said in other words. */
export function copiedFrom(text: string, sources: readonly string[], size: number): readonly string[] {
  const names = namesIn(text);
  return copiedRuns(text, sources, size).filter(
    (run) => run.split(' ').filter((word) => !names.has(word)).length >= size - 2,
  );
}
