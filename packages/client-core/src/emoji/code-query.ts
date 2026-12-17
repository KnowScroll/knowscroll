/** A code that is being typed: where its colon stands, and the letters after it. */
export interface CodeQuery {
  readonly start: number;
  readonly query: string;
}

/**
 * The code in front of the cursor, from two letters on. Its colon must begin a word, or follow an emoji: a time (10:30),
 * an address (http://) and a smiley made of signs never open the list.
 */
export function codeQuery(text: string, caret: number): CodeQuery | undefined {
  const match = /(?:^|[^\p{L}\p{N}:/.]):([a-z0-9_+-]{2,40})$/u.exec(text.slice(0, caret));
  const query = match?.[1];
  return query === undefined ? undefined : { start: caret - query.length - 1, query };
}
