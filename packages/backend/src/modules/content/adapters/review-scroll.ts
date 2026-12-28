import { readingMinutesOf, wordsOf, type PictureKind, type Scroll } from '@knowscroll/scroll-model';
import { describeStaging } from '@knowscroll/scroll-model/stage';
import type { StoredLibraryCheck } from '../production/library-support-store.js';
import type { PictureCheck } from './picture-check-store.js';
import { quoteLines, supportCheckLines, type ReviewEvidence } from './review-text.js';

/** What a reviewer counts in a document v3 before reading it. */
export interface ReviewListingV3 {
  readonly beats: number;
  /** How many pictures of each kind the document declares. */
  readonly pictures: Readonly<Partial<Record<PictureKind, number>>>;
  /** How many beats carry a scrub, a switch or a pick. */
  readonly controls: number;
}

/** What a listing says about the document itself; everything else in it comes from the review row. */
export interface DocumentFacts {
  readonly words: number;
  readonly readingMinutes: number;
  readonly stops: number;
  readonly calls: number;
  readonly hasPicture: boolean;
  readonly v3?: ReviewListingV3;
}

const wordCountOf = (scroll: Scroll): number =>
  scroll.paragraphs.reduce((total, paragraph) => total + wordsOf(paragraph), 0);

/** What a reviewer counts in a `scroll-document.v4` before reading it: its paragraphs are its units. Pure. */
export function listingFactsOfScroll(scroll: Scroll): DocumentFacts {
  return {
    words: wordCountOf(scroll),
    readingMinutes: readingMinutesOf(scroll),
    stops: scroll.paragraphs.length,
    calls: 0,
    hasPicture: true,
  };
}

/**
 * A `scroll-document.v4` as plain text for the operator's terminal, to read before it is released (D-138): the title, the line under it, every
 * paragraph with what the picture above it shows and the passages it cites, and what the Ask sheet offers. `support` is the support check's
 * stored result: `undefined` leaves its lines out, `null` says it has not run. `check` is what the making said about its own pictures: only what is
 * not good is printed, and it decides nothing. Pure.
 */
export function reviewTextOfScroll(
  scroll: Scroll,
  evidence?: ReviewEvidence,
  support?: StoredLibraryCheck | null,
  check?: PictureCheck | null,
): string {
  const pictures = describeStaging(scroll.staging);
  const lines = [
    scroll.title,
    scroll.dek,
    `${String(wordCountOf(scroll))} words · ${String(readingMinutesOf(scroll))} minutes · ${String(scroll.paragraphs.length)} paragraphs`,
    ...(support === undefined ? [] : supportCheckLines(support)),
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
