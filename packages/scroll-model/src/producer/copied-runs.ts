/** The copy check refuses a run of more than eight words in a row that also stands in a source (D-013). */
export const COPY_RUN_WORDS = 9;

/** The words the copy check compares: lower-case letters and digits only. */
const copyWords = (text: string): string[] =>
  text
    .normalize('NFC')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/u)
    .filter((word) => word.length > 0);

function runsOf(words: readonly string[], size: number): string[] {
  const runs: string[] = [];
  for (let at = 0; at + size <= words.length; at += 1) runs.push(words.slice(at, at + size).join(' '));
  return runs;
}

/**
 * Every longest stretch of at least `size` words of `text` that also stands, word for word, in one of the `sources`, once each and in
 * order. A stretch may run across the end of a sentence. It is given in the sources' own lower-case words, so it is as public as they are.
 */
export function copiedRuns(text: string, sources: readonly string[], size: number): readonly string[] {
  const material = new Set(sources.flatMap((source) => runsOf(copyWords(source), size)));
  const words = copyWords(text);
  const copied = new Array<boolean>(words.length).fill(false);
  runsOf(words, size).forEach((run, start) => {
    if (material.has(run)) copied.fill(true, start, start + size);
  });
  const found: string[] = [];
  let from = -1;
  for (let at = 0; at <= words.length; at += 1) {
    if (copied[at] === true) {
      if (from < 0) from = at;
    } else if (from >= 0) {
      found.push(words.slice(from, at).join(' '));
      from = -1;
    }
  }
  return [...new Set(found)];
}
