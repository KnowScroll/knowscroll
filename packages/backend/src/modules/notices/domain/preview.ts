/** The most characters of a message a notice quotes, ellipsis included. */
export const PREVIEW_MAX_CHARS = 120;

/**
 * The first words of a message as one line, for a notice: line breaks and runs of spaces become one space, and a text that
 * is longer than {@link PREVIEW_MAX_CHARS} is cut at a word and ends in an ellipsis. Nothing in it is a mention rule: the
 * words are quoted as they are written.
 */
export function previewOf(text: string): string | undefined {
  const line = text.replace(/\s+/gu, ' ').trim();
  if (line.length === 0) return undefined;
  const characters = [...line];
  if (characters.length <= PREVIEW_MAX_CHARS) return line;
  const cut = characters.slice(0, PREVIEW_MAX_CHARS - 1).join('');
  const atWord = cut.lastIndexOf(' ');
  return `${(atWord > PREVIEW_MAX_CHARS / 2 ? cut.slice(0, atWord) : cut).trimEnd()}…`;
}
