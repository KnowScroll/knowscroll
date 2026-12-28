import { copiedRuns, unstatedFigures } from '@knowscroll/scroll-model/producer';

const SMALL_NUMBERS =
  'one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty'.split(
    ' ',
  );

/** A small number may be a digit in the passage and a word in the story, or the other way round: 5 ticks are five ticks. */
function saidTheOtherWay(figure: string, passages: readonly string[]): boolean {
  const word = figure.toLowerCase();
  const at = SMALL_NUMBERS.indexOf(word);
  const other = at >= 0 ? String(at + 1) : SMALL_NUMBERS[Number(figure) - 1];
  if (other === undefined) return false;
  const whole = new RegExp(`(?<![\\p{L}\\p{N}.,])${other}(?![\\p{L}\\p{N}]|[.,]\\d)`, 'iu');
  return passages.some((passage) => whole.test(passage));
}

/** The figures of a text that none of its passages states. */
export const wrongFigures = (text: string, passages: readonly string[]): readonly string[] =>
  unstatedFigures(text, passages).filter((figure) => !saidTheOtherWay(figure, passages));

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
