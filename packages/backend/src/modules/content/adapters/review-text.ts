import { readingMinutesOf, wordsOf, type Scroll } from '@knowscroll/scroll-model';
import { describeStaging } from '@knowscroll/scroll-model/stage';
import type { PictureCheck } from './picture-check-store.js';

/** The passages a Scroll rests on, for a reviewer who checks a statement against its source. */
export interface ReviewEvidence {
  /** The quotes each paragraph cites, in the order they were cited. */
  readonly quotesByPart: ReadonlyMap<string, readonly string[]>;
  /** One line for each page the quotes come from. */
  readonly sources: readonly string[];
}

/** What a listing says about the Scroll itself; everything else in it comes from the review row. */
export interface ScrollFacts {
  readonly words: number;
  readonly readingMinutes: number;
  readonly paragraphs: number;
}

const wordCountOf = (scroll: Scroll): number =>
  scroll.paragraphs.reduce((total, paragraph) => total + wordsOf(paragraph), 0);

/** What a reviewer counts in a Scroll before reading it. Pure. */
export function listingFactsOf(scroll: Scroll): ScrollFacts {
  return {
    words: wordCountOf(scroll),
    readingMinutes: readingMinutesOf(scroll),
    paragraphs: scroll.paragraphs.length,
  };
}

const quoteLines = (evidence: ReviewEvidence | undefined, part: string): readonly string[] =>
  (evidence?.quotesByPart.get(part) ?? []).map((quote) => `  > source passage: ${quote}`);

/**
 * The Scroll as plain text for the operator's terminal, to read before it is released (D-138): the title, the line under it, every
 * paragraph with what the picture above it shows and the passages it cites, and what the Ask sheet offers. `check` is what the making said about
 * its own pictures: only what is not good is printed, and it decides nothing. Pure.
 */
export function reviewTextOf(scroll: Scroll, evidence?: ReviewEvidence, check?: PictureCheck | null): string {
  const pictures = describeStaging(scroll.staging);
  const lines = [
    scroll.title,
    scroll.dek,
    `${String(wordCountOf(scroll))} words · ${String(readingMinutesOf(scroll))} minutes · ${String(scroll.paragraphs.length)} paragraphs`,
    '',
  ];
  for (const paragraph of scroll.paragraphs) {
    const picture = pictures[paragraph.id];
    lines.push(`[${paragraph.id}]${paragraph.kind === 'quote' ? ' (quotation)' : ''}`, `  ${paragraph.text}`);
    if (paragraph.kind === 'quote') lines.push(`  SAID BY: ${paragraph.by}`);
    if (picture !== undefined) lines.push(`  PICTURE: ${picture}`);
    lines.push(...doubtLines(check?.verdicts[paragraph.id]));
    lines.push(...quoteLines(evidence, paragraph.id), '');
  }
  lines.push('ASK SUGGESTIONS', ...scroll.questions.map((question) => `  ${question}`));
  if (evidence !== undefined && evidence.sources.length > 0)
    lines.push('', 'SOURCES', ...evidence.sources.map((source) => `  ${source}`));
  return lines.join('\n');
}

const doubtLines = (doubt: PictureCheck['verdicts'][string] | undefined): readonly string[] =>
  doubt === undefined || doubt.verdict === 'good' ? [] : [`  PICTURE CHECK: ${doubt.verdict}. ${doubt.why}`.trimEnd()];
