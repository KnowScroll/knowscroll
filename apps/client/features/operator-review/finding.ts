/** How a line of findings reads: fine, worth knowing, or something to read before deciding. */
export type FindingTone = 'ok' | 'note' | 'attention';

export interface Finding {
  /** `picture-<paragraph>` for one picture in doubt. */
  readonly id: 'coverage' | 'topic' | 'pictures' | `picture-${string}`;
  readonly tone: FindingTone;
  /** Plain words, one or two sentences. */
  readonly text: string;
}

/** A finding in a few words. */
export type FindingChip = Pick<Finding, 'text' | 'tone'>;
