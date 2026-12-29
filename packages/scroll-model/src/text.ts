/** Words with white space between them, as the reading time counts them. */
export function countWords(text: string): number {
  let count = 0;
  let inWord = false;
  for (const character of text) {
    const space = /\s/u.test(character);
    if (!space && !inWord) count += 1;
    inWord = !space;
  }
  return count;
}
